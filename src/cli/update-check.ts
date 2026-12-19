import fs from 'fs';
import os from 'os';
import path from 'path';

const PACKAGE_NAME = '@miit-daga/quick-seed';
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 1500;

interface UpdateCache {
  lastCheck: number;
  latest?: string;
}

export interface UpdateCheckOptions {
  currentVersion: string;
  cacheFile?: string;
  now?: number;
  fetchLatest?: () => Promise<string | undefined>;
}

/** A notice is only useful to a person at a terminal: not in CI, not when opted out. */
export function updateCheckEnabled(env: NodeJS.ProcessEnv = process.env, isTTY = Boolean(process.stderr.isTTY)): boolean {
  return isTTY && !env.CI && !env.NO_UPDATE_NOTIFIER;
}

const parseRelease = (version: string) => (/^\d+\.\d+\.\d+$/.test(version) ? version.split('.').map(Number) : undefined);

/** True when `candidate` is a later x.y.z release than `current`; prereleases are never offered. */
export function isNewer(candidate: string, current: string): boolean {
  const next = parseRelease(candidate);
  const now = parseRelease(current.split('-')[0]);
  if (!next || !now) return false;
  const index = next.findIndex((part, i) => part !== now[i]);
  return index !== -1 && next[index] > now[index];
}

function defaultCacheFile(): string {
  const configHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(configHome, 'quick-seed', 'update-check.json');
}

async function fetchLatestFromRegistry(): Promise<string | undefined> {
  const response = await fetch(`https://registry.npmjs.org/${PACKAGE_NAME.replace('/', '%2f')}/latest`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) return undefined;
  const body = (await response.json()) as { version?: unknown };
  return typeof body.version === 'string' ? body.version : undefined;
}

function readCache(file: string): UpdateCache | undefined {
  try {
    const cache = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<UpdateCache>;
    return typeof cache.lastCheck === 'number' ? { lastCheck: cache.lastCheck, latest: typeof cache.latest === 'string' ? cache.latest : undefined } : undefined;
  } catch {
    return undefined;
  }
}

function writeCache(file: string, cache: UpdateCache): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(cache));
  } catch {
    // A read-only home directory only means checking again next time; it must never fail a command.
  }
}

function notice(current: string, latest: string): string {
  return (
    `\nUpdate available: quick-seed ${current} -> ${latest}\n` +
    `Run: npm install ${PACKAGE_NAME}@latest   (changes: https://github.com/miit-daga/quick-seed/releases)`
  );
}

/**
 * Returns an "update available" notice, or undefined. Asks the npm registry at most once
 * per day; other runs use the cached answer. Being offline is not an error: the check
 * waits a day and tries again.
 */
export async function checkForUpdate({
  currentVersion,
  cacheFile = defaultCacheFile(),
  now = Date.now(),
  fetchLatest = fetchLatestFromRegistry,
}: UpdateCheckOptions): Promise<string | undefined> {
  const cache = readCache(cacheFile);
  let latest = cache?.latest;
  if (!cache || now - cache.lastCheck >= CHECK_INTERVAL_MS) {
    latest = (await fetchLatest().catch(() => undefined)) ?? latest;
    writeCache(cacheFile, { lastCheck: now, latest });
  }
  return latest && isNewer(latest, currentVersion) ? notice(currentVersion, latest) : undefined;
}
