import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// src/ и dist/ лежат на одинаковой глубине от корня пакета
const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(packageRoot, 'data');
export const dbFile = path.join(dataDir, 'db.db');
export const photosDir = path.join(dataDir, 'photos');

mkdirSync(photosDir, { recursive: true });

export const db = new DatabaseSync(dbFile);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS things (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    stored_in INTEGER,
    is_container INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL,
    file_name TEXT NOT NULL,
    description TEXT DEFAULT ''
  );

  CREATE INDEX IF NOT EXISTS idx_things_stored_in ON things (stored_in);
  CREATE INDEX IF NOT EXISTS idx_photos_item_id ON photos (item_id);
`);

type SqlParam = null | number | bigint | string | Uint8Array;

export function all<T>(sql: string, ...params: SqlParam[]): T[] {
  return db.prepare(sql).all(...params) as T[];
}

export function get<T>(sql: string, ...params: SqlParam[]): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined;
}

export function run(sql: string, ...params: SqlParam[]): number | bigint {
  return db.prepare(sql).run(...params).changes;
}

export function lastInsertRowid(): number {
  const row = get<{ id: number | bigint }>('SELECT last_insert_rowid() AS id');
  return Number(row?.id);
}
