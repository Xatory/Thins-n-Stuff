import express, { type NextFunction, type Request, type Response } from 'express';
import { existsSync, readFileSync } from 'node:fs';
import { createServer as createHttpServer, type Server } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { photosDir, dataDir } from './db.js';
import { thingsRouter } from './things.js';
import { photosApi } from './photos.js';
import { parametersApi } from './parameters.js';
import { snapshotApi } from './snapshot.js';
import { ApiError } from './errors.js';

// src/ и dist/ лежат на одинаковой глубине от корня пакета
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
// Express 5: тело остаётся undefined, когда парсер его не разбирал (запрос без тела
// или без content-type), а обработчики ждут объект — подставляем пустой
app.use((req, _res, next) => {
  req.body ??= {};
  next();
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/things', thingsRouter);
app.use('/api', photosApi);
app.use('/api', parametersApi);
app.use('/api', snapshotApi);

// файлы фото: имена — uuid, содержимое не меняется
app.use('/photos', express.static(photosDir, { immutable: true, maxAge: '365d', index: false }));

// HTTPS нужен для service worker (запуск PWA без сервера): браузеры не регистрируют
// его по http://, кроме localhost. Сертификаты — npm run cert; пути задаются в
// TLS_CERT и TLS_KEY, без них сервер работает по HTTP как раньше
const port = Number(process.env.PORT ?? 3000);
const tlsCertPath = process.env.TLS_CERT || undefined;
const tlsKeyPath = process.env.TLS_KEY || undefined;
if ((tlsCertPath && !tlsKeyPath) || (!tlsCertPath && tlsKeyPath)) {
  console.error('[server] Для HTTPS нужны оба пути: TLS_CERT и TLS_KEY');
  process.exit(1);
}

// относительные пути TLS — от корня репозитория: `npm start`/`npm run dev` запускают
// процесс из server/ (workspace-скрипт), а сертификаты лежат в data/ корня;
// абсолютные пути (docker: /data/tls/…) остаются как есть
const fromRepoRoot = (file: string) => (path.isAbsolute(file) ? file : path.resolve(repoRoot, file));

const readTlsFile = (file: string, envName: string): Buffer => {
  try {
    return readFileSync(file);
  } catch {
    console.error(`[server] Не удалось прочитать ${envName} (${file}). Сертификат создаёт npm run cert`);
    process.exit(1);
  }
};

const tls = tlsCertPath && tlsKeyPath
  ? {
      cert: readTlsFile(fromRepoRoot(tlsCertPath), 'TLS_CERT'),
      key: readTlsFile(fromRepoRoot(tlsKeyPath), 'TLS_KEY'),
      // корневой сертификат локального УЦ лежит рядом с сертификатом сервера
      caPath: path.join(path.dirname(fromRepoRoot(tlsCertPath)), 'root-ca.crt'),
    }
  : null;

// корневой сертификат локального УЦ — его один раз ставят на телефон
if (tls && existsSync(tls.caPath)) {
  const caPath = tls.caPath;
  const sendCa = (_req: Request, res: Response) => {
    res.type('application/x-x509-ca-cert').download(caPath, 'things-n-stuff-ca.crt');
  };
  app.get('/ca.crt', sendCa);

  // Safari не открывает ссылки с предупреждением о сертификате (а https-адрес сервера
  // таким будет, пока телефон не доверяет нашему УЦ), поэтому сертификат на телефон
  // скачивают с отдельного http-порта: он слушается, только когда работает TLS
  const caPort = Number(process.env.CA_PORT ?? port + 1);
  const caApp = express();
  caApp.disable('x-powered-by');
  caApp.get('/ca.crt', sendCa);
  caApp.use((_req, res) => {
    res.status(404).send('Не найдено');
  });
  createHttpServer(caApp).listen(caPort, () => {
    console.log(`[server] http://localhost:${caPort}/ca.crt  (скачивание сертификата на телефон, CA_PORT)`);
  });
}

// в production-режиме раздаём собранный UI
const uiDist = path.join(repoRoot, 'ui', 'dist');
const assetsDir = path.join(uiDist, 'assets') + path.sep;
if (existsSync(uiDist)) {
  app.use(express.static(uiDist, {
    setHeaders: (res, filePath) => {
      if (filePath === path.join(uiDist, 'sw.js') || filePath.endsWith('.webmanifest')) {
        // service worker и манифест браузер должен перепроверять при каждом запуске —
        // иначе обновления приложения не увидят
        res.setHeader('cache-control', 'no-cache');
      } else if (filePath.startsWith(assetsDir)) {
        // файлы сборки с хэшем в имени не меняются
        res.setHeader('cache-control', 'public, max-age=31536000, immutable');
      }
    },
  }));
  app.use((req, res, next) => {
    // sw.js и манифест обязаны остаться файлами: HTML вместо них сломал бы установку
    if (
      req.method !== 'GET'
      || req.path.startsWith('/api/')
      || req.path.startsWith('/photos/')
      || req.path === '/sw.js'
      || req.path.endsWith('.webmanifest')
    ) {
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

// Ошибки чтения тела запроса (body-parser) и загрузки файлов (multer) — вина клиента,
// а не сервера: body-parser помечает свои 4xx-статусом, лимиты multer — кодом LIMIT_*.
// Тексты у библиотек свои и на английском: известным даём свой, остальным — общий
const CLIENT_ERROR_MESSAGES: Record<string, string> = {
  LIMIT_FILE_SIZE: 'Файл слишком большой',
  'entity.parse.failed': 'Некорректное тело запроса',
  'entity.too.large': 'Тело запроса слишком большое',
};

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;
  let status = 500;
  let message = 'Внутренняя ошибка сервера';
  if (err instanceof ApiError) {
    status = err.status;
    message = err.message;
  } else {
    const { code, type, status: clientStatus } = (err ?? {}) as { code?: unknown; type?: unknown; status?: unknown };
    const kind = typeof code === 'string' ? code : type;
    const isLimit = typeof kind === 'string' && kind.startsWith('LIMIT_');
    const isClientStatus = typeof clientStatus === 'number' && clientStatus >= 400 && clientStatus < 500;
    if (isLimit || isClientStatus) {
      status = typeof clientStatus === 'number' ? clientStatus : 400;
      message = (typeof kind === 'string' && CLIENT_ERROR_MESSAGES[kind]) || 'Некорректный запрос';
    }
  }
  if (status >= 500) console.error(err);
  res.status(status).json({ error: message });
});

const server: Server = tls ? createHttpsServer({ cert: tls.cert, key: tls.key }, app) : createHttpServer(app);
server.listen(port, () => {
  console.log(`[server] ${tls ? 'https' : 'http'}://localhost:${port}  (данные: ${dataDir})`);
});
