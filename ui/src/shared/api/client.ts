import { markOffline, markOnline, noteMutation } from '../sync/store';
import { ApiError, NetworkError } from './errors';
import type { Photo, Snapshot, Thing, ThingInput, ThingParameter } from './types';

// Все запросы ходят в сеть напрямую: service worker их не кэширует. Успех/провал
// запроса заодно отмечает, доступен ли сервер (индикатор в шапке)
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    // соединение не установилось или оборвалось
    markOffline();
    throw new NetworkError();
  }
  markOnline();
  if (!res.ok) {
    let message = `Ошибка ${res.status}`;
    try {
      const body: unknown = await res.json();
      if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') {
        message = body.error;
      }
    } catch {
      // тело не JSON — оставим общий текст
    }
    throw new ApiError(res.status, message);
  }
  // данные на сервере изменились — локальная копия устарела
  if ((init?.method ?? 'GET') !== 'GET') noteMutation();
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export const api = {
  /** полный снимок: вещи, описания фото, словарь параметров и привязки */
  getSnapshot(): Promise<Snapshot> {
    return request('/api/snapshot');
  },

  // clientId — ключ идемпотентности: повторный POST с тем же clientId возвращает уже созданную вещь
  createThing(input: ThingInput, clientId?: string): Promise<Thing> {
    return request('/api/things', jsonInit('POST', clientId ? { ...input, clientId } : input));
  },

  updateThing(id: number, patch: Partial<ThingInput>): Promise<Thing> {
    return request(`/api/things/${id}`, jsonInit('PATCH', patch));
  },

  deleteThing(id: number): Promise<void> {
    return request(`/api/things/${id}`, { method: 'DELETE' });
  },

  uploadPhoto(thingId: number, file: Blob): Promise<Photo> {
    const form = new FormData();
    form.append('photo', file, 'photo.jpg');
    return request(`/api/things/${thingId}/photos`, { method: 'POST', body: form });
  },

  deletePhoto(id: number): Promise<void> {
    return request(`/api/photos/${id}`, { method: 'DELETE' });
  },

  addThingParameter(thingId: number, name: string, value: string): Promise<ThingParameter> {
    return request(`/api/things/${thingId}/parameters`, jsonInit('POST', { name, value }));
  },

  removeThingParameter(thingId: number, parameterId: number): Promise<void> {
    return request(`/api/things/${thingId}/parameters/${parameterId}`, { method: 'DELETE' });
  },
};
