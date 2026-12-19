#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { initCommand } from './commands/init';
import { seedCommand } from './commands/seed';
import { checkForUpdate, updateCheckEnabled } from './update-check';

function installedVersion(): string {
  const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf-8')) as { version: string };
  return packageJson.version;
}

async function main(): Promise<void> {
  // Started before the command so the registry request runs while it works.
  const updateNotice = updateCheckEnabled() ? checkForUpdate({ currentVersion: installedVersion() }) : Promise.resolve(undefined);

  await yargs(hideBin(process.argv))
    .command(initCommand)
    .command(seedCommand)
    .demandCommand(1, 'You need to provide a command. Try --help for a list.')
    .strict()
    .alias({ h: 'help' })
    .parseAsync();

  const message = await updateNotice;
  if (message) console.error(message);
}

void main();
