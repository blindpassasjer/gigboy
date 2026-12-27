import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/** Playwright's pages are always in view, so the app is told otherwise. */
async function setVisibility(page: Page, state: 'visible' | 'hidden') {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { value, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

/** Opens the app with its service worker in charge, and counts how often the page loads after that. */
async function openApp(page: Page, path: string) {
  await page.goto(path);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const loads: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) loads.push(request.url());
  });
  return loads;
}

/** Waits until the new version has been fetched and stands ready. */
async function fetchUpdate(page: Page) {
  await page.evaluate(async () => {
    const registration = (await navigator.serviceWorker.getRegistration())!;
    await registration.update();
  });
  await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
}

const isWaiting = (page: Page) =>
  page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));

test('a new version loads once, when the app goes to the background', async ({ band }) => {
  const { page, connection } = await band.join();
  const loads = await openApp(page, `/bands/${band.id}/setlists/${band.setlistId}`);
  await expect(page.getByText('Friday').first()).toBeVisible();

  connection.publishUpdate();
  await fetchUpdate(page);
  await page.waitForTimeout(2500);
  expect(loads).toHaveLength(0);

  await setVisibility(page, 'hidden');
  await expect.poll(() => loads.length).toBe(1);
  await page.waitForTimeout(2500); // the second load used to come a second later
  expect(loads).toHaveLength(1);
  expect(await isWaiting(page)).toBe(false);
  await expect(page.getByText('Friday').first()).toBeVisible();
});

test('a new version leaves a half-filled form alone', async ({ band }) => {
  const { page, connection } = await band.join();
  const loads = await openApp(page, `/bands/${band.id}/library`);
  await page.getByRole('link', { name: 'New song' }).click();
  const field = page.getByPlaceholder('Song title');
  await field.fill('Half a title');

  connection.publishUpdate();
  await fetchUpdate(page);
  await setVisibility(page, 'hidden');
  await page.waitForTimeout(2500);
  await setVisibility(page, 'visible');
  expect(loads).toHaveLength(0);
  await expect(field).toHaveValue('Half a title');
});

test('a manual refresh brings the new version', async ({ band }) => {
  const { page, connection } = await band.join();
  const loads = await openApp(page, `/bands/${band.id}/setlists/${band.setlistId}`);
  connection.publishUpdate();
  await fetchUpdate(page);
  await page.reload();
  await expect.poll(async () => !(await isWaiting(page).catch(() => true))).toBe(true);
  await page.waitForTimeout(2500);
  expect(loads).toHaveLength(2); // the refresh itself, and the new version
});
