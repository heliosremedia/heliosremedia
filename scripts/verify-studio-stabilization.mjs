/** Browser regressions against the rendered Studio components with synthetic responses. */
import assert from 'node:assert/strict';

const edition = { id: 'fixture-review', subject: 'Fixture review edition', seriesName: 'Fixture series',
  status: 'NEEDS_REVIEW', warnings: [], eligibleCount: 0 };
const editor = { id: 'fixture-editor', displayName: 'Fixture Editor', email: 'editor@example.test', role: 'EDITOR', title: 'Video editor', active: false };

const hasFocus = async locator => locator.evaluate(element => document.activeElement === element);
async function menuOptions(page) {
  const menu = page.getByRole('menu');
  await menu.waitFor();
  return menu.getByRole('menuitem').allTextContents();
}

async function verifyAccounts(page, base) {
  const accounts = page.getByRole('region', { name: 'Account lifecycle fixture' });
  const owner = accounts.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Fixture Owner' }) });
  const actions = name => accounts.getByRole('button', { name: 'Actions for ' + name });

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    const lockedRole = owner.getByRole('status', { name: /Owner permission role/ });
    assert.ok(await lockedRole.isVisible());
    assert.equal(await owner.getByRole('combobox').count(), 0);
    assert.equal(await owner.getByRole('link', { name: 'owner@example.test' }).getAttribute('href'), 'mailto:owner@example.test');
    const row = accounts.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Fixture Editor' }) });
    const rowBounds = await row.boundingBox();
    for (const control of [row.getByRole('textbox', { name: /Professional title/ }), row.getByRole('combobox'), actions('Fixture Editor')]) {
      const box = await control.boundingBox();
      assert.ok(box.x >= rowBounds.x && box.x + box.width <= rowBounds.x + rowBounds.width + 1);
    }
  }

  const ownerActions = actions('Fixture Owner');
  await ownerActions.press('ArrowDown');
  assert.deepEqual(await menuOptions(page), ['Reset password']);
  await page.keyboard.press('Escape');
  assert.equal(await hasFocus(ownerActions), true);

  const editorActions = actions('Fixture Editor');
  await editorActions.press('ArrowDown');
  assert.deepEqual(await menuOptions(page), ['Reset password', 'Deactivate', 'Remove access']);
  await page.keyboard.press('ArrowDown');
  assert.equal(await hasFocus(page.getByRole('menuitem', { name: 'Deactivate' })), true);
  page.once('dialog', dialog => dialog.accept());
  await page.keyboard.press('Enter');
  const editorRow = accounts.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Fixture Editor' }) });
  await editorRow.getByText('Inactive', { exact: true }).waitFor();
  await editorActions.press('ArrowDown');
  assert.deepEqual(await menuOptions(page), ['Reset password', 'Reactivate', 'Remove access']);
  await page.keyboard.press('Escape');

  await accounts.getByText('Removed accounts (1)', { exact: true }).click();
  await accounts.getByRole('button', { name: 'Restore as inactive' }).click();
  const restore = accounts.getByRole('dialog', { name: 'Restore as inactive' });
  await restore.waitFor();
  assert.equal(await restore.getByRole('button', { name: 'Restore account' }).isEnabled(), false);
  await page.keyboard.press('Escape');

  await page.goto(base + '/stabilization/admin');
  await page.getByRole('tablist', { name: 'Newsletter Studio sections' }).waitFor();
  assert.equal(await actions('Fixture Owner').count(), 0);
  assert.equal(await owner.getByRole('textbox', { name: /Professional title/ }).isEnabled(), false);
  assert.equal(await accounts.getByText('Removed accounts (1)', { exact: true }).count(), 0);
  await actions('Fixture Admin').press('ArrowDown');
  assert.deepEqual(await menuOptions(page), ['Reset password']);
  await page.keyboard.press('Escape');
  await editorActions.press('ArrowDown');
  assert.deepEqual(await menuOptions(page), ['Deactivate']);
  await page.keyboard.press('Escape');
}

async function verifyNewsletter(page) {
  const tabs = page.getByRole('tablist', { name: 'Newsletter Studio sections' });
  const editions = tabs.getByRole('tab', { name: 'Editions' });
  const review = page.getByRole('heading', { name: 'Needs Your Review' });
  await review.waitFor();
  assert.equal(await editions.getAttribute('aria-selected'), 'true');
  await page.getByRole('link', { name: /Fixture review edition/ }).waitFor();
  await page.getByRole('link', { name: /Fixture scheduled edition/ }).waitFor();
  await editions.press('ArrowRight');
  const series = tabs.getByRole('tab', { name: 'Series' });
  assert.equal(await hasFocus(series), true);
  assert.equal(await series.getAttribute('aria-selected'), 'true');
  await page.getByRole('heading', { name: 'Active Newsletter Series' }).waitFor();
  assert.equal(await review.isVisible(), false);
  assert.equal(await page.getByRole('button', { name: 'Pause', exact: true }).isVisible(), true);
  await series.press('ArrowLeft');
  await review.waitFor();
  assert.equal(await hasFocus(editions), true);
}

async function verifyEmail(page) {
  const email = page.getByRole('region', { name: 'Email delivery fixture' });
  const preview = email.getByRole('complementary', { name: 'Live email preview' });
  const subject = email.getByRole('textbox', { name: 'Subject', exact: true });
  await subject.fill('Fixture live subject');
  await preview.getByRole('heading', { name: 'Fixture live subject' }).waitFor();
  const subjectBounds = await subject.boundingBox();
  const previewBounds = await preview.boundingBox();
  assert.ok(previewBounds.x >= subjectBounds.x + subjectBounds.width, 'Desktop preview should sit alongside the composer');

  await page.setViewportSize({ width: 390, height: 844 });
  await preview.getByRole('button', { name: 'Expand live email preview' }).press('Enter');
  const expanded = page.getByRole('dialog', { name: 'Expanded live preview' });
  await expanded.getByRole('heading', { name: 'Fixture live subject' }).waitFor();
  const closePreview = expanded.getByRole('button', { name: 'Close', exact: true });
  assert.equal(await closePreview.evaluate(element => {
    for (let item = element.parentElement; item && item.getAttribute('role') !== 'dialog'; item = item.parentElement) {
      if (getComputedStyle(item).position === 'sticky') return true;
    }
    return false;
  }), true);
  await closePreview.press('Enter');
  await expanded.waitFor({ state: 'hidden' });

  await email.getByRole('tab', { name: 'Campaign History' }).click();
  await email.getByText(/^1 delivered · 2 provider accepted · 3 awaiting confirmation · 4 failed · /).waitFor();
  assert.equal(await email.getByText(/33.*sent/).count(), 0);
  await email.getByRole('button', { name: 'View campaign: Fixture campaign' }).press('Enter');
  const snapshot = email.getByRole('dialog', { name: 'Fixture campaign' });
  await snapshot.getByText('1 delivered · 2 provider accepted · 4 failed · 3 awaiting confirmation', { exact: true }).waitFor();
  await snapshot.getByText('Fixture sent message', { exact: true }).waitFor();
  await snapshot.getByRole('button', { name: 'Close sent email' }).press('Enter');
  await snapshot.waitFor({ state: 'hidden' });
  await email.getByRole('tab', { name: 'Email workspace' }).click();
  assert.equal(await subject.inputValue(), 'Fixture live subject');
}

async function verifySectionNavigation(page) {
  const nav = page.getByRole('navigation', { name: 'Fixture sections' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    const scrollTo = window.scrollTo.bind(window);
    window.scrollTo = (...args) => {
      if (typeof args[0] === 'object') document.documentElement.dataset.qaScrollBehavior = args[0].behavior;
      return scrollTo(...args);
    };
  });
  const jump = nav.getByRole('combobox', { name: 'Jump to Section' });
  assert.ok(await jump.isVisible());
  const firstSection = nav.getByRole('button', { name: 'Overview', exact: true });
  assert.equal(await firstSection.isVisible(), false);
  await jump.press('ArrowDown');
  await page.waitForFunction(() => location.hash === '#qa-section-1' && document.activeElement?.id === 'qa-section-1');
  assert.equal(await jump.inputValue(), 'qa-section-1');
  assert.equal(await page.locator('html').getAttribute('data-qa-scroll-behavior'), 'auto');

  await page.setViewportSize({ width: 1100, height: 850 });
  assert.equal(await jump.isVisible(), false);
  assert.ok(await firstSection.isVisible());
  const desktopButtons = await nav.getByRole('button').all();
  const rowTops = await Promise.all(desktopButtons.map(async button => Math.round((await button.boundingBox()).y)));
  assert.ok(new Set(rowTops).size > 1, 'Desktop controls should wrap into multiple rows in this viewport');
  await nav.getByRole('button', { name: 'Settings' }).press('Enter');
  await page.waitForFunction(() => location.hash === '#qa-section-3' && document.activeElement?.id === 'qa-section-3');
  assert.equal(await nav.getByRole('button', { name: 'Settings' }).getAttribute('aria-current'), 'location');
  const navigatorBottom = (await nav.boundingBox()).y + (await nav.boundingBox()).height;
  const targetTop = (await page.locator('#qa-section-3').boundingBox()).y;
  assert.ok(targetTop >= navigatorBottom - 1, 'Destination must clear the sticky navigator');
  await page.locator('#qa-section-5').evaluate(element => {
    const nav = document.querySelector('nav[aria-label="Fixture sections"]');
    window.scrollBy(0, element.getBoundingClientRect().top - nav.getBoundingClientRect().bottom - 12);
  });
  await page.waitForFunction(() => document.querySelector('nav[aria-label="Fixture sections"] [aria-current="location"]')?.textContent === 'History');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
}

export async function verifyStabilization(context, base) {
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let accountChanges = 0;
  let unexpectedApiCalls = 0;
  try {
    await page.route('**/api/**', async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path === '/api/admin/newsletters' && request.method() === 'GET') {
        return route.fulfill({ json: {
          success: true, data: {
            nextEdition: null,
            editions: [edition, { ...edition, id: 'fixture-scheduled', subject: 'Fixture scheduled edition', status: 'SCHEDULED' }],
            series: [{ id: 'fixture-series', name: 'Fixture series', active: true }], groups: [],
          },
        } });
      }
      if (path === '/api/admin/users' && request.method() === 'PATCH') {
        assert.deepEqual(request.postDataJSON(), { userId: editor.id, active: false });
        accountChanges++;
        return route.fulfill({ json: { success: true, user: editor } });
      }
      unexpectedApiCalls++;
      return route.abort();
    });
    await page.goto(base + '/stabilization');
    await page.getByRole('tablist', { name: 'Newsletter Studio sections' }).waitFor();
    await verifyAccounts(page, base);
    await verifyNewsletter(page);
    await verifyEmail(page);
    await verifySectionNavigation(page);
    assert.equal(accountChanges, 1);
    assert.equal(unexpectedApiCalls, 0);
    assert.deepEqual(errors, []);
    console.log('PASS: Studio account roles and lifecycle, separate newsletter queues, live and expanded email preview with provider totals, and responsive section keyboard navigation.');
  } catch (error) {
    if (errors.length > 0) console.error('Studio fixture errors:', errors);
    throw error;
  } finally {
    await page.close();
  }
}
