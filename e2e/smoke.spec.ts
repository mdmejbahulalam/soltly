import { expect, test, type Page } from '@playwright/test';

/**
 * Smoke tests: the app boots against the mock API and the main paths work.
 * The mock database lives in the page, so every test starts from the same data.
 */

const isPhone = (name: string) => name === 'phone';

async function open(page: Page, path: string) {
  await page.goto(path);
  // The mock service worker must be answering before anything else is asserted.
  await expect(page.getByRole('main')).toBeVisible();
}

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('calendar', () => {
  test('opens on the right view for the screen and shows posts', async ({ page }, info) => {
    await open(page, '/calendar');
    const views = page.getByRole('group', { name: 'Calendar view' });
    await expect(views.getByRole('button', { name: isPhone(info.project.name) ? 'Day' : 'Week' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // Seeded posts render as chips.
    await expect(page.getByRole('button', { name: /post at/ }).first()).toBeVisible();
    await noSidewaysScroll(page);
  });

  test('switches between month, week, day and list, and steps through time', async ({ page }) => {
    await open(page, '/calendar?view=week&date=2026-11-18');
    const views = page.getByRole('group', { name: 'Calendar view' });
    const title = page.getByRole('heading', { level: 1 });

    await expect(title).toHaveText('Nov 16 – 22, 2026');

    await views.getByRole('button', { name: 'Month' }).click();
    await expect(title).toHaveText('November 2026');
    await expect(page).toHaveURL(/view=month/);
    await expect(page.getByRole('columnheader')).toHaveCount(7);
    await page.getByRole('button', { name: 'Next month' }).click();
    await expect(title).toHaveText('December 2026');

    await views.getByRole('button', { name: 'Day' }).click();
    await expect(page.getByRole('button', { name: 'Next day' })).toBeVisible();

    await views.getByRole('button', { name: 'List' }).click();
    await expect(page.getByRole('button', { name: 'Previous month' })).toBeVisible();
  });

  test('keyboard shortcuts switch the view', async ({ page }, info) => {
    test.skip(isPhone(info.project.name), 'No hardware keyboard on the phone profile');
    await open(page, '/calendar?view=week');
    const views = page.getByRole('group', { name: 'Calendar view' });
    await page.keyboard.press('m');
    await expect(views.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('l');
    await expect(views.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('d');
    await expect(views.getByRole('button', { name: 'Day' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('tapping a day in the month opens that day', async ({ page }, info) => {
    test.skip(!isPhone(info.project.name), 'Day tap targets are the phone layout');
    await open(page, '/calendar?view=month&date=2026-11-18');
    await page.getByRole('button', { name: /^Open Wednesday November 18/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Wednesday, Nov 18, 2026');
    await noSidewaysScroll(page);
  });

  test('"Move to…" reschedules a post and Undo puts it back', async ({ page }) => {
    await open(page, '/calendar');
    await page.getByRole('button', { name: 'Create post' }).first().click();
    const caption = `Move me ${Date.now()}`;
    await createPost(page, caption);

    const scheduledAt = (await postByCaption(page, caption))?.scheduledAt as string;
    expect(scheduledAt).toBeTruthy();
    const day = new Date(scheduledAt);

    // The list view has no drag, so this is the keyboard path every view shares.
    const ymd = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    // A full page load would reset the in-page mock database, so navigate inside the app.
    await page.evaluate((to) => {
      history.pushState({}, '', to);
      dispatchEvent(new PopStateEvent('popstate'));
    }, `/calendar?view=list&date=${ymd(day)}`);

    await page.getByRole('button', { name: new RegExp(caption) }).click();
    await page.getByRole('button', { name: 'Move to…' }).click();
    const target = new Date(day.getTime() + 3 * 24 * 3600 * 1000);
    await page.getByLabel('Date').fill(ymd(target));
    await page.getByRole('button', { name: 'Move post' }).click();

    await expect(page.getByText('Post moved', { exact: true })).toBeVisible();
    await expect.poll(async () => (await postByCaption(page, caption))?.scheduledAt).not.toBe(scheduledAt);

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await postByCaption(page, caption))?.scheduledAt).toBe(scheduledAt);
  });
});

/** The mock API answers inside the page, so read it from there. */
async function postByCaption(page: Page, caption: string) {
  return page.evaluate(async (text) => {
    const posts = (await fetch('/api/posts').then((r) => r.json())) as { caption: string; status: string; scheduledAt?: string }[];
    return posts.find((p) => p.caption === text) ?? null;
  }, caption);
}

/** Fills the composer (already open) and schedules for the default time. The first connected channel is preselected. */
async function createPost(page: Page, caption: string) {
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Caption').fill(caption);
  await dialog.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(dialog).toBeHidden();
}

test.describe('composer', () => {
  test('schedules a post that then exists in the mock API', async ({ page }) => {
    await open(page, '/calendar');
    await page.getByRole('button', { name: 'Create post' }).first().click();

    const caption = `Smoke test ${Date.now()}`;
    await createPost(page, caption);

    expect((await postByCaption(page, caption))?.status).toBe('scheduled');
  });

  test('blocks scheduling when no channel is selected', async ({ page }) => {
    await open(page, '/calendar');
    await page.getByRole('button', { name: 'Create post' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Caption').fill('No channel yet');
    // The first connected channel starts selected; deselect it.
    await dialog.getByRole('group', { name: 'Channels to post to' }).locator('button[aria-pressed=true]').first().click();
    await expect(dialog.getByRole('button', { name: 'Schedule', exact: true })).toBeDisabled();
  });
});

test.describe('pages', () => {
  const pages: [string, string | RegExp][] = [
    ['/queue', 'Queue'],
    ['/drafts', 'Drafts'],
    ['/approvals', 'Approvals'],
    ['/media', 'Media library'],
    ['/analytics', 'Analytics'],
    ['/inbox', 'Inbox'],
    ['/settings/channels', 'Settings'],
  ];

  for (const [path, heading] of pages) {
    test(`${path} loads`, async ({ page }) => {
      await open(page, path);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await noSidewaysScroll(page);
    });
  }

  test('viewers get no create controls', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('slotly-user', JSON.stringify({ userId: 'u_dee', role: 'viewer' }));
    });
    await open(page, '/calendar');
    await expect(page.getByRole('button', { name: 'Create post' })).toHaveCount(0);
  });
});
