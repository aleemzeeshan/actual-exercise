import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { ConfigurationPage } from './page-models/configuration-page';
import { Navigation } from './page-models/navigation';
import { RulesPage } from './page-models/rules-page';

// Under Playwright the app's "today" is pinned to 2017-01-01.
const TODAY = '2017-01-01';
const SIX_DAYS_AGO = '2016-12-26';
const EIGHT_DAYS_AGO = '2016-12-24';

const LAST_SEEN_SUFFIX = '-welcomeBack.lastSeen';

test.describe('Welcome back', () => {
  let page: Page;
  let navigation: Navigation;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    navigation = new Navigation(page);
    await page.goto('/');
    await new ConfigurationPage(page).createTestFile();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  // Sets the pref the way QA tooling does (through the app's local prefs:
  // `<budgetId>-welcomeBack.lastSeen`, a JSON string), then reopens.
  async function reopenWithLastSeen(lastSeen: string | null) {
    await page.evaluate(
      ({ suffix, value }) => {
        const key = Object.keys(localStorage).find(k => k.endsWith(suffix));
        if (!key) {
          throw new Error('The first open should have stored lastSeen');
        }
        if (value === null) {
          localStorage.removeItem(key);
        } else {
          localStorage.setItem(key, value);
        }
      },
      { suffix: LAST_SEEN_SUFFIX, value: lastSeen },
    );
    await page.reload();
    await page.getByTestId('budget-table').waitFor();
  }

  async function storedLastSeen() {
    return page.evaluate(
      suffix =>
        Object.entries(localStorage).find(([k]) => k.endsWith(suffix))?.[1],
      LAST_SEEN_SUFFIX,
    );
  }

  function panel() {
    return page.getByRole('region', { name: 'Welcome back' });
  }

  function categoryPicker(payee: string) {
    return panel().getByRole('textbox', { name: `Category for ${payee}` });
  }

  // Three transactions that need a category: one with a payee history, one
  // a rule covers, one with neither.
  async function addUncategorizedTransactions() {
    const accountPage = await navigation.goToAccountPage('Bank of America');
    await accountPage.createSingleTransaction({
      payee: 'Corner Cafe',
      category: 'Restaurants',
      debit: '4.50',
    });
    for (const [payee, debit] of [
      ['Corner Cafe', '6.00'],
      ['Power Co', '80.00'],
      ['New Shop', '9.99'],
    ]) {
      await accountPage.createSingleTransaction({ payee, debit });
    }

    // Added after the transaction, so only the suggestion can apply it.
    await navigation.goToRulesPage();
    const editRuleModal = await new RulesPage(page).createNewRule();
    await editRuleModal.fill({
      conditions: [{ field: 'payee', op: 'is', value: 'Power Co' }],
      actions: [{ field: 'category', value: 'Power' }],
    });
    await editRuleModal.save();

    await navigation.goToBudgetPage();
  }

  test('lists the categories overspent this month', async () => {
    await reopenWithLastSeen(JSON.stringify(EIGHT_DAYS_AGO));

    const overspent = panel().getByRole('list', {
      name: 'Overspent this month',
    });
    await expect(overspent.getByRole('listitem')).toHaveText([
      /Clothing.*60\.00/,
    ]);
  });

  test('reviews, accepts and undoes suggestions, then dismisses', async () => {
    await addUncategorizedTransactions();
    await reopenWithLastSeen(JSON.stringify(EIGHT_DAYS_AGO));

    const counter = page.getByRole('button', {
      name: /uncategorized transactions/,
    });
    await expect(panel()).toContainText('3 transactions need a category.');
    await expect(counter).toHaveText('3 uncategorized transactions');

    await panel().getByRole('button', { name: 'Review' }).click();
    await expect(categoryPicker('Corner Cafe')).toHaveValue('Restaurants');
    await expect(categoryPicker('Power Co')).toHaveValue('Power');
    await expect(categoryPicker('New Shop')).toHaveValue('');

    await panel().getByRole('button', { name: 'Accept all' }).click();
    await expect(panel()).toContainText('Categorized 2 transactions.');
    await expect(counter).toHaveText('1 uncategorized transactions');
    await expect(panel()).toContainText('1 transactions need a category.');

    await panel().getByRole('button', { name: 'Undo' }).click();
    await expect(counter).toHaveText('3 uncategorized transactions');
    await expect(panel().getByRole('button', { name: 'Undo' })).toHaveCount(0);

    await panel().getByRole('button', { name: 'Dismiss' }).click();
    await expect(panel()).toHaveCount(0);
  });

  test('Ctrl/Cmd+Z after Accept all reverts the batch and hides Undo', async () => {
    await addUncategorizedTransactions();
    await reopenWithLastSeen(JSON.stringify(EIGHT_DAYS_AGO));

    const counter = page.getByRole('button', {
      name: /uncategorized transactions/,
    });
    await panel().getByRole('button', { name: 'Review' }).click();
    await panel().getByRole('button', { name: 'Accept all' }).click();
    await expect(counter).toHaveText('1 uncategorized transactions');

    await page.keyboard.press('ControlOrMeta+z');

    await expect(counter).toHaveText('3 uncategorized transactions');
    await expect(panel()).not.toContainText('Categorized');
    await expect(panel().getByRole('button', { name: 'Undo' })).toHaveCount(0);
  });

  for (const [name, lastSeen] of [
    ['6 days ago', JSON.stringify(SIX_DAYS_AGO)],
    ['missing', null],
    ['invalid', 'not a date'],
  ] as const) {
    test(`shows no panel when the last visit is ${name}`, async () => {
      await reopenWithLastSeen(lastSeen);

      await expect(page.getByTestId('budget-table')).toBeVisible();
      await expect(panel()).toHaveCount(0);
      expect(await storedLastSeen()).toBe(JSON.stringify(TODAY));
    });
  }
});
