import * as db from './db';
import { loadMappings } from './db/mappings';
import { runMutator } from './mutators';
import { clearUndo, getLatestUndoId, redo, undo, withUndo } from './undo';

beforeEach(async () => {
  await global.emptyDatabase()();
  await loadMappings();
  clearUndo();
});

function insertGroup(id: string) {
  return runMutator(() =>
    withUndo(() => db.insertCategoryGroup({ id, name: id, is_income: 0 })),
  );
}

async function groupIds() {
  const groups = await db.all<{ id: string }>(
    'SELECT id FROM category_groups WHERE tombstone = 0 ORDER BY id',
  );
  return groups.map(group => group.id);
}

describe('getLatestUndoId', () => {
  test('is null when there is nothing to undo', () => {
    expect(getLatestUndoId()).toBeNull();
  });

  test('identifies a change until a later change is made', async () => {
    await insertGroup('first');
    const firstId = getLatestUndoId();
    expect(firstId).not.toBeNull();

    await insertGroup('second');

    expect(getLatestUndoId()).not.toBe(firstId);
  });

  test('identifies a change again once later changes are undone', async () => {
    await insertGroup('first');
    const firstId = getLatestUndoId();
    await insertGroup('second');

    await runMutator(() => undo());

    expect(await groupIds()).toEqual(['first']);
    expect(getLatestUndoId()).toBe(firstId);
  });

  test('moves to the previous change after undo, and back after redo', async () => {
    await insertGroup('first');
    const firstId = getLatestUndoId();
    await insertGroup('second');
    const secondId = getLatestUndoId();

    await runMutator(() => undo());
    expect(getLatestUndoId()).toBe(firstId);

    await runMutator(() => redo());
    expect(await groupIds()).toEqual(['first', 'second']);
    expect(getLatestUndoId()).toBe(secondId);
  });
});
