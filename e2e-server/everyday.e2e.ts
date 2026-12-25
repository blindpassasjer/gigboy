import type { Page } from '@playwright/test';
import { expect, PASSWORD, test } from './fixtures';

const chart = (page: Page) => page.locator('.chord-display');

/** The edit page saves by itself. */
async function autosaved(page: Page) {
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Back to song' }).click();
}

async function songMenu(page: Page, item: string) {
  await page.getByRole('button', { name: 'More actions' }).first().click();
  await page.getByRole('menuitem', { name: item }).click();
}

test('someone new joins through an invite link, signs out and in again', async ({ band }) => {
  const { page } = await band.signedOut();
  await page.goto(`/band-invite/${band.inviteId}`);
  await expect(page.getByText('The Test Band').first()).toBeVisible();
  const name = `new-${crypto.randomUUID().slice(0, 8)}`;
  await page.getByLabel('Email').fill(`${name}@example.com`);
  await page.getByLabel('Username').fill(name);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: /Create account|Sign up|Join/ }).click();
  await expect(page.getByText('Opener').first()).toBeVisible();

  await page.goto('/profile');
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email').fill(`${name}@example.com`);
  await page.getByLabel('Password').fill('not the password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText(/incorrect|invalid|wrong/i)).toBeVisible();
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Profile' })).toBeVisible();
});

test('a song is written, edited, deleted and restored', async ({ band }) => {
  const { page } = await band.join();
  await page.goto(`/bands/${band.id}/library`);
  await page.getByRole('link', { name: 'New song' }).click();
  await page.getByPlaceholder('Song title').fill('Danny Boy');
  await page.getByPlaceholder('3:45').fill('4:05');
  await page.locator('textarea').fill('[G]Oh Danny [C]boy');
  await page.getByRole('button', { name: 'Save song' }).first().click();
  await expect(page.getByRole('heading', { name: 'Danny Boy', level: 1 })).toBeVisible();
  await expect(chart(page)).toContainText('Oh Danny');

  await page.getByRole('button', { name: 'Edit Danny Boy', exact: true }).click();
  await page.locator('textarea').fill('[G]The pipes, the [C]pipes');
  await autosaved(page);
  await expect(chart(page)).toContainText('The pipes');
  await page.reload();
  await expect(chart(page)).toContainText('The pipes');

  // Deleted songs wait in the trash, with everything they had.
  await songMenu(page, 'Delete song');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Move to trash' }).click();
  await expect(page.getByPlaceholder(/Search songs/)).toBeVisible();
  await page.goto(`/bands/${band.id}/trash`);
  await expect(page.getByText('Danny Boy')).toBeVisible();
  await page.getByRole('button', { name: /^Restore/ }).first().click();
  await expect(page.getByText('Trash is empty.')).toBeVisible();
  const { songs } = await (await page.request.get(`/api/bands/${band.id}/songs`)).json();
  expect(songs.find((song: { title: string }) => song.title === 'Danny Boy')).toMatchObject({
    chordpro: '[G]The pipes, the [C]pipes', durationSeconds: 245,
  });
});

test("a member's edit shows up for the others", async ({ band }) => {
  const [writer, reader] = [await band.join(), await band.join()];
  await reader.page.goto(`/bands/${band.id}/library`);
  await expect(reader.page.getByText('Opener').first()).toBeVisible();

  await writer.page.goto(`/bands/${band.id}/library`);
  await writer.page.getByText('Opener').first().click();
  await writer.page.getByRole('button', { name: 'Edit Opener', exact: true }).click();
  await writer.page.getByPlaceholder('Song title').fill('Grand opener');
  await autosaved(writer.page);
  await expect(writer.page.getByRole('heading', { name: 'Grand opener', level: 1 })).toBeVisible();

  await reader.page.reload();
  await expect(reader.page.getByText('Grand opener').first()).toBeVisible();
});

test("the band's logo is shown as the current one, also after a reload", async ({ band }) => {
  const { page } = band.owner;
  await page.goto(`/bands/${band.id}/settings`);
  await expect(page.locator('#band-logo-input')).toBeAttached();
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 64, height: 64 } });
  await page.locator('#band-logo-input').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
  const inUse = page.getByText('Current logo', { exact: true });
  await expect(inUse).toBeVisible();
  await page.reload();
  await expect(inUse).toBeVisible();
});

test('a deleted song comes back with its recording', async ({ band }) => {
  const { page } = await band.join();
  await page.goto(`/bands/${band.id}/library`);
  await page.getByText('Opener').first().click();
  await expect(chart(page)).toContainText('Opener line 1');
  await songMenu(page, 'Delete song');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Move to trash' }).click();
  await expect(page.getByPlaceholder(/Search songs/)).toBeVisible();
  await page.goto(`/bands/${band.id}/trash`);
  await page.getByRole('button', { name: /^Restore/ }).first().click();
  await expect(page.getByText('Trash is empty.')).toBeVisible();

  const get = async (path: string) => (await page.request.get(`/api/bands/${band.id}/${path}`)).json();
  const opener = (await get('songs')).songs.find((song: { title: string }) => song.title === 'Opener');
  const [recording] = (await get(`songs/${opener.id}/recordings`)).recordings;
  expect(recording.name).toBe('First take');
  const audio = await page.request.get(`/api/bands/${band.id}/songs/${opener.id}/recordings/${recording.id}/download`);
  expect((await audio.body()).subarray(0, 4).toString()).toBe('RIFF');
});
