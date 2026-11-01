// Бэкап базы и фото в data/backups/<дата-время>/
// Запуск: npm run backup  (или node scripts/backup.mjs)
import { DatabaseSync } from 'node:sqlite';
import { cpSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data');

const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16); // 2026-11-01-21-23
const dest = path.join(dataDir, 'backups', stamp);
mkdirSync(dest, { recursive: true });

// VACUUM INTO — согласованный снимок БД (учитывает WAL) без остановки сервера
const db = new DatabaseSync(path.join(dataDir, 'db.db'));
db.exec(`VACUUM INTO '${path.join(dest, 'db.db').replace(/'/g, "''")}'`);
db.close();

cpSync(path.join(dataDir, 'photos'), path.join(dest, 'photos'), { recursive: true });

console.log(`Бэкап создан: ${dest}`);
