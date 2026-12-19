import fs from 'fs';
import os from 'os';
import path from 'path';
import { checkForUpdate, isNewer, updateCheckEnabled } from '../update-check';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

function cacheFile(content?: object): string {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'qs-update-')), 'nested', 'update-check.json');
  if (content) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(content));
  }
  return file;
}

const readJson = (file: string) => JSON.parse(fs.readFileSync(file, 'utf-8'));

describe('isNewer', () => {
  it.each([
    ['2.1.0', '2.0.0', true],
    ['2.0.1', '2.0.0', true],
    ['10.0.0', '9.9.9', true],
    ['2.0.0', '2.0.0', false],
    ['1.9.9', '2.0.0', false],
    ['2.1.0-beta.1', '2.0.0', false],
    ['2.1.0', '2.1.0-beta.1', false],
    ['not-a-version', '2.0.0', false],
  ])('%s newer than %s: %s', (candidate, current, expected) => {
    expect(isNewer(candidate, current)).toBe(expected);
  });
});

describe('updateCheckEnabled', () => {
  it.each([
    ['a terminal', {}, true, true],
    ['CI', { CI: 'true' }, true, false],
    ['opted out', { NO_UPDATE_NOTIFIER: '1' }, true, false],
    ['not a terminal', {}, false, false],
  ])('%s', (_name, env, isTTY, expected) => {
    expect(updateCheckEnabled(env, isTTY)).toBe(expected);
  });
});

describe('checkForUpdate', () => {
  it('asks the registry when there is no cache, stores the answer and shows a notice', async () => {
    const file = cacheFile();
    const fetchLatest = jest.fn(async () => '2.2.0');
    const message = await checkForUpdate({ currentVersion: '2.1.0', cacheFile: file, now: NOW, fetchLatest });
    expect(fetchLatest).toHaveBeenCalledTimes(1);
    expect(message).toContain('Update available: quick-seed 2.1.0 -> 2.2.0');
    expect(message).toContain('npm install @miit-daga/quick-seed@latest');
    expect(readJson(file)).toEqual({ lastCheck: NOW, latest: '2.2.0' });
  });

  it('uses a cache younger than a day without asking the registry', async () => {
    const fetchLatest = jest.fn(async () => '9.9.9');
    const message = await checkForUpdate({ currentVersion: '2.1.0', cacheFile: cacheFile({ lastCheck: NOW - DAY + 1000, latest: '2.3.0' }), now: NOW, fetchLatest });
    expect(fetchLatest).not.toHaveBeenCalled();
    expect(message).toContain('2.1.0 -> 2.3.0');
  });

  it('asks again once the cache is a day old', async () => {
    const fetchLatest = jest.fn(async () => '2.4.0');
    const message = await checkForUpdate({ currentVersion: '2.1.0', cacheFile: cacheFile({ lastCheck: NOW - DAY, latest: '2.3.0' }), now: NOW, fetchLatest });
    expect(fetchLatest).toHaveBeenCalledTimes(1);
    expect(message).toContain('-> 2.4.0');
  });

  it('stays silent when up to date', async () => {
    await expect(checkForUpdate({ currentVersion: '2.1.0', cacheFile: cacheFile(), now: NOW, fetchLatest: async () => '2.1.0' })).resolves.toBeUndefined();
  });

  it('stays silent offline and waits a day before trying again', async () => {
    const file = cacheFile();
    const message = await checkForUpdate({ currentVersion: '2.1.0', cacheFile: file, now: NOW, fetchLatest: async () => { throw new Error('getaddrinfo ENOTFOUND'); } });
    expect(message).toBeUndefined();
    expect(readJson(file)).toEqual({ lastCheck: NOW });
  });

  it('keeps the last known version when a later check fails', async () => {
    const file = cacheFile({ lastCheck: NOW - 2 * DAY, latest: '2.2.0' });
    const message = await checkForUpdate({ currentVersion: '2.1.0', cacheFile: file, now: NOW, fetchLatest: async () => undefined });
    expect(message).toContain('-> 2.2.0');
  });

  it('ignores a corrupt cache file', async () => {
    const file = cacheFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{not json');
    await expect(checkForUpdate({ currentVersion: '2.1.0', cacheFile: file, now: NOW, fetchLatest: async () => '2.2.0' })).resolves.toContain('-> 2.2.0');
  });

  it('never fails when the cache cannot be written', async () => {
    const blocker = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'qs-update-')), 'file');
    fs.writeFileSync(blocker, '');
    const file = path.join(blocker, 'cannot', 'update-check.json');
    await expect(checkForUpdate({ currentVersion: '2.1.0', cacheFile: file, now: NOW, fetchLatest: async () => '2.2.0' })).resolves.toContain('-> 2.2.0');
  });
});
