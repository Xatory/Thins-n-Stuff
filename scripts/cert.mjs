// Локальный УЦ + сертификат сервера для HTTPS.
// Service worker (запуск PWA без сервера) браузеры регистрируют только по HTTPS,
// кроме localhost — поэтому телефону, который ходит по http://<IP>, нужен свой сертификат.
//
// Запуск: npm run cert [-- адреса…]
//   адреса — IP и имена, по которых открывают приложение с телефона; в docker — обязательно:
//   из контейнера адреса хоста не видны. К ним добавляются IPv4 хоста и <имя>.local.
//
// Файлы в data/tls/:
//   root-ca.crt / root-ca.key — корневой УЦ, один раз ставится на телефон (GET /ca.crt)
//   server.crt / server.key   — сертификат сервера (TLS_CERT / TLS_KEY)
import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data');
const tlsDir = path.join(dataDir, 'tls');

const openssl = (...args) => {
  try {
    return execFileSync('openssl', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    console.error(`openssl ${args[0]} не удался:\n${err.stderr ?? err.message}`);
    process.exit(1);
  }
};

const IP_RE = /^(\d{1,3}\.){3}\d{1,3}$/;
const HOST_RE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;
// виртуальные интерфейсы (docker, vpn-мосты) в адреса сервера не попадают
const isRealInterface = (name) => !/^(docker|br-|veth|virbr|tun|tap|zt|tailscale|utun)/i.test(name);

// --- адреса, по которым сервер будет открываться ---
const ips = new Set(['127.0.0.1']);
const names = new Set(['localhost', `${os.hostname()}.local`]);
const args = process.argv.slice(2);
for (const arg of args) {
  const value = arg.replace(/^https?:\/\//, '').replace(/:\d+[/]?$|[/]$/, '');
  if (IP_RE.test(value)) ips.add(value);
  else if (HOST_RE.test(value)) names.add(value);
  else {
    console.error(`Не понимаю адрес «${arg}» — нужен IP или имя хоста`);
    process.exit(1);
  }
}
// IPv4 хоста добавляем всегда, кроме docker: там видны только адреса контейнера
if (!existsSync('/.dockerenv')) {
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (!isRealInterface(name)) continue;
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) ips.add(net.address);
    }
  }
}

mkdirSync(tlsDir, { recursive: true });

// --- корневой УЦ ---
const caCert = path.join(tlsDir, 'root-ca.crt');
const caKey = path.join(tlsDir, 'root-ca.key');
if (!existsSync(caCert) || !existsSync(caKey)) {
  openssl(
    'req', '-x509', '-newkey', 'rsa:4096', '-sha256', '-nodes', '-days', '3650',
    '-keyout', caKey, '-out', caCert,
    '-utf8', '-subj', '/CN=Things & Stuff — локальный УЦ',
    '-addext', 'basicConstraints=critical,CA:TRUE',
    '-addext', 'keyUsage=critical,keyCertSign,cRLSign',
  );
  chmodSync(caKey, 0o600);
  console.log(`Создан локальный УЦ: ${caCert}`);
}

// --- сертификат сервера ---
const serverCert = path.join(tlsDir, 'server.crt');
const serverKey = path.join(tlsDir, 'server.key');
const san = [...names].map((n) => `DNS:${n}`).concat([...ips].map((ip) => `IP:${ip}`)).join(',');

// Переиздаём, только если сертификата нет, он истекает меньше чем через 30 дней
// или набор адресов изменился. Срок < 825 дней — требование iOS к сертификатам сервера
const needsIssue = () => {
  if (!existsSync(serverCert) || !existsSync(serverKey)) return true;
  try {
    const cert = new X509Certificate(readFileSync(serverCert));
    if (cert.validToDate.getTime() - Date.now() < 30 * 86400_000) return true;
    const current = new Set(
      cert.subjectAltName.split(',').map((item) => item.replace(/\s+/g, '').toLowerCase()),
    );
    return [...names, ...ips].some((host) => {
      const entry = `${IP_RE.test(host) ? 'IPAddress' : 'DNS'}:${host}`;
      return !current.has(entry.toLowerCase());
    });
  } catch {
    return true;
  }
};

if (needsIssue()) {
  const csr = path.join(tlsDir, 'server.csr');
  const ext = path.join(tlsDir, 'server.ext');
  writeFileSync(ext, [
    'basicConstraints=CA:FALSE',
    'keyUsage=digitalSignature,keyEncipherment',
    'extendedKeyUsage=serverAuth',
    `subjectAltName=${san}`,
    '',
  ].join('\n'));
  openssl('req', '-new', '-newkey', 'rsa:2048', '-sha256', '-nodes',
    '-keyout', serverKey, '-out', csr, '-subj', '/CN=Things & Stuff');
  openssl('x509', '-req', '-in', csr, '-CA', caCert, '-CAkey', caKey, '-CAcreateserial',
    '-out', serverCert, '-days', '790', '-sha256', '-extfile', ext);
  chmodSync(serverKey, 0o600);
  unlinkSync(csr);
  unlinkSync(ext);
  const until = new X509Certificate(readFileSync(serverCert)).validToDate.toLocaleDateString('ru-RU');
  console.log(`Создан сертификат сервера (до ${until}): ${serverCert}`);
} else {
  console.log(`Сертификат сервера актуален: ${serverCert}`);
}

// --- подсказка ---
const port = process.env.PORT ?? 3000;
// отдельный http-порт для скачивания CA (Safari не открывает https-ссылки с предупреждением)
const caPort = process.env.CA_PORT ?? Number(port) + 1;
// путь внутри репозитория показываем относительно корня, внешний — как есть
const shown = (file) => {
  const rel = path.relative(root, file);
  return rel.startsWith('..') ? file : rel;
};
const urls = [...ips].filter((ip) => ip !== '127.0.0.1').map((ip) => `  https://${ip}:${port}`);
for (const name of names) {
  if (name !== 'localhost') urls.push(`  https://${name}:${port}`);
}
console.log(`
Приложение будет доступно по адресам:
${urls.join('\n')}

Запуск сервера с HTTPS:
  TLS_CERT=${shown(serverCert)} TLS_KEY=${shown(serverKey)} npm start

iPhone (один раз, на телефоне):
  1. Скачайте сертификат: http://<адрес сервера>:${caPort}/ca.crt — по http Safari
     скачивает профиль без предупреждений (по https-адресам выше он покажет
     предупреждение и может не дать открыть ссылку). Или передайте
     ${shown(caCert)} по AirDrop.
  2. Настройки → Основные → VPN и управление устройством → установить профиль «Things & Stuff».
  3. Настройки → Основные → Информация → Настройки доверия сертификатов →
     включите полное доверие для «Things & Stuff».
  4. Откройте приложение, «Поделиться» → «На экран „Домой“».
`);
