import { api, NetworkError, type ThingInput } from '../api';
import * as db from './db';
import { pull, push } from './engine';
import { revokeBlobUrls } from './selectors';
import { getState, update } from './store';
import type { PendingPhoto } from './types';

// crypto.randomUUID есть только в защищённом контексте (https); по http:// собираем uuid сами
const uuid = (): string => {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

const toPendingPhotos = (blobs: Blob[]): PendingPhoto[] =>
  blobs.map((blob, index) => ({ key: `photo-${index}`, blob, uploaded: false }));

const enqueue = async (
  item: { clientId: string; input: ThingInput; remoteId: number | null; photos: PendingPhoto[] },
): Promise<number> => {
  const pending = { ...item, localId: await db.nextLocalId(), createdAt: Date.now(), error: null };
  await db.putPending(pending);
  update({ pending: await db.getPending() });
  // просим браузер не вычищать хранилище (iOS может убрать данные сайта, которым давно не пользовались)
  if (typeof navigator.storage?.persist === 'function') {
    void navigator.storage.persist().catch(() => undefined);
  }
  return pending.localId;
};

export type CreatedThing = {
  /** id на сервере либо отрицательный id в очереди */
  id: number;
  /** вещь уже на сервере */
  remote: boolean;
  /** вещь создана, но сервер не принял фото */
  photoError?: string;
};

/** Создание вещи (страницы создания и «Пакета»). Когда сервер доступен — сразу на сервер,
 *  как раньше. Без связи (или если контейнер сам ещё на телефоне) — в очередь;
 *  clientId один и тот же: если ответ на POST потеряется, повтор дубля не создаст */
export const createThing = async (input: ThingInput, photos: Blob[] = []): Promise<CreatedThing> => {
  const clientId = uuid();
  const parentIsLocal = input.storedIn !== null && input.storedIn < 0;
  if (getState().online === true && !parentIsLocal) {
    try {
      const saved = await api.createThing(input, clientId);
      let uploaded = 0;
      try {
        for (const blob of photos) {
          await api.uploadPhoto(saved.id, blob);
          uploaded += 1;
        }
      } catch (e) {
        if (!(e instanceof NetworkError)) {
          // сервер отклонил фото — вещь создана, фото можно добавить на её странице
          return { id: saved.id, remote: true, photoError: (e as Error).message };
        }
        // связь пропала посреди загрузки: оставшиеся фото — в очередь, к уже созданной вещи
        await enqueue({ clientId, input, remoteId: saved.id, photos: toPendingPhotos(photos.slice(uploaded)) });
      }
      return { id: saved.id, remote: true };
    } catch (e) {
      if (!(e instanceof NetworkError)) throw e;
      // связи нет — вещь уходит в очередь с тем же clientId
    }
  }
  const localId = await enqueue({ clientId, input, remoteId: null, photos: toPendingPhotos(photos) });
  void push();
  return { id: localId, remote: false };
};

/** Убрать вещь с телефона, не отправляя. Непустой контейнер не убираем — как и на сервере */
export const removePending = async (localId: number): Promise<void> => {
  const { rows, pending } = getState();
  const item = pending.find((p) => p.localId === localId);
  if (!item) return;
  if (rows.some((r) => r.storedIn === localId)) {
    throw new Error('В контейнере лежат вещи — сначала уберите их');
  }
  await db.deletePending(localId);
  revokeBlobUrls(item);
  update({ pending: await db.getPending() });
};

/** Повторить отправку вещи, которую сервер отклонил (после того, как причина устранена) */
export const retryPending = async (localId: number): Promise<void> => {
  const item = getState().pending.find((p) => p.localId === localId);
  if (!item || !item.error) return;
  item.error = null;
  await db.putPending(item);
  update({ pending: await db.getPending() });
  await push();
};

export const refresh = pull;
