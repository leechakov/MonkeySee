import { describe, it, expect } from 'vitest';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DB_FILE, get, openDb } from './db.js';
import { migrations } from './migrations.js';

describe('openDb', () => {
  it('creates monkeysee.sqlite and applies every migration, once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ms-db-'));
    const db = openDb(dir);
    expect(existsSync(join(dir, DB_FILE))).toBe(true);
    const latest = migrations.at(-1)!.version;
    expect(get<{ v: number }>(db, 'SELECT max(version) v FROM schema_migrations')?.v).toBe(latest);
    db.close();
    const again = openDb(dir);   // reopening applies nothing twice
    expect(get<{ n: number }>(again, 'SELECT count(*) n FROM schema_migrations')?.n).toBe(migrations.length);
    again.close();
  });
});
