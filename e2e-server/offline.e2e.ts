import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/** Opens the app with its service worker in charge, as on any visit after the first. */
async function openApp(page: Page, path: string) {
  await page.goto(path);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

async function saveSetlist(page: Page, band: { id: string; setlistId: string }) {
  await openApp(page, `/bands/${band.id}/setlists/${band.setlistId}`);
  await page.getByRole('button', { name: /^Save "Friday" on this device/ }).click();
  await expect(page.getByRole('button', { name: /^"Friday" is saved on this device/ })).toBeVisible();
}

for (const state of ['down', 'stalled'] as const) {
  test(`a saved setlist opens on stage with the connection ${state}`, async ({ band }) => {
    const { page, connection } = await band.join();
    await saveSetlist(page, band);
    connection.set(state);

    await page.goto(`/bands/${band.id}/setlists/${band.setlistId}/concert`);
    await expect(page.locator('.concert-song-position')).toHaveText('1/2', { timeout: 20_000 });
    await expect(page.getByText('Opener line').first()).toBeVisible();
    await page.keyboard.press('m');
    await page.getByRole('dialog').getByRole('button', { name: 'Next song' }).click();
    await expect(page.getByText('Closer line').first()).toBeVisible();
  });
}

test('a saved recording plays without a connection, also from the middle', async ({ band }) => {
  const { page, connection } = await band.join();
  await saveSetlist(page, band);
  connection.set('down');
  const answer = await page.evaluate(async (bandId) => {
    const { songs } = await (await fetch(`/api/bands/${bandId}/songs`)).json();
    const opener = songs.find((song: { title: string }) => song.title === 'Opener');
    const { recordings } = await (await fetch(`/api/bands/${bandId}/songs/${opener.id}/recordings`)).json();
    const link = `${recordings[0].downloadUrl}?offline=1`;
    const audio = new Audio(link);
    const duration = await new Promise((resolve, reject) => {
      audio.onloadedmetadata = () => resolve(audio.duration);
      audio.onerror = () => reject(audio.error);
    });
    const part = await fetch(link, { headers: { range: 'bytes=100-199' } });
    return { duration, status: part.status, bytes: (await part.arrayBuffer()).byteLength };
  }, band.id);
  expect(answer).toEqual({ duration: 1, status: 206, bytes: 100 });
});

test('the gigs come along with a saved setlist', async ({ band }) => {
  const { page, connection } = await band.join();
  const created = await page.request.post(`/api/bands/${band.id}/gigs`, {
    data: { id: `gig-${band.id}`, title: 'Harbour show', venue: 'The Quay', contactName: 'Sam', startsAt: new Date(Date.now() + 86_400_000).toISOString(), status: 'confirmed' },
  });
  expect(created.ok()).toBe(true);
  await saveSetlist(page, band);
  connection.set('down');

  await page.goto(`/bands/${band.id}/gigs`);
  await page.getByRole('button', { name: 'Cards view' }).click();
  const card = page.locator('.gigs-item', { hasText: 'Harbour show' });
  await expect(card).toContainText('The Quay');
  await expect(card).toContainText('Sam');
  await expect(card.getByRole('button', { name: /on this device/ })).toHaveCount(0);
});

test('a change made elsewhere arrives once the connection is back', async ({ band }) => {
  const [here, elsewhere] = [await band.join(), await band.join()];
  await saveSetlist(here.page, band);
  here.connection.set('down');
  const { setlist } = await (await elsewhere.page.request.put(`/api/bands/${band.id}/setlists/${band.setlistId}`, {
    data: { name: 'Friday, encore', songIds: [] },
  })).json();
  expect(setlist.name).toBe('Friday, encore');

  await here.page.reload();
  await expect(here.page.getByText('Friday', { exact: true }).first()).toBeVisible();
  here.connection.set('up');
  await here.page.reload();
  await expect(here.page.getByText('Friday, encore').first()).toBeVisible();
  // The saved copy is brought up to date as well.
  await expect.poll(() => here.page.evaluate(() => localStorage.getItem('gigboy-offline-items'))).toContain('encore');
});

test('signing out takes the saved songs off the device', async ({ band }) => {
  const { page, connection } = await band.join();
  await saveSetlist(page, band);
  await page.goto('/profile');
  await page.getByRole('button', { name: /^(Sign|Log) out$/ }).click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  const left = await page.evaluate(async () => {
    const names = (await caches.keys()).filter((name) => !name.startsWith('workbox-precache'));
    const urls = await Promise.all(names.map(async (name) => (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname)));
    return urls.flat();
  });
  expect(left).toEqual([]);

  connection.set('down');
  await page.goto(`/bands/${band.id}/setlists/${band.setlistId}`);
  await page.waitForTimeout(1000);
  await expect(page.getByText('Friday')).toHaveCount(0);
});
