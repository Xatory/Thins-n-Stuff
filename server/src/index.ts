import express, { type NextFunction, type Request, type Response } from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { photosDir, dataDir } from './db.js';
import { thingsRouter } from './things.js';
import { photosApi } from './photos.js';
import { parametersApi } from './parameters.js';
import { ApiError } from './errors.js';

// src/ и dist/ лежат на одинаковой глубине от корня пакета
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/things', thingsRouter);
app.use('/api', photosApi);
app.use('/api', parametersApi);

// файлы фото: имена — uuid, содержимое не меняется
app.use('/photos', express.static(photosDir, { immutable: true, maxAge: '365d', index: false }));

// в production-режиме раздаём собранный UI
const uiDist = path.join(repoRoot, 'ui', 'dist');
if (existsSync(uiDist)) {
  app.use(express.static(uiDist));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/photos/')) {
      next();
      return;
    }
    res.sendFile(path.join(uiDist, 'index.html'));
  });
}

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ error: 'Метод не найден' });
  } else {
    res.status(404).send('Не найдено');
  }
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;
  const code = (err as { code?: string } | null)?.code;
  const status =
    err instanceof ApiError ? err.status
    : typeof code === 'string' && code.startsWith('LIMIT_') ? 400
    : 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Внутренняя ошибка сервера' : (err as Error).message });
});

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(`[server] http://localhost:${port}  (данные: ${dataDir})`);
});
