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
    is_container INTEGER NOT NULL DEFAULT 0,
    client_id TEXT
  );

  CREATE TABLE IF NOT EXISTS photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL,
    file_name TEXT NOT NULL,
    description TEXT DEFAULT ''
  );

  -- словарь параметров и их значений, общий для всех вещей
  CREATE TABLE IF NOT EXISTS parameters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE
  );

  CREATE TABLE IF NOT EXISTS parameter_values (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parameter_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    UNIQUE (parameter_id, name)
  );

  -- значение параметра у вещи; одно значение на параметр (UNIQUE)
  CREATE TABLE IF NOT EXISTS thing_parameters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    thing_id INTEGER NOT NULL,
    parameter_id INTEGER NOT NULL,
    value_id INTEGER NOT NULL,
    UNIQUE (thing_id, parameter_id)
  );

  CREATE INDEX IF NOT EXISTS idx_things_stored_in ON things (stored_in);
  CREATE INDEX IF NOT EXISTS idx_photos_item_id ON photos (item_id);
  CREATE INDEX IF NOT EXISTS idx_thing_parameters_thing ON thing_parameters (thing_id);
  CREATE INDEX IF NOT EXISTS idx_thing_parameters_parameter ON thing_parameters (parameter_id);
  CREATE INDEX IF NOT EXISTS idx_parameter_values_parameter ON parameter_values (parameter_id);
`);

// Колонки, появившиеся после первых запусков: CREATE TABLE IF NOT EXISTS не меняет
// существующую таблицу, поэтому добавляем их сами
const thingColumns = all<{ name: string }>('PRAGMA table_info(things)');
if (!thingColumns.some((c) => c.name === 'client_id')) {
  db.exec('ALTER TABLE things ADD COLUMN client_id TEXT');
}

// одна вещь на один clientId: повторный POST из офлайн-очереди не создаёт дубль
db.exec(`
  CREATE UNIQUE INDEX IF NOT EXISTS idx_things_client_id ON things (client_id) WHERE client_id IS NOT NULL;
`);

// Привязки параметров, оставшиеся от вещей, удалённых до того, как DELETE стал их
// убирать. Внешних ключей в схеме нет, поэтому такие записи-сироты жили бы в снимке
// вечно; id вещей не переиспользуются (AUTOINCREMENT), значит привязка без вещи
// уже никогда не станет действительной
run('DELETE FROM thing_parameters WHERE thing_id NOT IN (SELECT id FROM things)');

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
