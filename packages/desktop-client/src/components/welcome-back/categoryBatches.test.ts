import { describe, expect, it } from 'vitest';

import { buildAcceptAllBatch, buildUndoBatch } from './categoryBatches';

describe('buildAcceptAllBatch', () => {
  it('updates only the category of rows that have one', () => {
    const rows = [
      { id: 't1', category: 'food', payee: 'Bakery', amount: -100 },
      { id: 't2', category: null, payee: 'Gym', amount: -200 },
      { id: 't3', category: 'general', payee: 'Shop', amount: -300 },
    ];

    expect(buildAcceptAllBatch(rows)).toEqual({
      updated: [
        { id: 't1', category: 'food' },
        { id: 't3', category: 'general' },
      ],
    });
  });
});

describe('buildUndoBatch', () => {
  it('sets exactly the applied transactions back to no category', () => {
    const applied = {
      updated: [
        { id: 't1', category: 'food' },
        { id: 't3', category: 'general' },
      ],
    };

    expect(buildUndoBatch(applied)).toEqual({
      updated: [
        { id: 't1', category: null },
        { id: 't3', category: null },
      ],
    });
  });
});
