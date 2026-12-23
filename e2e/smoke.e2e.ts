import { expect, test as base, type Page } from '@playwright/test';

/**
 * Smoke tests: the main screens open and their key controls respond, with no uncaught errors.
 * They run against the demo build, so the data is the seeded "Gigboy Demo Band".
 */
const test = base.extend<{ page: Page }>({
  page: async ({ page }, provide) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    // Skip concert mode's one-time intro overlay.
    await page.addInitScript(() => localStorage.setItem('gigboy.concert.quickMenuIntroSeen', '1'));
    await page.goto('/');
    await expect(page.getByText('Amazing Grace').first()).toBeVisible();
    await provide(page);
    expect(errors, 'uncaught errors in the page').toEqual([]);
  },
});

/** On a phone the sidebar is a drawer: open it first. */
async function openSidebarLink(page: Page, name: string) {
  const toggle = page.getByRole('button', { name: 'Open sidebar' });
  if (await toggle.isVisible()) await toggle.click();
  await page.getByText(name, { exact: true }).first().click();
}

test('library lists the songs and filters by search', async ({ page }) => {
  await page.getByPlaceholder(/Search songs/).fill('danny');
  await expect(page.getByText('Danny Boy').first()).toBeVisible();
  await expect(page.getByText('Amazing Grace')).toHaveCount(0);
});

test('song page: metronome and tuner open', async ({ page }) => {
  await page.getByText('Amazing Grace').first().click();
  await expect(page.getByRole('heading', { name: 'Amazing Grace' }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Show tempo' }).click();
  await expect(page.locator('.metronome')).toBeVisible();
  await page.getByRole('button', { name: 'Hide tempo' }).click();

  await page.getByRole('button', { name: 'Show tuner' }).click();
  await expect(page.getByRole('button', { name: /Stop tuner/ })).toBeVisible();
});

test('concert mode: pages turn, the menu and its tuner open', async ({ page }) => {
  await openSidebarLink(page, 'Saturday Night Gig');
  await page.locator('a[title^="Start concert"]').first().click();
  // Page Down turns pages and then moves on to the next song; Page Up comes back.
  const position = page.locator('.concert-song-position');
  await expect(position).toHaveText('1/4');
  for (let i = 0; i < 10 && (await position.textContent()) === '1/4'; i += 1) {
    await page.keyboard.press('PageDown');
    await page.waitForTimeout(300);
  }
  await expect(position).toHaveText('2/4');
  await page.keyboard.press('PageUp');
  await expect(position).toHaveText('1/4');

  await page.keyboard.press('m');
  await page.getByRole('button', { name: 'Tuner' }).click();
  await expect(page.getByRole('button', { name: /Stop tuner/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /Stop tuner/ })).toHaveCount(0);
});

test('user guide opens an article with its pictures', async ({ page }) => {
  await page.goto('/help');
  await page.getByRole('link', { name: /Concert mode/i }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const img = page.locator('main img').first();
  await expect(img).toBeVisible();
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
});

test('gigs: a member answers whether they can make it', async ({ page }) => {
  await page.goto('/bands/demo-band/gigs');
  await page.getByRole('button', { name: 'Cards view' }).click();
  const card = page.locator('.gigs-item', { hasText: 'Saturday Night at The Corner Pub' }).first();
  const yes = card.getByRole('button', { name: 'Yes', exact: true });
  await yes.click();
  await expect(yes).toHaveAttribute('aria-pressed', 'true');
  await expect(card.locator('.gigs-avail-member.gigs-avail--yes', { hasText: '(you)' })).toBeVisible();
  // Tapping the same answer again takes it back.
  await yes.click();
  await expect(yes).toHaveAttribute('aria-pressed', 'false');
  await expect(card.locator('.gigs-avail-member.gigs-avail--none', { hasText: '(you)' })).toBeVisible();
});

test('offline: a setlist is saved, listed on the profile page and removed', async ({ page }) => {
  await openSidebarLink(page, 'Saturday Night Gig');
  await page.getByRole('button', { name: /^Save "Saturday Night Gig" on this device/ }).click();
  const saved = page.getByRole('button', { name: /^"Saturday Night Gig" is saved on this device/ });
  await expect(saved).toBeVisible();

  await page.locator('a[href$="/profile"]').first().click();
  const remove = page.getByRole('button', { name: 'Remove "Saturday Night Gig" from this device' });
  await expect(remove).toBeVisible();
  await remove.click();
  await expect(page.getByText('Nothing saved yet.', { exact: false })).toBeVisible();
});

test('offline: a press kit and a technical rider are saved and listed', async ({ page }) => {
  for (const name of ['Festival Booking Kit', 'Festival Full Band']) {
    await openSidebarLink(page, name);
    await page.getByRole('button', { name: `Save "${name}" on this device`, exact: false }).click();
    await expect(page.getByRole('button', { name: `"${name}" is saved on this device`, exact: false })).toBeVisible();
  }
  await page.locator('a[href$="/profile"]').first().click();
  const items = page.locator('.offline-items li');
  await expect(items).toContainText(['Press kit', 'Tech rider']);
});

test('moving a song to the trash asks first, and says so on the next page', async ({ page }) => {
  await page.getByText('Danny Boy').first().click();
  const askToDelete = async () => {
    await page.getByRole('button', { name: 'More actions' }).first().click();
    await page.getByRole('menuitem', { name: 'Delete song' }).click();
  };
  await askToDelete();
  const question = page.getByRole('alertdialog');
  await expect(question).toContainText('Danny Boy');
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);

  await askToDelete();
  await question.getByRole('button', { name: 'Move to trash' }).click();
  await expect(page.getByPlaceholder(/Search songs/)).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator('.toast--success')).toBeVisible();
});
