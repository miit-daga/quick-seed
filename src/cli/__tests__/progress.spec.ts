import { Bar, BarFactory, createProgressReporter } from '../progress';

function fakeBars() {
  const values: number[][] = [];
  const factory: BarFactory = {
    create: (_total, start) => {
      const history = [start];
      values.push(history);
      let current = start;
      const bar: Bar = {
        update: value => { current = value; history.push(current); },
        increment: step => { current += step; history.push(current); },
      };
      return bar;
    },
    stop: () => undefined,
  };
  return { factory, values };
}

describe('createProgressReporter', () => {
  it('counts records cumulatively across tables and never moves backwards', () => {
    const { factory, values } = fakeBars();
    const reporter = createProgressReporter(factory);
    reporter.onEvent({ phase: 'starting', totalTables: 2, totalRecords: 15 });
    reporter.onEvent({ phase: 'table_start', table: 'users' });
    reporter.onEvent({ phase: 'inserting', table: 'users', recordsInserted: 5 });
    reporter.onEvent({ phase: 'table_complete', table: 'users', tableIndex: 0, tablesCompleted: 1 });
    reporter.onEvent({ phase: 'table_start', table: 'posts' });
    reporter.onEvent({ phase: 'inserting', table: 'posts', recordsInserted: 10 });
    reporter.onEvent({ phase: 'table_complete', table: 'posts', tableIndex: 1, tablesCompleted: 2 });
    reporter.onEvent({ phase: 'complete' });

    const [tables, records] = values;
    expect(tables).toEqual([0, 1, 2]);
    expect(records).toEqual([0, 0, 5, 5, 15, 15]);
  });
});
