import type { IDatabaseAdapter } from '../adapters/base-adapter';
import type { ProgressCallback, ProgressEvent, SeederConfig } from '../types/config';
import type { Schema } from '../types/schema';
import { generateDataForTable } from './data-generator';
import { RelationshipResolver } from './relationship-resolver';
import { prepareSchema } from './schema-validator';


/** Orchestrates a seeding run: validate, order tables, generate and insert each one. */
export class Seeder<C> {
  private readonly adapter: IDatabaseAdapter<C>;
  private readonly progressCallback?: ProgressCallback;
  private readonly logger: (message: string) => void;

  constructor(config: SeederConfig<C>) {
    this.adapter = config.adapter;
    this.progressCallback = config.progressCallback;
    this.logger = config.logger ?? (message => console.log(message));
  }

  /**
   * Seeds the database. The schema is validated before any connection is opened.
   * @param connection - Whatever the adapter's `connect` takes.
   */
  public async seed(schema: Schema, connection: C): Promise<void> {
    const executionOrder = prepareSchema(schema);
    const resolver = new RelationshipResolver();
    const totalTables = executionOrder.length;
    const totalRecords = Object.values(schema).reduce((sum, table) => sum + table.count, 0);
    const startTime = Date.now();

    try {
      // Inside the try so a half-opened connection (pool created, first query failed) is still closed.
      await this.adapter.connect(connection);
      this.logger(`Seeding order: ${executionOrder.join(' -> ')}`);
      this.emit({ phase: 'starting', totalTables, totalRecords, startTime });

      for (const [tableIndex, tableName] of executionOrder.entries()) {
        this.emit({ phase: 'table_start', table: tableName, tableIndex, totalTables });
        await this.seedTable(schema, tableName, resolver);
        this.emit({ phase: 'table_complete', table: tableName, tableIndex, tablesCompleted: tableIndex + 1, totalTables });
      }

      this.emit({ phase: 'complete', startTime });
      this.logger(`Seeding completed in ${((Date.now() - startTime) / 1000).toFixed(2)}s.`);
    } finally {
      await this.adapter.disconnect();
    }
  }

  private async seedTable(schema: Schema, tableName: string, resolver: RelationshipResolver): Promise<void> {
    const tableSchema = schema[tableName];
    const rows = generateDataForTable(tableName, tableSchema, resolver);
    this.emit({ phase: 'generating', table: tableName, recordsGenerated: rows.length });
    if (rows.length === 0) return;

    const inserted = await this.adapter.insert(tableName, rows, tableSchema.options);
    resolver.addRecords(tableName, inserted);
    this.emit({ phase: 'inserting', table: tableName, recordsInserted: inserted.length });
    this.logger(`${tableName}: inserted ${inserted.length} rows`);
  }

  private emit(event: ProgressEvent): void {
    this.progressCallback?.(event);
  }
}
