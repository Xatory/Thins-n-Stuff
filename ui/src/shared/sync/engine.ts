import { api, ApiError, NetworkError } from '../api';
import * as db from './db';
import { revokeBlobUrls } from './selectors';
import { getState, markOffline, markOnline, setSyncing, subscribeState, update } from './store';

// Сколько соответствий «вещь с телефона → id на сервере» помним: по ним страница
// открытой вещи переносится на серверный адрес после отправки
const SYNCED_KEEP = 50;
const HEALTH_TIMEOUT = 5000;
const CHECK_INTERVAL = 30000;

const loadPending = async () => update({ pending: await db.getPending() });

// --- локальная копия при старте ---
const loadLocal = async () => {
  const [snapshot, pending, syncedIds] = await Promise.all([
    db.getSnapshot(),
    db.getPending(),
    db.getSyncedIds(),
  ]);
  update({ snapshot: snapshot ?? null, pending, syncedIds: syncedIds ?? {}, ready: true });
};

// --- снимок с сервера ---
let pulling: Promise<void> | null = null;

/** Обновить локальную копию с сервера. Без связи просто остаёмся на текущей */
export const pull = (): Promise<void> => {
  if (pulling) return pulling;
  pulling = (async () => {
    try {
      const snapshot = await api.getSnapshot();
      await db.saveSnapshot(snapshot);
      update({ snapshot });
    } catch {
      // связи нет — статус уже отмечен в API-клиенте, работаем на локальной копии
    } finally {
      pulling = null;
    }
  })();
  return pulling;
};

// --- очередь ---
const rememberSynced = async (localId: number, remoteId: number) => {
  const all = { ...getState().syncedIds, [localId]: remoteId };
  // новые localId меньше — оставляем первые N
  const kept = Object.entries(all)
    .sort(([a], [b]) => Number(a) - Number(b))
    .slice(0, SYNCED_KEEP);
  const next = Object.fromEntries(kept);
  await db.saveSyncedIds(next);
  update({ syncedIds: next });
};

let pushing: Promise<void> | null = null;

/** Отправить очередь на сервер. Родители уходят раньше детей (порядок создания);
 *  при обрыве связи останавливаемся и в следующий раз продолжаем с того же места */
export const push = (): Promise<void> => {
  if (pushing) return pushing;
  if (getState().online !== true) return Promise.resolve();
  pushing = (async () => {
    setSyncing(true);
    let pushed = false;
    try {
      const items = await db.getPending();
      // localId → id на сервере: отправленные раньше + созданные в этом проходе
      const remoteOf = new Map<number, number>();
      for (const item of items) {
        if (item.remoteId !== null) remoteOf.set(item.localId, item.remoteId);
      }
      for (const item of items) {
        if (item.error) continue;
        const { localId, input } = item;
        const parent = input.storedIn;
        // контейнер сам ещё в очереди и не отправлен (или отклонён) — вещь ждёт его
        if (parent !== null && parent < 0 && !remoteOf.has(parent)) continue;
        try {
          let remoteId = item.remoteId;
          let changed = false;
          if (remoteId === null) {
            const saved = await api.createThing(
              { ...input, storedIn: parent !== null && parent < 0 ? (remoteOf.get(parent) ?? null) : parent },
              item.clientId,
            );
            remoteId = saved.id;
            item.remoteId = saved.id;
            remoteOf.set(localId, saved.id);
            changed = true;
            await rememberSynced(localId, saved.id);
          }
          for (const photo of item.photos) {
            if (photo.uploaded) continue;
            await api.uploadPhoto(remoteId, photo.blob);
            photo.uploaded = true;
            changed = true;
          }
          // прогресс фиксируем на диске: если связь оборвётся, продолжим с этого места
          if (changed) await db.putPending(item);
          await db.deletePending(localId);
          revokeBlobUrls(item);
          pushed = true;
        } catch (e) {
          // нет связи или сервер временно недоступен — попробуем в следующий раз
          if (e instanceof NetworkError || (e instanceof ApiError && e.status >= 500)) break;
          // сервер отклонил вещь — не повторяем, показываем ошибку
          item.error = (e as Error).message;
          await db.putPending(item);
        }
        await loadPending();
      }
    } finally {
      await loadPending();
      setSyncing(false);
      pushing = null;
    }
    if (pushed) await pull();
  })();
  return pushing;
};

// --- доступность сервера ---
export const checkServer = async (): Promise<boolean> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT);
  try {
    const res = await fetch('/api/health', { cache: 'no-store', signal: controller.signal });
    if (!res.ok) throw new Error(`health: ${res.status}`);
    markOnline();
    return true;
  } catch {
    markOffline();
    return false;
  } finally {
    clearTimeout(timer);
  }
};

// Связь вернулась или приложение снова на экране: обновляем копию и отправляем очередь
// (push обычно запускается сам, при смене статуса; здесь — на случай остановки из-за 5xx)
const sync = async () => {
  if (!(await checkServer())) return;
  await pull();
  if (getState().pending.some((item) => !item.error)) await push();
};

// Реакция на состояние: очередь уходит, как только сервер стал доступен;
// после изменений на сервере локальная копия обновляется (несколько изменений подряд — один снимок)
const watchStore = () => {
  let onlineSeen: boolean | null = null;
  let mutationSeen = 0;
  let pullTimer: ReturnType<typeof setTimeout> | undefined;
  subscribeState(() => {
    const { online, mutationSeq, pending } = getState();
    if (online !== onlineSeen) {
      onlineSeen = online;
      if (online === true && pending.some((item) => !item.error)) void push();
    }
    if (mutationSeq !== mutationSeen) {
      mutationSeen = mutationSeq;
      clearTimeout(pullTimer);
      pullTimer = setTimeout(() => void pull(), 150);
    }
  });
};

let started = false;

/** Запуск при старте приложения: читаем локальную копию, сверяемся с сервером
 *  и следим за связью. service worker тут не участвует — iOS не даёт фоновых задач,
 *  поэтому всё делается, пока приложение открыто */
export const startSync = () => {
  if (started) return;
  started = true;
  watchStore();
  void (async () => {
    await loadLocal();
    await sync();
    // пока приложение на экране: сервер могли выключить или включить
    setInterval(() => {
      if (document.visibilityState === 'visible') void sync();
    }, CHECK_INTERVAL);
  })();
  window.addEventListener('online', () => void sync());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void sync();
  });
};
