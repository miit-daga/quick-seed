import type { IDatabaseAdapter } from '../adapters/base-adapter';

/** A progress event emitted while seeding. */
export interface ProgressEvent {
  phase: 'starting' | 'table_start' | 'generating' | 'inserting' | 'table_complete' | 'complete';
  table?: string;
  /** 0-based position of `table` in the seeding order. */
  tableIndex?: number;
  /** On 'table_complete': how many tables are done so far. */
  tablesCompleted?: number;
  totalTables?: number;
  recordsGenerated?: number;
  recordsInserted?: number;
  totalRecords?: number;
  startTime?: number;
}

export type ProgressCallback = (event: ProgressEvent) => void;

/**
 * Configuration for the Seeder.
 * @typeParam C - The connection type the adapter's `connect` accepts.
 */
export interface SeederConfig<C = unknown> {
  adapter: IDatabaseAdapter<C>;
  /** Called at each step, e.g. to drive a progress bar. */
  progressCallback?: ProgressCallback;
  /** Receives one human-readable line per step. Default: console.log. Pass `() => {}` to silence it. */
  logger?: (message: string) => void;
}
