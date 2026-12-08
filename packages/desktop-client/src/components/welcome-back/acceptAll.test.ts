import { describe, expect, it } from 'vitest';

import { buildAcceptAll, buildUndoAcceptAll } from './acceptAll';

describe('buildAcceptAll', () => {
  it('updates only the rows that have a category, without learning', () => {
    const { update } = buildAcceptAll([
      { id: 'groceries', category: 'food' },
      { id: 'unknown', category: null },
      { id: 'split-line', category: 'gift' },
    ]);

    expect(update).toEqual({
      updated: [
        { id: 'groceries', category: 'food' },
        { id: 'split-line', category: 'gift' },
      ],
      learnCategories: false,
    });
  });

  it('remembers each applied row with the category it had before', () => {
    const { applied } = buildAcceptAll([
      { id: 'groceries', category: 'food' },
      { id: 'unknown', category: null },
    ]);

    expect(applied).toEqual([
      { id: 'groceries', category: 'food', previousCategory: null },
    ]);
  });

  it('updates nothing when no row has a category', () => {
    const { update, applied } = buildAcceptAll([
      { id: 'unknown', category: null },
    ]);

    expect(update.updated).toEqual([]);
    expect(applied).toEqual([]);
  });
});

describe('buildUndoAcceptAll', () => {
  const applied = [
    { id: 'groceries', category: 'food', previousCategory: null },
    { id: 'hardware', category: 'home', previousCategory: null },
    { id: 'split-line', category: 'gift', previousCategory: null },
  ];

  it('restores the previous category of rows that still have the one we set, without learning', () => {
    const update = buildUndoAcceptAll(applied, [
      { id: 'groceries', category: 'food' },
      { id: 'hardware', category: 'home' },
      { id: 'split-line', category: 'gift' },
    ]);

    expect(update).toEqual({
      updated: [
        { id: 'groceries', category: null },
        { id: 'hardware', category: null },
        { id: 'split-line', category: null },
      ],
      learnCategories: false,
    });
  });

  it('leaves alone rows whose category changed since, even to none', () => {
    const update = buildUndoAcceptAll(applied, [
      { id: 'groceries', category: 'dining' },
      { id: 'hardware', category: 'home' },
      { id: 'split-line', category: null },
    ]);

    expect(update.updated).toEqual([{ id: 'hardware', category: null }]);
  });

  it('leaves out rows that no longer exist', () => {
    const update = buildUndoAcceptAll(applied, [
      { id: 'hardware', category: 'home' },
    ]);

    expect(update.updated).toEqual([{ id: 'hardware', category: null }]);
  });

  it('restores whatever category a row had before', () => {
    const update = buildUndoAcceptAll(
      [{ id: 'groceries', category: 'food', previousCategory: 'general' }],
      [{ id: 'groceries', category: 'food' }],
    );

    expect(update.updated).toEqual([{ id: 'groceries', category: 'general' }]);
  });

  it('updates nothing when every row changed since', () => {
    const update = buildUndoAcceptAll(applied, [
      { id: 'groceries', category: 'dining' },
    ]);

    expect(update.updated).toEqual([]);
  });
});
