import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { ConfigurationPage } from './page-models/configuration-page';
import { Navigation } from './page-models/navigation';

test.describe('Uncategorized transactions', () => {
  let page: Page;
  let navigation: Navigation;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    navigation = new Navigation(page);

    await page.goto('/');
    await new ConfigurationPage(page).createTestFile();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('counts the same transactions the uncategorized page lists', async () => {
    const accountPage = await navigation.goToAccountPage('Bank of America');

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
    // Not counted: both sides of a transfer between on-budget accounts have
    // no category by design
    await accountPage.createSingleTransaction({
      payee: 'Ally Savings',
      debit: '30.00',
    });

    const badge = page.getByRole('button', {
      name: /uncategorized transactions/,
    });
    await expect(badge).toHaveText('2 uncategorized transactions');

    await badge.click();
    await expect(page).toHaveURL(/\/categories\/uncategorized$/);
    const rows = page.getByTestId('transaction-table').getByTestId('row');
    await expect(rows).toHaveCount(2);
    await expect(rows.getByTestId('payee')).toHaveText([
      'Vanguard 401k',
      'Kroger',
    ]);
  });

  test('counts the uncategorized lines of a split, not its parent', async () => {
    const accountPage = await navigation.goToAccountPage('Bank of America');

    await accountPage.createSplitTransaction([
      { payee: 'Kroger', debit: '40.00' },
      { debit: '15.00', category: 'Food' },
      { debit: '25.00' },
    ]);

    const badge = page.getByRole('button', {
      name: /uncategorized transactions/,
    });
    await expect(badge).toHaveText('1 uncategorized transactions');

    await badge.click();
    // The parent and the categorized line are shown only as context
    const rows = page.getByTestId('transaction-table').getByTestId('row');
    await expect(
      rows.getByTestId('category').filter({ hasText: 'Categorize' }),
    ).toHaveCount(1);
  });
});
