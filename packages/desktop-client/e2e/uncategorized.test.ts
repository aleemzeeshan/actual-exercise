import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { AccountPage } from './page-models/account-page';
import { ConfigurationPage } from './page-models/configuration-page';

test.describe('Uncategorized transactions', () => {
  let page: Page;
  let configurationPage: ConfigurationPage;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    configurationPage = new ConfigurationPage(page);

    await page.goto('/');
    await configurationPage.createTestFile();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('the top-bar count matches the uncategorized list it opens', async () => {
    await page.evaluate(async () => {
      const $send = (
        window as unknown as {
          $send: <T>(type: string, args?: unknown) => Promise<T>;
        }
      ).$send;
      const accounts =
        await $send<{ id: string; name: string }[]>('accounts-get');
      const payees =
        await $send<{ id: string; transfer_acct: string | null }[]>(
          'payees-get',
        );
      const bankOfAmerica = accounts.find(a => a.name === 'Bank of America');
      const allySavings = accounts.find(a => a.name === 'Ally Savings');
      const allySavingsPayee = payees.find(
        p => p.transfer_acct === allySavings?.id,
      );
      if (!bankOfAmerica || !allySavings || !allySavingsPayee) {
        throw new Error('Missing test accounts');
      }

      // A transfer between two on-budget accounts never needs a category
      await $send('transaction-add', {
        id: crypto.randomUUID(),
        account: bankOfAmerica.id,
        date: '2000-01-01',
        amount: -1234,
        payee: allySavingsPayee.id,
      });
      await $send('transactions-batch-update', {
        added: [
          {
            id: crypto.randomUUID(),
            account: bankOfAmerica.id,
            date: '2000-01-02',
            amount: -500,
          },
          {
            id: crypto.randomUUID(),
            account: bankOfAmerica.id,
            date: '2000-01-03',
            amount: -700,
          },
        ],
      });
    });

    const countButton = page.getByRole('button', {
      name: /uncategorized transactions/,
    });
    await expect(countButton).toHaveText('2 uncategorized transactions');

    await countButton.click();

    const accountPage = new AccountPage(page);
    await expect(accountPage.accountName).toHaveText('Uncategorized');
    await expect(accountPage.transactionTableRow).toHaveCount(2);
  });
});
