import type { Row } from '../base-adapter';
import { insertAndReadBack, ReadBackStore } from '../read-back';

/** An in-memory table whose keys come from `nextKey`. */
function memoryStore(initial: Row[], nextKey: (index: number) => unknown, pk = 'id'): ReadBackStore {
  const rows = [...initial];
  const ordered = () => [...rows].sort((a, b) => String(a[pk]).localeCompare(String(b[pk]), undefined, { numeric: true }));
  return {
    maxKey: async () => ordered().at(-1)?.[pk] ?? null,
    allKeys: async () => rows.map(row => row[pk]),
    insert: async newRows => { newRows.forEach(row => rows.push({ [pk]: row[pk] ?? nextKey(rows.length), ...row })); },
    rowsWithKeys: async keys => rows.filter(row => keys.some(key => String(key) === String(row[pk]))),
    rowsAfterKey: async key => ordered().filter(row => key === null || Number(row[pk]) > Number(key)),
  };
}

const newRows = [{ v: 1 }, { v: 2 }, { v: 3 }];

describe('insertAndReadBack', () => {
  it('sequential: returns only rows after the previous largest key', async () => {
    const store = memoryStore([{ id: 1 }, { id: 2 }], index => index + 1);
    const result = await insertAndReadBack(store, 't', newRows);
    expect(result.map(row => row.id)).toEqual([3, 4, 5]);
  });

  it('lookup: finds new rows whatever order their keys have', async () => {
    const keys = ['m', 'a', 'z'];
    const store = memoryStore([{ id: 'k' }, { id: 'b' }], index => keys[index - 2]);
    const result = await insertAndReadBack(store, 't', newRows, { strategy: 'lookup' });
    expect(result.map(row => row.id).sort()).toEqual(['a', 'm', 'z']);
  });

  it('lookup: compares binary keys by content', async () => {
    const store = memoryStore([{ id: Buffer.from('aa', 'hex') }], index => Buffer.from([index]));
    const result = await insertAndReadBack(store, 't', [{ v: 1 }], { strategy: 'lookup' });
    expect(result).toHaveLength(1);
  });

  it('reads rows back by key when the rows carry their own key', async () => {
    const store = memoryStore([{ id: 'x' }], () => 'never');
    const result = await insertAndReadBack(store, 't', [{ id: 'q', v: 1 }, { id: 'p', v: 2 }]);
    expect(result.map(row => row.id).sort()).toEqual(['p', 'q']);
  });

  it('throws when the rows read back are not the rows inserted', async () => {
    const keys = ['b', 'a', 'c'];
    const store = memoryStore([{ id: 'm' }], index => keys[index - 1]);
    await expect(insertAndReadBack(store, 'teams', newRows)).rejects.toThrow('Inserted 3 rows into "teams" but read back 0');
  });

  it('blames the generated key values, not the strategy, when rows carry their own keys', async () => {
    const store = memoryStore([], () => 'unused');
    store.rowsWithKeys = async () => [];
    await expect(insertAndReadBack(store, 't', [{ id: 1.5 }])).rejects.toThrow('looked up by the "id" values the schema generated');
  });

  it('honours a custom primary key name', async () => {
    const store = memoryStore([{ author_id: 1 }], index => index + 1, 'author_id');
    const result = await insertAndReadBack(store, 't', [{ v: 1 }, { v: 2 }], { pk: 'author_id' });
    expect(result.map(row => row.author_id)).toEqual([2, 3]);
  });
});
