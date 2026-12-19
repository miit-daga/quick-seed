import cliProgress from 'cli-progress';
import type { ProgressEvent } from '../types/config';

/** The parts of a cli-progress bar the reporter uses. */
export interface Bar {
  update(value: number, payload?: { message: string }): void;
  increment(step: number, payload?: { message: string }): void;
}

export interface BarFactory {
  create(total: number, start: number, payload: { message: string }): Bar;
  stop(): void;
}

export interface ProgressReporter {
  onEvent(event: ProgressEvent): void;
  stop(): void;
}

/**
 * Two bars: tables completed, and records inserted across all tables
 * (cumulative, so it only ever moves forward).
 */
export function createProgressReporter(
  bars: BarFactory = new cliProgress.MultiBar({
    clearOnComplete: false,
    hideCursor: true,
    format: '{bar} {percentage}% | {value}/{total} | {message}',
  })
): ProgressReporter {
  let tablesBar: Bar | undefined;
  let recordsBar: Bar | undefined;

  const handlers: Partial<Record<ProgressEvent['phase'], (event: ProgressEvent) => void>> = {
    starting: event => {
      tablesBar = bars.create(event.totalTables ?? 0, 0, { message: 'tables' });
      recordsBar = bars.create(event.totalRecords ?? 0, 0, { message: 'records' });
    },
    table_start: event => recordsBar?.increment(0, { message: `records (seeding ${event.table})` }),
    inserting: event => recordsBar?.increment(event.recordsInserted ?? 0),
    table_complete: event => tablesBar?.update(event.tablesCompleted ?? 0, { message: `tables (done: ${event.table})` }),
    complete: () => recordsBar?.increment(0, { message: 'records' }),
  };

  return {
    onEvent: event => handlers[event.phase]?.(event),
    stop: () => bars.stop(),
  };
}
