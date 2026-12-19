import fs from 'fs';
import path from 'path';
import { input, select, Separator } from '@inquirer/prompts';
import type { CommandModule } from 'yargs';
import { AdapterChoice, configTemplate, driverPackage } from '../config-templates';
import { CONFIG_CANDIDATES } from '../load';
import { detectORM, DetectedOrm, readPackageJson } from '../utils/orm-detection';

const DATABASE_CHOICES: { name: string; value: AdapterChoice }[] = [
  { name: 'PostgreSQL', value: 'postgres' },
  { name: 'MySQL / MariaDB', value: 'mysql' },
  { name: 'SQLite (file-based)', value: 'sqlite' },
];

const ORM_NAMES: Record<'prisma' | 'drizzle', string> = { prisma: 'Prisma', drizzle: 'Drizzle' };

const URL_EXAMPLES: Partial<Record<AdapterChoice, string>> = {
  postgres: 'postgresql://user:password@localhost:5432/mydb',
  mysql: 'mysql://user:password@localhost:3306/mydb',
};

function askAdapter(detected: DetectedOrm): Promise<AdapterChoice> {
  const detectedChoice = detected ? [{ name: `${ORM_NAMES[detected]} ORM (detected)`, value: detected }, new Separator()] : [];
  return select<AdapterChoice>({ message: 'Which database or ORM will you be using?', choices: [...detectedChoice, ...DATABASE_CHOICES] });
}

function nextSteps(adapter: AdapterChoice): string[] {
  const steps: string[] = [];
  const driver = driverPackage(adapter);
  if (driver) steps.push(`Install the driver: npm install ${driver}`);
  const urlExample = URL_EXAMPLES[adapter];
  if (urlExample) steps.push(`Set DATABASE_URL, for example in .env (keep .env out of git): DATABASE_URL=${urlExample}`);
  if (adapter === 'drizzle') steps.push('Edit the two lines marked EDIT in the config to point at your Drizzle db and schema.');
  steps.push('Create a schema file and run: npx quick-seed seed --schema schema.js');
  return steps;
}

async function runInit(): Promise<void> {
  const existing = CONFIG_CANDIDATES.find(name => fs.existsSync(path.resolve(name)));
  if (existing) {
    throw new Error(`${existing} already exists. Delete it first to create a new one.`);
  }
  const adapter = await askAdapter(detectORM());
  const sqlitePath = adapter === 'sqlite' ? await input({ message: 'SQLite database file path:', default: './database.db' }) : undefined;
  // A "type": "module" project treats .js as ESM, so the CommonJS config gets the .cjs extension there.
  const fileName = readPackageJson(process.cwd()).type === 'module' ? 'quick-seed.config.cjs' : 'quick-seed.config.js';
  fs.writeFileSync(path.resolve(fileName), configTemplate(adapter, sqlitePath));

  console.log(`\nCreated ${fileName}. Next:`);
  for (const step of nextSteps(adapter)) console.log(`  - ${step}`);
}

export const initCommand: CommandModule = {
  command: 'init',
  describe: 'Create a quick-seed config file for your database or ORM.',
  handler: async () => {
    try {
      await runInit();
    } catch (error) {
      const cancelled = (error as Error).name === 'ExitPromptError';
      console.error(cancelled ? 'Cancelled.' : `Init failed: ${(error as Error).message}`);
      process.exitCode = 1;
    }
  },
};
