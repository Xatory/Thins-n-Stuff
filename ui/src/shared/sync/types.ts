import type { Thing, ThingInput } from '../api/types';

export type PendingPhoto = {
  /** различает фото внутри одной вещи очереди */
  key: string;
  blob: Blob;
  uploaded: boolean;
};

/** Вещь, созданная на телефоне и ещё не (или не полностью) отправленная на сервер.
 *  id у таких вещей отрицательные: сервер такие не выдаёт, в API они не попадают */
export type PendingThing = {
  localId: number;
  /** ключ идемпотентности POST /api/things */
  clientId: string;
  createdAt: number;
  /** storedIn < 0 — контейнер сам ещё в очереди */
  input: ThingInput;
  /** вещь уже создана на сервере — в очереди остались только фото */
  remoteId: number | null;
  photos: PendingPhoto[];
  /** сервер отклонил вещь (4xx) — сами не повторяем, ждём действий пользователя */
  error: string | null;
};

/** Строка списка: вещь с сервера или из очереди (local), с готовым URL обложки */
export type Row = Omit<Thing, 'cover'> & {
  coverUrl: string | null;
  local: boolean;
};
