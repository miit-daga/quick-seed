import type { Row } from '../adapters/base-adapter';
import type { DbState } from '../types/schema';

/**
 * Holds the rows inserted into each table during one seeding run, so later
 * tables can pick foreign keys from them.
 */
export class RelationshipResolver {
  private readonly state: DbState = {};

  /** Stores the rows just inserted into a table, as returned by the adapter (with keys). */
  public addRecords(tableName: string, records: Row[]): void {
    this.state[tableName] = records;
  }

  /**
   * Picks a random inserted row from a table, to use as a foreign-key parent.
   * @throws When the table has no inserted rows.
   */
  public getRandomRecord(tableName: string): Row {
    const records = this.state[tableName];
    if (!records || records.length === 0) {
      throw new Error(`Cannot get a random record from table "${tableName}" because it has not been seeded yet or has no records.`);
    }
    return records[Math.floor(Math.random() * records.length)];
  }

  /** The rows inserted so far, for custom generators. */
  public get dbState(): DbState {
    return this.state;
  }
}
