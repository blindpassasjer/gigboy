import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test';
import { openConnection, type Connection } from './connection';

export interface Member {
  page: Page;
  connection: Connection;
}

interface Band {
  id: string;
  setlistId: string;
  /** Opens on a device where nobody has signed in yet. */
  signedOut(): Promise<Member>;
  inviteId: string;
  owner: Member;
  /** A new member, signed in on a device of their own. */
  join(): Promise<Member>;
}

export const PASSWORD = 'only-for-tests';
const chart = (word: string) => Array.from({ length: 60 }, (_, i) => `[G]${word} line ${i + 1} goes [C]here`).join('\n');

/** A second of silence. */
function wav(): Buffer {
  const samples = 8000;
  const file = Buffer.alloc(44 + samples, 0x80);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + samples, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20); // PCM
  file.writeUInt16LE(1, 22); // mono
  file.writeUInt32LE(8000, 24);
  file.writeUInt32LE(8000, 28);
  file.writeUInt16LE(1, 32);
  file.writeUInt16LE(8, 34);
  file.write('data', 36);
  file.writeUInt32LE(samples, 40);
  return file;
}

async function send<T>(request: APIRequestContext, url: string, data: object): Promise<T> {
  const response = await request.post(url, { data });
  expect(response.ok(), `${url} answered ${response.status()}`).toBe(true);
  return response.json() as Promise<T>;
}

/** A band of its own for each test: two songs in a setlist, the first with a recording. */
export const test = base.extend<{ band: Band }>({
  band: async ({ browser }, provide) => {
    const cleanups: Array<() => Promise<void>> = [];
    const device = async (): Promise<Member> => {
      const connection = await openConnection();
      const context = await browser.newContext({ baseURL: connection.url });
      cleanups.push(async () => {
        await context.close();
        await connection.close();
      });
      await context.addInitScript(() => localStorage.setItem('gigboy.concert.quickMenuIntroSeen', '1'));
      return { page: await context.newPage(), connection };
    };
    const signUp = async (member: Member, inviteId: string) => {
      const name = `member-${crypto.randomUUID().slice(0, 8)}`;
      const { error } = await send<{ error: string | null }>(member.page.request, `/api/band-invites/${inviteId}/signup`, {
        username: name, email: `${name}@example.com`, password: PASSWORD,
      });
      expect(error).toBeNull();
    };
    const admin = await device();
    const api = admin.page.request;
    const { user } = await send<{ user: unknown }>(api, '/api/auth/login', { email: 'admin@example.com', password: PASSWORD });
    expect(user).toBeTruthy();
    const { band } = await send<{ band: { id: string } }>(api, '/api/bands', { name: 'The Test Band' });
    const path = `/api/bands/${band.id}`;
    const songIds: string[] = [];
    for (const [title, tempo] of [['Opener', 120], ['Closer', 90]] as const) {
      const { song } = await send<{ song: { id: string } }>(api, `${path}/songs`, {
        id: crypto.randomUUID(), title, tempo, timeSignature: '4/4', language: 'en', chordpro: chart(title),
      });
      songIds.push(song.id);
    }
    const uploaded = await api.post(`${path}/songs/${songIds[0]}/recordings`, {
      multipart: { file: { name: 'take.wav', mimeType: 'audio/wav', buffer: wav() }, name: 'First take', durationMs: '1000' },
    });
    expect(uploaded.ok()).toBe(true);
    const { setlist } = await send<{ setlist: { id: string } }>(api, `${path}/setlists`, {
      id: crypto.randomUUID(), name: 'Friday', songIds,
    });
    const policy = await api.patch(`/api/admin/bands/${band.id}/member-signup`, { data: { memberSignup: 'owner' } });
    expect(policy.ok()).toBe(true);
    const { inviteId } = await send<{ inviteId: string }>(api, `${path}/invite-link`, { allowSignup: true });

    await provide({
      id: band.id,
      setlistId: setlist.id,
      inviteId,
      owner: admin,
      signedOut: device,
      join: async () => {
        const member = await device();
        await signUp(member, inviteId);
        return member;
      },
    });
    // The admin owns every test's band, and the app loads all of an owner's bands.
    await api.delete(path);
    for (const cleanup of cleanups) await cleanup();
  },
});

export { expect };
