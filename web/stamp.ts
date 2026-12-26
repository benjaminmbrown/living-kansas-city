import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** A static file's address with a stamp of what is in it. A browser or a proxy may keep the old file for hours; a changed file gets a new address. */
export function stamped(dir: string, path: string) {
  const f = join(dir, path); return existsSync(f) ? `${path}?v=${createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 10)}` : path;
}
