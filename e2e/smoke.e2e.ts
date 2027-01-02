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

test('concert mode: a count-in starts the leader and a follower together', async ({ page, context, isMobile }) => {
  test.skip(isMobile, 'an emulated phone draws only its front tab, and this needs two at once');
  // Two tabs of the demo share a session, once they agree on its (random) setlist id.
  await context.addInitScript(() => {
    let seed = 7;
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  });
  const enter = async (tab: Page, role: 'Lead' | 'Follow') => {
    await tab.goto('/');
    await expect(tab.getByText('Amazing Grace').first()).toBeVisible();
    await openSidebarLink(tab, 'Saturday Night Gig');
    await tab.locator('a[title^="Start concert"]').first().click();
    await expect(tab.locator('.concert-song-position')).toHaveText('1/4');
    await tab.keyboard.press('m');
    await tab.getByRole('radio', { name: 'Autoscroll', exact: true }).click();
    await tab.getByRole('button', { name: role, exact: true }).click();
    await tab.keyboard.press('Escape');
  };
  const follower = await context.newPage();
  await follower.addInitScript(() => localStorage.setItem('gigboy.concert.quickMenuIntroSeen', '1'));
  await enter(follower, 'Follow');
  await enter(page, 'Lead');

  await page.getByRole('button', { name: /^Count in/ }).click();
  await Promise.all([page, follower].map(async (tab) => {
    // Any beat will do: each shows for under a second.
    const number = tab.locator('.concert-count-in-number', { hasText: /^[123]$/ });
    await number.waitFor();
    // Big, but clear of the first lines of the chart.
    const panel = (await tab.locator('.concert-count-in').boundingBox())!;
    const line = (await tab.locator('.chord-display [data-line-id]').first().boundingBox())!;
    expect(await number.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(150);
    const beside = panel.x >= line.x + line.width || panel.x + panel.width <= line.x;
    expect(beside || panel.y >= line.y + line.height).toBe(true);
  }));
  for (const tab of [page, follower]) {
    await expect(tab.locator('.concert-count-in')).toHaveCount(0);
    await expect(tab.getByRole('button', { name: /^Pause autoscroll/ })).toBeVisible();
  }
  await page.keyboard.press(' ');
  await expect(follower.getByRole('button', { name: /^Start autoscroll/ })).toBeVisible();
});

test('concert menu: settings keep it open, and autoscroll counts in first when ticked', async ({ page }) => {
  await openSidebarLink(page, 'Saturday Night Gig');
  await page.locator('a[title^="Start concert"]').first().click();
  await expect(page.locator('.concert-song-position')).toHaveText('1/4');
  await page.keyboard.press('m');
  const menu = page.getByRole('dialog', { name: 'Quick actions' });
  await menu.getByRole('radio', { name: 'Autoscroll', exact: true }).click();
  await menu.getByRole('checkbox', { name: 'Count in first' }).click();
  await menu.getByRole('button', { name: 'Next song' }).click();
  await expect(menu.getByText('Song 2 of 4')).toBeVisible();
  await menu.getByRole('button', { name: 'Previous song' }).click();

  const displayTab = menu.getByRole('button', { name: 'Display', exact: true });
  const phone = await displayTab.isVisible();
  if (phone) await displayTab.click();
  await menu.getByRole('button', { name: 'Increase text size' }).click();
  await expect(menu.getByText('110%')).toBeVisible();
  // The song stays in view above the sheet.
  const title = (await page.locator('.concert-song-position').boundingBox())!;
  expect((await menu.boundingBox())!.y).toBeGreaterThan(title.y + title.height);
  if (phone) await menu.getByRole('button', { name: 'Song', exact: true }).click();

  await menu.getByRole('button', { name: 'Start autoscroll' }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.locator('.concert-count-in')).toBeVisible();
  await expect(page.locator('.concert-count-in')).toHaveCount(0);
  const pause = page.getByRole('button', { name: /^Pause autoscroll/ });
  await expect(pause).toBeVisible();

  // Pulling the handle down closes the menu.
  await page.keyboard.press('m');
  await menu.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const handle = (await page.locator('.concert-menu-handle').boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + 10);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + 130, { steps: 4 });
  await page.mouse.up();
  await expect(menu).toHaveCount(0);
});

test('concert menu on a phone: the handle pulls up to every tab, down to one, and down to close', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a wide screen always shows every tab');
  await openSidebarLink(page, 'Saturday Night Gig');
  await page.locator('a[title^="Start concert"]').first().click();
  await expect(page.locator('.concert-song-position')).toHaveText('1/4');
  await page.keyboard.press('m');
  const menu = page.getByRole('dialog', { name: 'Quick actions' });
  const pull = async (dy: number) => {
    await menu.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const handle = (await page.locator('.concert-menu-handle').boundingBox())!;
    await page.mouse.move(handle.x + handle.width / 2, handle.y + 10);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + 10 + dy, { steps: 4 });
    await page.mouse.up();
  };
  const layout = menu.getByRole('radio', { name: 'Pages', exact: true });
  const textSize = menu.getByRole('button', { name: 'Increase text size' });
  const follow = menu.getByRole('button', { name: 'Follow' }).or(menu.getByRole('radio', { name: 'Follow' }));
  await expect(layout).toBeVisible();
  await expect(textSize).toBeHidden();

  await pull(-200);
  for (const control of [layout, textSize, follow]) await expect(control).toBeInViewport();
  await textSize.click();
  await expect(menu.getByText('110%')).toBeVisible();

  await pull(130);
  await expect(layout).toBeVisible();
  await expect(textSize).toBeHidden();

  // A tab goes to that one alone.
  await pull(-200);
  await menu.getByRole('button', { name: 'Display', exact: true }).click();
  await expect(layout).toBeHidden();
  await expect(textSize).toBeVisible();

  await pull(130);
  await expect(menu).toHaveCount(0);
});

for (const how of ['right-click', 'two-finger tap', 'cog'] as const) {
  test(`concert menu: a ${how} opens it, and closes it when it is open`, async ({ page }) => {
    await openSidebarLink(page, 'Saturday Night Gig');
    await page.locator('a[title^="Start concert"]').first().click();
    await expect(page.locator('.concert-song-position')).toHaveText('1/4');
    const menu = page.getByRole('dialog', { name: 'Quick actions' });
    const cdp = await page.context().newCDPSession(page);
    const gesture = async () => {
      if (how === 'cog') return page.locator('.concert-menu-btn').click();
      const chart = (await page.locator('.concert-page-viewport').boundingBox())!;
      const [x, y] = [chart.x + 60, chart.y + 40];
      if (how === 'right-click') return page.mouse.click(x, y, { button: 'right' });
      const one = { x, y, id: 1 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [one] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [one, { x: x + 80, y, id: 2 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    for (const open of [1, 0, 1, 0]) {
      await gesture();
      await expect(menu).toHaveCount(open);
      // It stays that way once the whole gesture is over.
      await page.waitForTimeout(300);
      await expect(menu).toHaveCount(open);
    }
  });
}

test('user guide opens an article with its pictures', async ({ page }) => {
  await page.goto('/help');
  await page.getByRole('link', { name: /Concert mode/i }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const img = page.locator('main img').first();
  await expect(img).toBeVisible();
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
});

test('gigs: a new gig fits the screen, is listed once, and its card opens the setlist', async ({ page }) => {
  await page.goto('/bands/demo-band/gigs');
  await page.getByRole('button', { name: 'Cards view' }).click();
  await page.getByRole('button', { name: /^New gig/ }).click();
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBe(0);
  await page.getByLabel('Title').fill('Brand new gig');
  await page.locator('.gigs-form select', { hasText: 'Saturday Night Gig' }).selectOption({ label: 'Saturday Night Gig' });
  await page.getByRole('button', { name: 'Save gig' }).click();
  const card = page.locator('.gigs-item', { hasText: 'Brand new gig' });
  await expect(card).toHaveCount(1);
  await card.getByRole('link', { name: 'Saturday Night Gig' }).click();
  await expect(page).toHaveURL(/\/setlists\//);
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

test('technical rider: the sheet for the sound engineer', async ({ page }) => {
  await openSidebarLink(page, 'Festival Full Band');
  await page.getByRole('button', { name: /More actions/ }).first().click();
  await page.getByRole('menuitem', { name: /Print/ }).click();
  // The page being left has an input list too.
  await expect(page.getByRole('button', { name: 'Print / Save as PDF' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Input list' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Overhead stage left' })).toBeVisible();
  await expect(page.getByText('Jonas Berg (bass)')).toBeVisible();
});

test('a horn player reads their own chords on the song page and in concert mode', async ({ page }) => {
  await page.goto('/profile');
  await page.getByRole('radio', { name: /^B♭/ }).click();
  await expect(page.getByRole('radio', { name: /^B♭/ })).toBeChecked();

  await page.goto('/');
  await page.getByText('Danny Boy').first().click();
  await expect(page.getByText('You read (B♭)')).toBeVisible();
  await expect(page.locator('.key-stepper--readout')).toHaveText('D');
  // The chart is in C: C, F, C, G.
  await expect(page.getByRole('button', { name: 'Increase capo' })).toHaveCount(0);
  await expect(page.locator('.song-view-body')).toContainText('Bm');

  // Unticked, they see the band's chords, also in concert mode and after a reload.
  const concert = page.getByRole('button', { name: 'Open in concert mode' });
  const reading = page.getByRole('checkbox', { name: 'You read (B♭)' });
  await reading.click();
  await expect(reading).not.toBeChecked();
  await expect(page.locator('.song-view-body')).not.toContainText('Bm');
  await page.reload();
  await expect(reading).not.toBeChecked();
  await concert.click();
  await expect(page.getByText('Am', { exact: true }).first()).toBeVisible();
  await page.goBack();

  await reading.click();
  await expect(page.locator('.song-view-body')).toContainText('Bm');
  await concert.click();
  await expect(page.getByText('Bm', { exact: true }).first()).toBeVisible();
});

test('a capo changes nothing until it moves the song for the band', async ({ page }) => {
  await page.getByText('Danny Boy').first().click();
  const chart = page.locator('.song-view-body');
  const key = page.locator('.key-stepper').first();
  const badge = page.locator('.song-meta-badge--key');
  const moves = page.getByRole('checkbox', { name: 'Capo moves the song' });
  const concert = page.getByRole('button', { name: 'Open in concert mode' });
  const up = page.getByRole('button', { name: 'Increase capo' });
  const down = page.getByRole('button', { name: 'Decrease capo' });
  // The chart is in C, with an Am. Its tab starts on fret 3 of the A string.
  const tab = page.locator('.tab-content').first();
  await expect(tab).toContainText('A|3');
  await expect(moves).not.toBeChecked();
  await up.click();
  await up.click();
  await expect(badge).toHaveText('C');
  await expect(chart).toContainText('Am');
  await concert.click();
  await expect(page.getByText('Capo 2').first()).toBeVisible();
  await expect(page.getByText('Am', { exact: true }).first()).toBeVisible();
  await page.goBack();

  // Ticked, the band moves up to D and this player's chords stay, also in concert mode.
  await moves.click();
  await expect(key).toContainText('D');
  await expect(badge).toHaveText('D');
  await expect(chart).toContainText('Am');
  await expect(tab).toContainText('A|3');
  await page.reload();
  await expect(moves).toBeChecked();
  await expect(chart).toContainText('Am');
  await concert.click();
  await expect(tab).toContainText('A|3');
  await expect(page.getByText('Am', { exact: true }).first()).toBeVisible();
  await page.goBack();

  await down.click();
  await down.click();
  await expect(badge).toHaveText('C');
  await expect(chart).toContainText('Am');
});

test('a tab goes up an octave when the song is moved below the open strings', async ({ page }) => {
  await page.getByText('Danny Boy').first().click();
  const tab = page.locator('.tab-content').first();
  await expect(tab).toContainText('A|3');
  await expect(page.getByText('Shown an octave higher')).toHaveCount(0);
  await page.getByRole('button', { name: 'Transpose down' }).click();
  await expect(page.getByText('Shown an octave higher').first()).toBeVisible();
  await expect(tab).toContainText('A|14');
  const widths = (await tab.innerText()).trimEnd().split('\n').map((line) => line.length);
  expect(new Set(widths).size).toBe(1);
});
