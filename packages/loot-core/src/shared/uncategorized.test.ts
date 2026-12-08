import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { batchUpdateTransactions } from '#server/transactions';

import { q } from './query';
import { uncategorizedTransactionsFilter } from './uncategorized';

beforeEach(async () => {
  await global.emptyDatabase()();
  await loadMappings();
});

async function insertAccount(id: string, { offbudget = 0 } = {}) {
  await db.insertAccount({ id, name: id, offbudget });
  return db.insertPayee({ name: '', transfer_acct: id });
}

describe('uncategorizedTransactionsFilter', () => {
  test('matches transactions that need a category, leaving out transfers between on-budget accounts', async () => {
    await insertAccount('checking');
    const savingsPayeeId = await insertAccount('savings');
    const investmentPayeeId = await insertAccount('investment', {
      offbudget: 1,
    });
    const groceryStoreId = await db.insertPayee({ name: 'Grocery store' });

    await batchUpdateTransactions({
      added: [
        {
          id: 'to-savings',
          account: 'checking',
          payee: savingsPayeeId,
          amount: -1000,
          date: '2026-12-01',
        },
        {
          id: 'to-investment',
          account: 'checking',
          payee: investmentPayeeId,
          amount: -2000,
          date: '2026-12-02',
        },
        {
          id: 'groceries',
          account: 'checking',
          payee: groceryStoreId,
          amount: -3000,
          date: '2026-12-03',
        },
      ],
    });

    const { data } = await aqlQuery(
      q('transactions')
        .filter(uncategorizedTransactionsFilter())
        .select(['id']),
    );

    expect(data.map((row: { id: string }) => row.id).sort()).toEqual([
      'groceries',
      'to-investment',
    ]);
  });
});
