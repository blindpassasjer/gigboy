import type { Page } from '@playwright/test';
import { expect, test, type Member } from './fixtures';

const position = (page: Page) => page.locator('.concert-song-position');

async function enterConcert({ page }: Member, band: { id: string; setlistId: string }, role: 'Lead' | 'Follow') {
  await page.goto(`/bands/${band.id}/setlists/${band.setlistId}/concert`);
  await expect(position(page)).toHaveText('1/2');
  await page.keyboard.press('m');
  await page.getByRole('radio', { name: 'Autoscroll', exact: true }).click();
  await page.getByRole('button', { name: role, exact: true }).click();
  await page.keyboard.press('Escape');
}

/** Notes when each number of the count-in appears on this page, and when it's gone (epoch ms). */
async function timeCountIn(page: Page) {
  await page.evaluate(() => {
    const log: Array<[string, number]> = [];
    (window as unknown as { countInLog: typeof log }).countInLog = log;
    const look = () => {
      const text = document.querySelector('.concert-count-in-number')?.textContent ?? 'none';
      if (log.length === 0 || log[log.length - 1][0] !== text) log.push([text, performance.timeOrigin + performance.now()]);
      requestAnimationFrame(look);
    };
    look();
  });
  return () => page.evaluate(() => (window as unknown as { countInLog: Array<[string, number]> }).countInLog);
}

test('two members count in and set off together', async ({ band }) => {
  const [leader, follower] = [await band.join(), await band.join()];
  await enterConcert(follower, band, 'Follow');
  await enterConcert(leader, band, 'Lead');
  const logs = await Promise.all([leader, follower].map(({ page }) => timeCountIn(page)));

  await leader.page.getByRole('button', { name: /^Count in/ }).click();
  await Promise.all([leader, follower].map(async ({ page }) => {
    await expect(page.locator('.concert-count-in')).toBeVisible();
    await expect(page.locator('.concert-count-in')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Pause autoscroll/ })).toBeVisible();
  }));
  const [led, followed] = await Promise.all(logs.map((read) => read()));
  // From the first beat to the start, both show the same at the same time. The follower's screen
  // isn't in front, so allow it a few late frames.
  const beats = (log: typeof led) => log.filter(([label]) => label !== '·').slice(1);
  expect(beats(led).map(([label]) => label)).toEqual(['1', '2', '3', '4', 'none']);
  expect(beats(followed).map(([label]) => label)).toEqual(['1', '2', '3', '4', 'none']);
  beats(led).forEach(([, at], i) => expect(Math.abs(at - beats(followed)[i][1])).toBeLessThan(150));

  // And the leader stops everyone.
  await leader.page.keyboard.press(' ');
  await expect(follower.page.getByRole('button', { name: /^Start autoscroll/ })).toBeVisible();
});

test('followers turn to the song the leader is on, also after losing the connection', async ({ band }) => {
  const [leader, follower] = [await band.join(), await band.join()];
  await enterConcert(leader, band, 'Lead');
  await enterConcert(follower, band, 'Follow');

  follower.connection.set('down');
  await leader.page.keyboard.press('ArrowRight');
  await leader.page.keyboard.press('m');
  await leader.page.getByRole('dialog').getByRole('button', { name: 'Next', exact: true }).click();
  await expect(position(leader.page)).toHaveText('2/2');
  await expect(position(follower.page)).toHaveText('1/2');
  follower.connection.set('up');
  await expect(position(follower.page)).toHaveText('2/2', { timeout: 15_000 });
});

test('the leader still leads after losing the connection for a moment', async ({ band }) => {
  const [leader, follower] = [await band.join(), await band.join()];
  await enterConcert(leader, band, 'Lead');
  await enterConcert(follower, band, 'Follow');

  leader.connection.set('down');
  await leader.page.keyboard.press('m');
  await leader.page.getByRole('dialog').getByRole('button', { name: 'Next', exact: true }).click();
  await expect(position(leader.page)).toHaveText('2/2');
  await follower.page.waitForTimeout(500);
  await expect(position(follower.page)).toHaveText('1/2');
  leader.connection.set('up');
  await expect(position(follower.page)).toHaveText('2/2', { timeout: 15_000 });
});

test("a count-in the band can't get is called off, and says so", async ({ band }) => {
  const leader = await band.join();
  await enterConcert(leader, band, 'Lead');
  const countIn = leader.page.getByRole('button', { name: /^Count in/ });
  await expect(countIn).toBeVisible(); // leading, and the shared clock is known
  leader.connection.set('stalled');
  await countIn.click();
  await expect(leader.page.getByText(/Couldn't reach the band/)).toBeVisible();
  await expect(leader.page.locator('.concert-count-in')).toHaveCount(0);
});
