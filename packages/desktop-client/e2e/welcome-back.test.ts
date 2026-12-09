import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { AccountPage } from './page-models/account-page';
import { ConfigurationPage } from './page-models/configuration-page';
import { Navigation } from './page-models/navigation';
import { WelcomeBackPanel } from './page-models/welcome-back-panel';

// Under Playwright the app's "today" is always 2017-01-01.
const SEVEN_DAYS_AGO = '2016-12-25';
const SIX_DAYS_AGO = '2016-12-26';
const EIGHT_DAYS_AGO = '2016-12-24';

test.describe('Welcome back', () => {
  let page: Page;
  let welcomeBack: WelcomeBackPanel;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    const configurationPage = new ConfigurationPage(page);

    await page.goto('/');
    await configurationPage.createTestFile();
    welcomeBack = new WelcomeBackPanel(page);
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('does not greet on the first open of a budget', async () => {
    await expect(welcomeBack.heading).toBeHidden();
  });

  test('does not greet after 6 days away', async () => {
    await welcomeBack.reopenBudgetLastSeenOn(SIX_DAYS_AGO);

    await expect(welcomeBack.heading).toBeHidden();
  });

  test('greets after 7 days away until dismissed', async () => {
    await welcomeBack.reopenBudgetLastSeenOn(SEVEN_DAYS_AGO);

    await expect(welcomeBack.heading).toBeVisible();

    await welcomeBack.dismissButton.click();

    await expect(welcomeBack.heading).toBeHidden();
  });

  test('greets when QA tooling writes the date without JSON quotes', async () => {
    await welcomeBack.reopenBudgetLastSeenOn(SEVEN_DAYS_AGO, {
      format: 'bare',
    });

    await expect(welcomeBack.heading).toBeVisible();
  });

  test('keeps the greeting for a wide screen when opened on a narrow one', async () => {
    await welcomeBack.setLastSeen(EIGHT_DAYS_AGO);
    await page.setViewportSize({ width: 375, height: 800 });
    await page.reload();
    await page.getByTestId('budget-table-header').waitFor();

    await expect(welcomeBack.heading).toBeHidden();
    expect(await welcomeBack.storedLastSeen()).toBe(
      JSON.stringify(EIGHT_DAYS_AGO),
    );

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.reload();

    await expect(welcomeBack.heading).toBeVisible();
  });

  test('shows how many transactions need a category, matching the top bar', async () => {
    const accountPage = await new Navigation(page).goToAccountPage(
      'Bank of America',
    );
    await accountPage.createSingleTransaction({
      payee: 'Kroger',
      debit: '12.34',
    });
    await accountPage.createSingleTransaction({
      payee: 'Fast Internet',
      debit: '50.00',
    });

    await welcomeBack.reopenBudgetLastSeenOn(SEVEN_DAYS_AGO);

    await expect(page.getByText('2 uncategorized transactions')).toBeVisible();
    await expect(welcomeBack.uncategorizedSummary).toHaveText(
      '2 transactions need a category',
    );
    await expect(welcomeBack.reviewButton).toBeVisible();
  });

  test('the top-bar count, the panel and the uncategorized list agree', async () => {
    const accountPage = await new Navigation(page).goToAccountPage(
      'Bank of America',
    );
    await accountPage.createSingleTransaction({
      payee: 'Kroger',
      debit: '12.34',
    });
    await accountPage.createSingleTransaction({
      payee: 'Fast Internet',
      debit: '50.00',
    });
    // A transfer between two on-budget accounts never takes a category, so
    // neither leg may be counted. The old top-bar count included both.
    await accountPage.createSingleTransaction({
      payee: 'Ally Savings',
      notes: 'On-budget transfer',
      debit: '25.00',
    });

    await welcomeBack.reopenBudgetLastSeenOn(EIGHT_DAYS_AGO);

    const topBarCount = page.getByRole('button', {
      name: '2 uncategorized transactions',
    });
    await expect(topBarCount).toBeVisible();
    await expect(welcomeBack.uncategorizedSummary).toHaveText(
      '2 transactions need a category',
    );

    await topBarCount.click();

    await expect(page).toHaveURL(/\/categories\/uncategorized$/);
    const uncategorizedList = new AccountPage(page);
    await expect(uncategorizedList.transactionTableRow).toHaveCount(2);
    await expect(
      uncategorizedList.transactionTableRow.filter({
        hasText: 'On-budget transfer',
      }),
    ).toHaveCount(0);
  });

  test('says all caught up when nothing needs a category', async () => {
    await welcomeBack.reopenBudgetLastSeenOn(SEVEN_DAYS_AGO);

    await expect(welcomeBack.uncategorizedSummary).toHaveText(
      'All caught up: every transaction has a category.',
    );
    await expect(welcomeBack.reviewButton).toBeHidden();
  });

  test("lists this month's overspent categories with their amounts", async () => {
    await welcomeBack.reopenBudgetLastSeenOn(SEVEN_DAYS_AGO);

    const clothing = welcomeBack.overspentList.getByRole('listitem', {
      name: 'Clothing',
    });
    await expect(clothing).toBeVisible();
    await expect(clothing).toContainText('-60.00');
    await expect(
      welcomeBack.overspentList.getByRole('listitem', { name: 'Food' }),
    ).toBeHidden();
  });

  test('Go to budget opens the budget page from anywhere', async () => {
    await new Navigation(page).goToReportsPage();
    await welcomeBack.reopenBudgetLastSeenOn(SEVEN_DAYS_AGO);

    await welcomeBack.goToBudgetButton.click();

    await expect(page).toHaveURL(/\/budget$/);
  });

  test('Review suggests a category for each uncategorized transaction', async () => {
    const accountPage = await new Navigation(page).goToAccountPage(
      'Bank of America',
    );
    await accountPage.createSingleTransaction({
      payee: 'Kroger',
      debit: '12.34',
    });
    await accountPage.createSingleTransaction({
      payee: 'Fast Internet',
      debit: '50.00',
    });
    await welcomeBack.reopenBudgetLastSeenOn(SEVEN_DAYS_AGO);

    await welcomeBack.reviewButton.click();

    await expect(welcomeBack.reviewModal).toBeVisible();
    await expect(welcomeBack.reviewModal.getByRole('listitem')).toHaveCount(2);
    await expect(welcomeBack.reviewCategoryInput('Kroger')).toHaveValue(
      'Clothing',
    );
    await expect(welcomeBack.reviewModal).toContainText(
      'Suggested from past transactions',
    );
    await expect(welcomeBack.reviewCategoryInput('Fast Internet')).toHaveValue(
      '',
    );

    await welcomeBack.reviewModal
      .getByRole('button', { name: 'Cancel' })
      .click();

    await expect(welcomeBack.reviewModal).toBeHidden();
    await expect(welcomeBack.uncategorizedSummary).toHaveText(
      '2 transactions need a category',
    );
  });

  test('Accept all categorizes every transaction and one Undo reverts the batch', async () => {
    const navigation = new Navigation(page);
    let accountPage = await navigation.goToAccountPage('Bank of America');
    await accountPage.createSingleTransaction({
      payee: 'Kroger',
      debit: '12.34',
    });
    await accountPage.createSingleTransaction({
      payee: 'Fast Internet',
      debit: '50.00',
    });
    await welcomeBack.reopenBudgetLastSeenOn(EIGHT_DAYS_AGO);

    await welcomeBack.reviewButton.click();
    await expect(welcomeBack.reviewCategoryInput('Kroger')).toHaveValue(
      'Clothing',
    );
    // Override one suggestion and fill in the row that had none.
    await welcomeBack.chooseReviewCategory('Kroger', 'Food');
    await welcomeBack.chooseReviewCategory('Fast Internet', 'General');
    await welcomeBack.acceptAllButton.click();

    await expect(welcomeBack.reviewModal).toBeHidden();
    await expect(welcomeBack.panel).toContainText('Categorized 2 transactions');
    await expect(welcomeBack.uncategorizedSummary).toHaveText(
      'All caught up: every transaction has a category.',
    );
    await expect(page.getByText(/uncategorized transactions?$/)).toBeHidden();

    accountPage = await navigation.goToAccountPage('Bank of America');
    const row = (text: string) =>
      accountPage.transactionTableRow.filter({ hasText: text });
    await expect(row('Kroger').filter({ hasText: '12.34' })).toContainText(
      'Food',
    );
    await expect(
      row('Fast Internet').filter({ hasText: '50.00' }).first(),
    ).toContainText('General');

    await welcomeBack.undoButton.click();

    await expect(welcomeBack.uncategorizedSummary).toHaveText(
      '2 transactions need a category',
    );
    await expect(page.getByText('2 uncategorized transactions')).toBeVisible();

    await welcomeBack.dismissButton.click();
    await expect(welcomeBack.heading).toBeHidden();
  });

  test('Cmd/Ctrl+Z also reverts the whole batch', async () => {
    const accountPage = await new Navigation(page).goToAccountPage(
      'Bank of America',
    );
    await accountPage.createSingleTransaction({
      payee: 'Kroger',
      debit: '12.34',
    });
    await accountPage.createSingleTransaction({
      payee: 'Kroger',
      debit: '7.00',
    });
    await welcomeBack.reopenBudgetLastSeenOn(SEVEN_DAYS_AGO);

    await welcomeBack.reviewButton.click();
    await expect(welcomeBack.reviewCategoryInput('Kroger').first()).toHaveValue(
      'Clothing',
    );
    await welcomeBack.acceptAllButton.click();
    await expect(welcomeBack.uncategorizedSummary).toHaveText(
      'All caught up: every transaction has a category.',
    );

    await page.keyboard.press('ControlOrMeta+z');

    await expect(welcomeBack.uncategorizedSummary).toHaveText(
      '2 transactions need a category',
    );
    // The batch is undone, so its Undo button no longer applies.
    await expect(welcomeBack.undoButton).toBeHidden();
  });

  test('Undo never reverts a change made after the batch', async () => {
    const navigation = new Navigation(page);
    const accountPage = await navigation.goToAccountPage('Bank of America');
    await accountPage.createSingleTransaction({
      payee: 'Kroger',
      debit: '12.34',
    });
    await welcomeBack.reopenBudgetLastSeenOn(EIGHT_DAYS_AGO);

    await welcomeBack.reviewButton.click();
    await expect(welcomeBack.reviewCategoryInput('Kroger')).toHaveValue(
      'Clothing',
    );
    await welcomeBack.acceptAllButton.click();
    await expect(welcomeBack.uncategorizedSummary).toHaveText(
      'All caught up: every transaction has a category.',
    );

    // A later, unrelated edit that leaves the uncategorized count unchanged.
    await accountPage.createSingleTransaction({
      payee: 'Corner Cafe',
      notes: 'Made after the batch',
      category: 'Food',
      debit: '8.50',
    });
    const laterEdit = accountPage.transactionTableRow.filter({
      hasText: 'Made after the batch',
    });
    await expect(laterEdit).toHaveCount(1);

    await welcomeBack.undoButton.click();

    await expect(
      page.getByText('other changes were made after them'),
    ).toBeVisible();
    await expect(welcomeBack.undoButton).toBeHidden();
    // Neither the later edit nor the batch was undone.
    await expect(laterEdit).toHaveCount(1);
    await expect(welcomeBack.uncategorizedSummary).toHaveText(
      'All caught up: every transaction has a category.',
    );
  });
});
