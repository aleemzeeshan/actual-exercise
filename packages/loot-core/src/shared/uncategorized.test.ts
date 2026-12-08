import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import * as transfer from '#server/transactions/transfer';

import { uncategorizedTransactions } from './uncategorized';

beforeEach(global.emptyDatabase());

async function transferPayee(accountId: string) {
  const payee = await db.first<db.DbPayee>(
    'SELECT * FROM payees WHERE transfer_acct = ?',
    [accountId],
  );
  if (!payee) {
    throw new Error(`No transfer payee for account ${accountId}`);
  }
  return payee.id;
}

async function addTransaction(transaction: {
  account: string;
  amount: number;
  payee: string;
  category?: string;
}) {
  const withDate = { ...transaction, date: '2026-12-01' };
  const id = await db.insertTransaction(withDate);
  await transfer.onInsert({ ...withDate, id });
}

async function setUpBudget() {
  await db.insertCategoryGroup({ id: 'group', name: 'Group' });
  await db.insertCategory({ id: 'food', name: 'Food', cat_group: 'group' });
  await db.insertAccount({ id: 'checking', name: 'Checking' });
  await db.insertAccount({ id: 'savings', name: 'Savings' });
  await db.insertAccount({ id: 'retirement', name: '401k', offbudget: 1 });
  for (const account of ['checking', 'savings', 'retirement']) {
    await db.insertPayee({ name: '', transfer_acct: account });
  }
  const store = await db.insertPayee({ name: 'Corner Cafe' });

  // Counts: an ordinary purchase with no category.
  await addTransaction({ account: 'checking', amount: -1200, payee: store });

  // Doesn't count: a transfer between two on-budget accounts (2 rows).
  await addTransaction({
    account: 'checking',
    amount: -5000,
    payee: await transferPayee('savings'),
  });

  // Counts once: money leaving the budget to an off-budget account needs
  // a category; the row in the off-budget account doesn't count.
  await addTransaction({
    account: 'checking',
    amount: -3000,
    payee: await transferPayee('retirement'),
  });

  // Doesn't count: already categorized.
  await addTransaction({
    account: 'checking',
    amount: -800,
    payee: store,
    category: 'food',
  });

  return { store };
}

async function countUncategorized() {
  const { data } = await aqlQuery(
    uncategorizedTransactions().calculate({ $count: '$id' }),
  );
  return data;
}

describe('uncategorizedTransactions', () => {
  it('counts only transactions the user still has to categorize', async () => {
    await setUpBudget();

    expect(await countUncategorized()).toBe(2);
  });

  // Safety checks: these places reuse the same rule. They guard against
  // someone giving one of them its own filter again.

  it('totals the same transactions as the uncategorized balance', async () => {
    await setUpBudget();

    // Same query as the `uncategorizedBalance` binding.
    const { data } = await aqlQuery(
      uncategorizedTransactions().calculate({ $sum: '$amount' }),
    );

    expect(data).toBe(-1200 + -3000);
  });

  it('gives the mobile banner the same number and amount', async () => {
    await setUpBudget();

    // Same query the mobile "You have N uncategorized transactions" banner
    // loads; it shows the row count and the sum of their amounts.
    const { data } = await aqlQuery(uncategorizedTransactions().select('*'));

    expect(data).toHaveLength(2);
    expect(
      data.reduce((sum: number, t: { amount: number }) => sum + t.amount, 0),
    ).toBe(-1200 + -3000);
  });

  it('counts uncategorized split lines but not the split parent', async () => {
    const { store } = await setUpBudget();

    const parent = await db.insertTransaction({
      account: 'checking',
      amount: -2000,
      payee: store,
      date: '2026-12-01',
      is_parent: true,
      category: null,
    });
    await db.insertTransaction({
      account: 'checking',
      amount: -1500,
      payee: store,
      date: '2026-12-01',
      is_child: true,
      parent_id: parent,
      category: null,
    });
    await db.insertTransaction({
      account: 'checking',
      amount: -500,
      payee: store,
      date: '2026-12-01',
      is_child: true,
      parent_id: parent,
      category: 'food',
    });

    expect(await countUncategorized()).toBe(3);
    const { data } = await aqlQuery(
      uncategorizedTransactions().calculate({ $sum: '$amount' }),
    );
    expect(data).toBe(-1200 + -3000 + -1500);

    // The desktop list page loads split parents too ('grouped'), so the rule
    // itself must leave the parent out.
    const { data: withParents } = await aqlQuery(
      uncategorizedTransactions()
        .options({ splits: 'all' })
        .calculate({ $count: '$id' }),
    );
    expect(withParents).toBe(3);
  });
});
