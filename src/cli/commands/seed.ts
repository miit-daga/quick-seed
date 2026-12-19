import type { Argv, CommandModule } from 'yargs';
import { Seeder } from '../../core/seeder';
import { prepareSchema } from '../../core/schema-validator';
import { loadConfig, loadDotEnv, loadSchemas, resolveConnection } from '../load';
import { createProgressReporter } from '../progress';

interface SeedArgs {
  schema: string[];
  config?: string;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

async function runSeed(args: SeedArgs): Promise<void> {
  const startTime = Date.now();
  loadDotEnv();
  const { adapter, connection } = await loadConfig(args.config);
  const schema = await loadSchemas(args.schema);
  // Before the connection is resolved: a config may open its client eagerly, and nothing would close it.
  prepareSchema(schema);
  // Progress bars need a terminal; in CI or a pipe the Seeder's plain log lines are printed instead.
  const interactive = Boolean(process.stdout.isTTY);
  const progress = interactive ? createProgressReporter() : undefined;
  let tables = 0;
  let rows = 0;
  try {
    await new Seeder({
      adapter,
      logger: interactive ? () => undefined : message => console.log(message),
      progressCallback: event => {
        progress?.onEvent(event);
        if (event.phase === 'inserting') {
          tables += 1;
          rows += event.recordsInserted ?? 0;
        }
      },
    }).seed(schema, await resolveConnection(connection));
  } finally {
    progress?.stop();
  }
  console.log(`\nSeeded ${plural(rows, 'row')} into ${plural(tables, 'table')} in ${((Date.now() - startTime) / 1000).toFixed(2)}s.`);
}

export const seedCommand: CommandModule<object, SeedArgs> = {
  command: 'seed',
  describe: 'Seed the database using schema files and configuration.',
  builder: (yargs: Argv) =>
    yargs
      .option('schema', { alias: 's', type: 'string', array: true, demandOption: true, describe: 'Path(s) to schema file(s): .json, .js, .cjs or .mjs' })
      .option('config', { alias: 'c', type: 'string', describe: 'Path to the config file (default: quick-seed.config.js, .cjs or .mjs)' }) as Argv<SeedArgs>,
  handler: async args => {
    try {
      await runSeed(args);
    } catch (error) {
      console.error(`\nSeeding failed: ${(error as Error).message}`);
      process.exitCode = 1;
    }
  },
};
