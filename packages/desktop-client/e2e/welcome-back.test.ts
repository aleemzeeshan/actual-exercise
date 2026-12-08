import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BudgetPage } from './page-models/budget-page';
import { ConfigurationPage } from './page-models/configuration-page';
import { Navigation } from './page-models/navigation';

// Under Playwright the app's "today" is fixed to 2017-01-01, so last-seen
// dates are set relative to it.
const SEVEN_DAYS_AGO = '2016-12-25';
const SIX_DAYS_AGO = '2016-12-26';
const TODAY = '2017-01-01';

async function lastSeenKey(page: Page) {
  const { id } = await page.evaluate(() => window.$send('load-prefs'));
  return `${id}-welcomeBack.lastSeen`;
}

async function setLastSeen(page: Page, value: string) {
  const key = await lastSeenKey(page);
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, JSON.stringify(value)),
    [key, value],
  );
}

async function readLastSeen(page: Page) {
  const key = await lastSeenKey(page);
  return page.evaluate(key => localStorage.getItem(key), key);
}

// Reloading reopens the same budget, as when the user comes back to it
async function reopenBudget(page: Page) {
  await page.reload();
  await expect(page.getByTestId('budget-table')).toBeVisible();
}

function welcomeBackPanel(page: Page) {
  return page.getByRole('region', { name: 'Welcome back' });
}

function overspentSection(page: Page) {
  return welcomeBackPanel(page).getByRole('region', {
    name: 'Overspent this month',
  });
}

test.describe('Welcome back panel', () => {
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    await page.goto('/');
    await new ConfigurationPage(page).createTestFile();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('is not shown on the first open of a budget', async () => {
    await expect(page.getByTestId('budget-table')).toBeVisible();
    await expect(welcomeBackPanel(page)).toHaveCount(0);
    await expect.poll(() => readLastSeen(page)).toBe(JSON.stringify(TODAY));
  });

  test('is shown after 7 days away and stays while navigating', async () => {
    await setLastSeen(page, SEVEN_DAYS_AGO);
    await reopenBudget(page);

    const panel = welcomeBackPanel(page);
    await expect(panel).toBeVisible();
    await expect(panel).toContainText(
      "It's been 7 days since your last visit.",
    );
    await expect.poll(() => readLastSeen(page)).toBe(JSON.stringify(TODAY));
    await page.screenshot({
      path: test.info().outputPath('02-panel-budget.png'),
    });

    await new Navigation(page).goToAccountPage('Bank of America');
    await expect(panel).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath('02-panel-account.png'),
    });
  });

  test('is not shown after 6 days away', async () => {
    await setLastSeen(page, SIX_DAYS_AGO);
    await reopenBudget(page);

    await expect(welcomeBackPanel(page)).toHaveCount(0);
    await expect.poll(() => readLastSeen(page)).toBe(JSON.stringify(TODAY));
  });

  test('is hidden by Dismiss and not shown again on reload', async () => {
    await setLastSeen(page, SEVEN_DAYS_AGO);
    await reopenBudget(page);

    const panel = welcomeBackPanel(page);
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: 'Dismiss' }).click();
    await expect(panel).toHaveCount(0);
    await page.screenshot({
      path: test.info().outputPath('02-dismissed.png'),
    });

    await reopenBudget(page);
    await expect(panel).toHaveCount(0);
  });

  test.describe('uncategorized section', () => {
    test('shows all caught up when nothing needs a category', async () => {
      await setLastSeen(page, SEVEN_DAYS_AGO);
      await reopenBudget(page);

      const panel = welcomeBackPanel(page);
      await expect(panel).toContainText('All caught up');
      await expect(panel.getByRole('button', { name: 'Review' })).toHaveCount(
        0,
      );
      await page.screenshot({
        path: test.info().outputPath('03-all-caught-up.png'),
      });
    });

    test('counts what the badge and the uncategorized page count, live', async () => {
      await setLastSeen(page, SEVEN_DAYS_AGO);
      await reopenBudget(page);
      const panel = welcomeBackPanel(page);
      await expect(panel).toBeVisible();

      const accountPage = await new Navigation(page).goToAccountPage(
        'Bank of America',
      );
      // Counted: no category
      await accountPage.createSingleTransaction({
        payee: 'Kroger',
        debit: '10.00',
      });
      // Counted: a transfer to an off-budget account still needs a category
      await accountPage.createSingleTransaction({
        payee: 'Vanguard 401k',
        debit: '20.00',
      });
      // Not counted: a transfer between on-budget accounts has no category
      // by design
      await accountPage.createSingleTransaction({
        payee: 'Ally Savings',
        debit: '30.00',
      });

      await expect(panel).toContainText('2 transactions need a category');
      await expect(panel.getByRole('button', { name: 'Review' })).toBeVisible();
      const badge = page.getByRole('button', {
        name: /uncategorized transactions/,
      });
      await expect(badge).toHaveText('2 uncategorized transactions');
      await page.screenshot({
        path: test.info().outputPath('03-count.png'),
      });

      await badge.click();
      await expect(page).toHaveURL(/\/categories\/uncategorized$/);
      const rows = page.getByTestId('transaction-table').getByTestId('row');
      await expect(rows).toHaveCount(2);

      // Categorizing one elsewhere in the app lowers the count, no reload
      const categoryCell = rows.first().getByTestId('category');
      await categoryCell.click();
      await categoryCell.getByRole('textbox').pressSequentially('Food');
      await page.keyboard.press('Tab');

      await expect(panel).toContainText('1 transaction needs a category');
      await expect(badge).toHaveText('1 uncategorized transactions');
      await page.screenshot({
        path: test.info().outputPath('03-count-after-categorizing.png'),
      });
    });
  });

  test.describe('review', () => {
    test('Accept all categorizes the picked rows and creates no rule', async () => {
      await setLastSeen(page, SEVEN_DAYS_AGO);
      await reopenBudget(page);
      const panel = welcomeBackPanel(page);
      await expect(panel).toBeVisible();

      const accountPage = await new Navigation(page).goToAccountPage(
        'Bank of America',
      );
      await accountPage.createSingleTransaction({
        payee: 'Kroger',
        debit: '10.00',
      });
      // Only the uncategorized line of a split needs a category
      await accountPage.createSplitTransaction([
        { payee: 'Home Depot', debit: '40.00' },
        { debit: '15.00', category: 'Food' },
        { debit: '25.00' },
      ]);
      await expect(panel).toContainText('2 transactions need a category');
      const rulesBefore = await page.evaluate(() => window.$send('rules-get'));

      await panel.getByRole('button', { name: 'Review' }).click();
      const dialog = page.getByRole('dialog', {
        name: 'Review uncategorized transactions',
      });
      await expect(dialog).toBeVisible();
      const rows = dialog.getByRole('row').filter({
        has: page.getByRole('textbox', { name: 'Category' }),
      });
      await expect(rows).toHaveCount(2);

      const groceries = rows.filter({ hasText: 'Kroger' });
      await expect(groceries).toContainText('Bank of America');
      await expect(groceries).toContainText('-10.00');
      await expect(groceries).not.toContainText('Part of a split');
      const splitLine = rows.filter({ hasText: 'Home Depot' });
      await expect(splitLine).toContainText('-25.00');
      await expect(splitLine).toContainText('Part of a split');
      // Both payees have a history in the demo budget, so wait for the
      // suggestions before changing them
      await expect(rows.getByText('from payee history')).toHaveCount(2);

      // Categorize one row by hand, and clear the split line's suggestion
      const picker = groceries.getByRole('textbox', { name: 'Category' });
      await picker.click();
      await picker.clear();
      await picker.pressSequentially('Food');
      await page.keyboard.press('Enter');
      await expect(picker).toHaveValue('Food');
      const splitPicker = splitLine.getByRole('textbox', { name: 'Category' });
      await splitPicker.click();
      await splitPicker.clear();
      await page.keyboard.press('Tab');
      await expect(splitPicker).toHaveValue('');
      await page.screenshot({
        path: test.info().outputPath('05-review.png'),
      });

      await dialog.getByRole('button', { name: 'Accept all' }).click();
      await expect(dialog).toHaveCount(0);

      await expect(panel).toContainText('1 transaction needs a category');
      await expect(panel).toContainText('Categorized 1 transaction');
      const badge = page.getByRole('button', {
        name: /uncategorized transactions/,
      });
      await expect(badge).toHaveText('1 uncategorized transactions');
      await page.screenshot({
        path: test.info().outputPath('05-categorized.png'),
      });

      // The split line is the only one left on the uncategorized page
      await badge.click();
      await expect(page).toHaveURL(/\/categories\/uncategorized$/);
      const pageRows = page.getByTestId('transaction-table').getByTestId('row');
      await expect(
        pageRows.getByTestId('category').filter({ hasText: 'Categorize' }),
      ).toHaveCount(1);
      await expect(pageRows.filter({ hasText: 'Kroger' })).toHaveCount(0);

      // No rule was created or changed
      expect(await page.evaluate(() => window.$send('rules-get'))).toEqual(
        rulesBefore,
      );
    });

    test('fills in suggestions with their source, and Accept all applies them', async () => {
      await setLastSeen(page, SEVEN_DAYS_AGO);
      await reopenBudget(page);
      const panel = welcomeBackPanel(page);
      await expect(panel).toBeVisible();

      const accountPage = await new Navigation(page).goToAccountPage(
        'Bank of America',
      );
      // Kroger has categorized transactions in the demo budget. The other
      // two payees are new: a rule will categorize one, and the other has
      // nothing to go on. Odd amounts tell these apart from the demo's.
      await accountPage.createSingleTransaction({
        payee: 'Kroger',
        debit: '10.37',
      });
      await accountPage.createSingleTransaction({
        payee: 'City Power',
        debit: '80.21',
      });
      await accountPage.createSingleTransaction({
        payee: 'Corner Shop',
        debit: '3.19',
      });
      await expect(panel).toContainText('3 transactions need a category');

      // Added after the transactions, so the rule hasn't categorized them
      const ruleResult = await page.evaluate(async () => {
        const payees = await window.$send('payees-get');
        const { list } = await window.$send('get-categories');
        const payee = payees.find(payee => payee.name === 'City Power');
        const power = list.find(category => category.name === 'Power');
        if (!payee || !power) {
          return { error: 'Missing the City Power payee or Power category' };
        }
        return window.$send('rule-add', {
          stage: null,
          conditionsOp: 'and',
          conditions: [{ op: 'is', field: 'payee', value: payee.id }],
          actions: [{ op: 'set', field: 'category', value: power.id }],
        });
      });
      expect(ruleResult).not.toHaveProperty('error');
      const rulesBefore = await page.evaluate(() => window.$send('rules-get'));

      await panel.getByRole('button', { name: 'Review' }).click();
      const dialog = page.getByRole('dialog', {
        name: 'Review uncategorized transactions',
      });
      const rows = dialog.getByRole('row').filter({
        has: page.getByRole('textbox', { name: 'Category' }),
      });
      await expect(rows).toHaveCount(3);
      const bill = rows.filter({ hasText: 'City Power' });
      const groceries = rows.filter({ hasText: 'Kroger' });
      const shop = rows.filter({ hasText: 'Corner Shop' });

      await expect(bill.getByRole('textbox', { name: 'Category' })).toHaveValue(
        'Power',
      );
      await expect(bill).toContainText('from rule');
      await expect(groceries).toContainText('from payee history');
      const groceriesPicker = groceries.getByRole('textbox', {
        name: 'Category',
      });
      await expect(groceriesPicker).not.toHaveValue('');
      const groceriesCategory = await groceriesPicker.inputValue();
      await expect(shop.getByRole('textbox', { name: 'Category' })).toHaveValue(
        '',
      );
      await expect(shop).not.toContainText('from ');
      await page.screenshot({
        path: test.info().outputPath('06-suggestions.png'),
      });

      await dialog.getByRole('button', { name: 'Accept all' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(panel).toContainText('1 transaction needs a category');
      await expect(panel).toContainText('Categorized 2 transactions');
      await page.screenshot({
        path: test.info().outputPath('06-categorized.png'),
      });

      const categories = await page.evaluate(async () => {
        const { data }: { data: Array<Record<string, string | null>> } =
          await window.$query(
            window
              .$q('transactions')
              .filter({
                $or: [{ amount: -1037 }, { amount: -8021 }, { amount: -319 }],
              })
              .select(['payee.name', 'category.name']),
          );
        return Object.fromEntries(
          data.map(row => [row['payee.name'], row['category.name']]),
        );
      });
      expect(categories).toEqual({
        Kroger: groceriesCategory,
        'City Power': 'Power',
        'Corner Shop': null,
      });
      // Accepting a suggestion learns nothing
      expect(await page.evaluate(() => window.$send('rules-get'))).toEqual(
        rulesBefore,
      );
    });
  });

  test.describe('undo', () => {
    // Odd amounts tell these apart from the demo budget's transactions.
    // Kroger has a payee history in the demo; the other two payees are new.
    const DEBITS = {
      Kroger: '10.37',
      'City Power': '80.21',
      'Corner Shop': '3.19',
    };

    async function addUncategorized() {
      const accountPage = await new Navigation(page).goToAccountPage(
        'Bank of America',
      );
      for (const [payee, debit] of Object.entries(DEBITS)) {
        await accountPage.createSingleTransaction({ payee, debit });
      }
      return accountPage;
    }

    // Picks every category by hand, so the result doesn't depend on the
    // suggestions
    async function acceptAll(picks: Record<string, string>) {
      await welcomeBackPanel(page)
        .getByRole('button', { name: 'Review' })
        .click();
      const dialog = page.getByRole('dialog', {
        name: 'Review uncategorized transactions',
      });
      const rows = dialog.getByRole('row').filter({
        has: page.getByRole('textbox', { name: 'Category' }),
      });
      await expect(rows).toHaveCount(Object.keys(picks).length);
      // Wait for Kroger's suggestion, so it doesn't replace the pick
      await expect(rows.getByText('from payee history')).toHaveCount(1);

      for (const [payee, category] of Object.entries(picks)) {
        const picker = rows
          .filter({ hasText: payee })
          .getByRole('textbox', { name: 'Category' });
        await picker.click();
        await picker.clear();
        await picker.pressSequentially(category);
        await page.keyboard.press('Enter');
        await expect(picker).toHaveValue(category);
      }
      await dialog.getByRole('button', { name: 'Accept all' }).click();
      await expect(dialog).toHaveCount(0);
    }

    async function categoriesByPayee() {
      return page.evaluate(async () => {
        const { data }: { data: Array<Record<string, string | null>> } =
          await window.$query(
            window
              .$q('transactions')
              .filter({
                $or: [{ amount: -1037 }, { amount: -8021 }, { amount: -319 }],
              })
              .select(['payee.name', 'category.name']),
          );
        return Object.fromEntries(
          data.map(row => [row['payee.name'], row['category.name']]),
        );
      });
    }

    test.beforeEach(async () => {
      await setLastSeen(page, SEVEN_DAYS_AGO);
      await reopenBudget(page);
      await expect(welcomeBackPanel(page)).toBeVisible();
    });

    test('Undo reverts Accept all, but not a row re-categorized by hand since', async () => {
      const panel = welcomeBackPanel(page);
      const accountPage = await addUncategorized();
      await expect(panel).toContainText('3 transactions need a category');

      await acceptAll({
        Kroger: 'Food',
        'City Power': 'Power',
        'Corner Shop': 'Food',
      });
      await expect(panel).toContainText('All caught up');
      await expect(panel).toContainText('Categorized 3 transactions');
      const undo = panel.getByRole('button', { name: 'Undo' });
      await expect(undo).toBeVisible();
      const categoryCell = (payee: string) =>
        accountPage.transactionTableRow
          .filter({ hasText: payee })
          .getByTestId('category');
      // The account refreshes when the review dialog closes
      await expect(categoryCell('City Power')).toHaveText('Power');
      await page.screenshot({
        path: test.info().outputPath('07-categorized-undo.png'),
      });

      // Re-categorize one of them by hand in the account
      const shopCategory = categoryCell('Corner Shop');
      await shopCategory.click();
      const shopInput = shopCategory.getByRole('textbox');
      await shopInput.selectText();
      await shopInput.pressSequentially('General');
      await page.keyboard.press('Tab');
      await expect(shopCategory).toHaveText('General');
      await expect
        .poll(categoriesByPayee)
        .toMatchObject({ 'Corner Shop': 'General' });
      const rulesBeforeUndo = await page.evaluate(() =>
        window.$send('rules-get'),
      );

      await undo.click();

      await expect(panel).toContainText('2 transactions need a category');
      await expect(panel).not.toContainText('Categorized');
      await expect(undo).toHaveCount(0);
      expect(await categoriesByPayee()).toEqual({
        Kroger: null,
        'City Power': null,
        'Corner Shop': 'General',
      });
      // Undo learns nothing
      expect(await page.evaluate(() => window.$send('rules-get'))).toEqual(
        rulesBeforeUndo,
      );
      // The open account shows the reverted rows without a reload
      await expect(categoryCell('City Power')).toHaveText('Categorize');
      await expect(
        accountPage.transactionTableRow
          .filter({ hasText: DEBITS.Kroger })
          .getByTestId('category'),
      ).toHaveText('Categorize');
      await expect(shopCategory).toHaveText('General');
      await page.screenshot({
        path: test.info().outputPath('07-account-after-undo.png'),
      });

      // The reverted transactions are back on the uncategorized page
      const badge = page.getByRole('button', {
        name: /uncategorized transactions/,
      });
      await expect(badge).toHaveText('2 uncategorized transactions');
      await badge.click();
      await expect(page).toHaveURL(/\/categories\/uncategorized$/);
      const pageRows = page.getByTestId('transaction-table').getByTestId('row');
      await expect(pageRows).toHaveCount(2);
      await expect(pageRows.filter({ hasText: 'Kroger' })).toHaveCount(1);
      await expect(pageRows.filter({ hasText: 'City Power' })).toHaveCount(1);
      await page.screenshot({
        path: test.info().outputPath('07-after-undo.png'),
      });
    });

    test('Cmd/Ctrl+Z right after Accept all reverts the whole batch', async () => {
      const panel = welcomeBackPanel(page);
      await addUncategorized();
      await expect(panel).toContainText('3 transactions need a category');

      await acceptAll({
        Kroger: 'Food',
        'City Power': 'Power',
        'Corner Shop': 'Food',
      });
      await expect(panel).toContainText('All caught up');
      expect(await categoriesByPayee()).toEqual({
        Kroger: 'Food',
        'City Power': 'Power',
        'Corner Shop': 'Food',
      });

      // One press undoes the whole batch, because it is one undo step
      await page.keyboard.press('ControlOrMeta+z');

      await expect(panel).toContainText('3 transactions need a category');
      await expect
        .poll(categoriesByPayee)
        .toEqual({ Kroger: null, 'City Power': null, 'Corner Shop': null });

      // The panel's Undo then has nothing left to revert, and goes away
      await panel.getByRole('button', { name: 'Undo' }).click();
      await expect(panel).not.toContainText('Categorized');
      await expect(panel).toContainText('3 transactions need a category');
      expect(await categoriesByPayee()).toEqual({
        Kroger: null,
        'City Power': null,
        'Corner Shop': null,
      });
    });
  });

  test.describe('overspent section', () => {
    test('lists the budget page overspending and opens this month', async () => {
      await setLastSeen(page, SEVEN_DAYS_AGO);
      await reopenBudget(page);

      // Look at a later month, so opening "this month" is a real change
      const budgetPage = new BudgetPage(page);
      await budgetPage.goToNextMonth();
      expect(await budgetPage.getSelectedMonth()).toBe('2017-02');

      // Overspend Gift this month
      const accountPage = await new Navigation(page).goToAccountPage(
        'Bank of America',
      );
      await accountPage.createSingleTransaction({
        payee: 'Kroger',
        category: 'Gift',
        debit: '1000.00',
      });

      const section = overspentSection(page);
      const rows = section.getByRole('button');
      const giftRow = rows.filter({ hasText: 'Gift' });
      await expect(giftRow).toBeVisible();
      const panelRows = await Promise.all(
        (await rows.all()).map(async row => ({
          name: await row.getByTestId('category-name').textContent(),
          amount: await row.getByTestId('amount').textContent(),
        })),
      );
      await page.screenshot({
        path: test.info().outputPath('04-overspent.png'),
      });

      await giftRow.click();
      await expect(page).toHaveURL(/\/budget$/);
      await budgetPage.waitFor();
      expect(await budgetPage.getSelectedMonth()).toBe('2017-01');

      // Every row matches the category balance on the budget page
      for (const { name, amount } of panelRows) {
        const budgetRow = budgetPage.budgetTable.getByTestId('row').filter({
          has: page.getByTestId('category-name').getByText(name ?? '', {
            exact: true,
          }),
        });
        await expect(budgetRow.getByTestId('balance')).toHaveText(amount ?? '');
      }
      await page.screenshot({
        path: test.info().outputPath('04-budget-this-month.png'),
      });
    });

    test('never claims nothing is overspent while it is loading', async () => {
      // Record whether the "All caught up" line ever renders, from the very
      // first paint after the reload
      await page.addInitScript(() => {
        new MutationObserver(() => {
          if (
            document.body?.innerText.includes('nothing is overspent this month')
          ) {
            document.documentElement.dataset.sawAllCaughtUp = 'true';
          }
        }).observe(document, {
          subtree: true,
          childList: true,
          characterData: true,
        });
      });
      await setLastSeen(page, SEVEN_DAYS_AGO);
      await reopenBudget(page);

      // The demo budget has Clothing overspent this month
      await expect(
        overspentSection(page).getByRole('button', { name: /Clothing/ }),
      ).toBeVisible();
      await expect(page.locator('html')).not.toHaveAttribute(
        'data-saw-all-caught-up',
      );
    });

    test('keeps the page usable with many overspent categories', async () => {
      await setLastSeen(page, SEVEN_DAYS_AGO);
      await reopenBudget(page);

      // Overspend every expense category this month
      await page.evaluate(async () => {
        const accounts = await window.$send('accounts-get');
        const account = accounts.find(a => !a.offbudget && !a.closed);
        const { list } = await window.$send('get-categories');
        await window.$send('transactions-batch-update', {
          added: list
            .filter(category => !category.is_income)
            .map(category => ({
              id: `overspend-${category.id}`,
              account: account?.id ?? '',
              date: '2017-01-05',
              amount: -500000,
              category: category.id,
            })),
        });
      });

      const panel = welcomeBackPanel(page);
      const rows = overspentSection(page).getByRole('button');
      await expect.poll(() => rows.count()).toBeGreaterThan(8);

      // The panel takes at most half the screen, so the page stays usable
      const viewport = page.viewportSize();
      const panelBox = await panel.boundingBox();
      expect(panelBox?.height).toBeLessThanOrEqual((viewport?.height ?? 0) / 2);
      await expect(page.getByTestId('budget-table')).toBeInViewport({
        ratio: 0.5,
      });

      // Every overspent category can still be reached by scrolling
      await rows.last().scrollIntoViewIfNeeded();
      await expect(rows.last()).toBeInViewport();
      await page.screenshot({
        path: test.info().outputPath('04-many-overspent.png'),
      });
    });
  });
});

test.describe('Welcome back panel on a new budget', () => {
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    await page.goto('/');
    await new ConfigurationPage(page).startFresh();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('shows all caught up when nothing is overspent', async () => {
    await setLastSeen(page, SEVEN_DAYS_AGO);
    await reopenBudget(page);

    const section = overspentSection(page);
    await expect(section).toContainText('All caught up');
    await expect(section.getByRole('button')).toHaveCount(0);
    await page.screenshot({
      path: test.info().outputPath('04-all-caught-up.png'),
    });
  });
});
