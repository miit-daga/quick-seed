#!/usr/bin/env node
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { initCommand } from './commands/init';
import { seedCommand } from './commands/seed';

void yargs(hideBin(process.argv))
  .command(initCommand)
  .command(seedCommand)
  .demandCommand(1, 'You need to provide a command. Try --help for a list.')
  .strict()
  .alias({ h: 'help' })
  .parse();
