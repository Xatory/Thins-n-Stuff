import type { ListParams, Parameter, Photo, Thing, ThingDetails, ThingInput, ThingParameter } from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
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
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export const api = {
  listThings(params: ListParams = {}): Promise<Thing[]> {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.storedIn !== undefined) q.set('storedIn', String(params.storedIn));
    if (params.container === 'only') q.set('container', 'only');
    if (params.sort) q.set('sort', params.sort);
    if (params.order) q.set('order', params.order);
    if (params.p) for (const p of params.p) q.append('p', p);
    const qs = q.toString();
    return request<Thing[]>(`/api/things${qs ? `?${qs}` : ''}`);
  },

  getThing(id: number): Promise<ThingDetails> {
    return request(`/api/things/${id}`);
  },

  createThing(input: ThingInput): Promise<Thing> {
    return request('/api/things', jsonInit('POST', input));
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

  listParameters(): Promise<Parameter[]> {
    return request('/api/parameters');
  },

  addThingParameter(thingId: number, name: string, value: string): Promise<ThingParameter> {
    return request(`/api/things/${thingId}/parameters`, jsonInit('POST', { name, value }));
  },

  removeThingParameter(thingId: number, parameterId: number): Promise<void> {
    return request(`/api/things/${thingId}/parameters/${parameterId}`, { method: 'DELETE' });
  },
};
