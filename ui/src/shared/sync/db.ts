import { openDB, type DBSchema } from 'idb';
import type { Snapshot } from '../api/types';
import type { PendingThing } from './types';

// Локальная копия данных на телефоне (работа без сервера) и очередь неотправленных вещей.
// API-ответы и фото-картинки сюда не входят: первые всегда из сети, вторые кэширует service worker

interface Schema extends DBSchema {
  /** разрозненные значения по строковому ключу: snapshot, localSeq, syncedIds */
  kv: {
    key: string;
    value: unknown;
  };
  pending: {
    key: number;
    value: PendingThing;
  };
}

const dbPromise = openDB<Schema>('things-n-stuff', 1, {
  upgrade(db) {
    db.createObjectStore('kv');
    db.createObjectStore('pending', { keyPath: 'localId' });
  },
});

const readKv = async <T>(key: string): Promise<T | undefined> => {
  const db = await dbPromise;
  return db.get('kv', key) as Promise<T | undefined>;
};

const writeKv = async (key: string, value: unknown) => {
  const db = await dbPromise;
  await db.put('kv', value, key);
};

export const getSnapshot = () => readKv<Snapshot>('snapshot');
export const saveSnapshot = (snapshot: Snapshot) => writeKv('snapshot', snapshot);

/** localId → id на сервере для вещей, отправленных в последних синхронизациях */
export const getSyncedIds = () => readKv<Record<number, number>>('syncedIds');
export const saveSyncedIds = (ids: Record<number, number>) => writeKv('syncedIds', ids);

export const getPending = async (): Promise<PendingThing[]> => {
  const db = await dbPromise;
  const items = await db.getAll('pending');
  // по порядку создания: родитель всегда создан раньше ребёнка и уйдёт на сервер первым
  return items.sort((a, b) => b.localId - a.localId);
};

export const putPending = async (item: PendingThing) => {
  const db = await dbPromise;
  await db.put('pending', item);
};

export const deletePending = async (localId: number) => {
  const db = await dbPromise;
  await db.delete('pending', localId);
};

// Счётчик не сбрасываем при опустевшей очереди: id ушедших вещей не должны использоваться снова
// (по ним ещё могут быть открыты страницы и ссылки)
export const nextLocalId = async (): Promise<number> => {
  const db = await dbPromise;
  const tx = db.transaction('kv', 'readwrite');
  const seq = ((await tx.store.get('localSeq')) as number | undefined) ?? 0;
  await tx.store.put(seq + 1, 'localSeq');
  await tx.done;
  return -(seq + 1);
};
