import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as connection from '#platform/server/connection';
import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { runHandler } from '#server/mutators';
import { q } from '#shared/query';

import { app } from './app';
import { loadRules, resetState } from './transaction-rules';

describe('transactions-revert-categories', () => {
  beforeEach(async () => {
    await global.emptyDatabase()();
    resetState();
    await loadMappings();
    await loadRules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function setUp() {
    const account = await db.insertAccount({
      id: 'checking',
      name: 'Checking',
    });
    const group = await db.insertCategoryGroup({ name: 'Expenses' });
    const [food, general] = await Promise.all(
      ['Food', 'General'].map(name =>
        db.insertCategory({ name, cat_group: group }),
      ),
    );
    const payee = await db.insertPayee({ name: 'Kroger' });
    for (const [id, category] of [
      ['groceries', food],
      ['market', food],
      ['shop', food],
    ]) {
      await db.insertTransaction({
        id,
        account,
        payee,
        category,
        amount: -1000,
        date: '2017-01-01',
      });
    }
    return { food, general };
  }

  async function categories() {
    const { data } = await aqlQuery(
      q('transactions').select(['id', 'category']).orderBy('id'),
    );
    return data;
  }

  it('sets each category, then tells open views the transactions changed', async () => {
    const { food, general } = await setUp();
    const send = vi.spyOn(connection, 'send');

    await runHandler(app.handlers['transactions-revert-categories'], {
      updated: [
        { id: 'groceries', category: null },
        { id: 'market', category: general },
      ],
    });

    expect(await categories()).toEqual([
      { id: 'groceries', category: null },
      { id: 'market', category: general },
      { id: 'shop', category: food },
    ]);
    expect(send).toHaveBeenCalledWith('transactions-changed');
    // Not a sync event, which would reset the sync status the titlebar shows
    expect(send).not.toHaveBeenCalledWith(
      'sync-event',
      expect.objectContaining({ type: 'success' }),
    );
  });

  it('creates or changes no rules', async () => {
    const { general } = await setUp();
    const rulesBefore = await db.all('SELECT * FROM rules');

    // Three of a payee's transactions in one category is what learning
    // would turn into a rule
    await runHandler(app.handlers['transactions-revert-categories'], {
      updated: [
        { id: 'groceries', category: general },
        { id: 'market', category: general },
        { id: 'shop', category: general },
      ],
    });

    expect(await db.all('SELECT * FROM rules')).toEqual(rulesBefore);
  });
});
