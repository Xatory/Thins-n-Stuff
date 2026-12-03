import { photoUrl, type Parameter, type Snapshot, type ThingParameter } from '../api/types';
import type { PendingThing, Row } from './types';

/** id вещей из очереди отрицательные: сервер такие не выдаёт, в API они не попадают */
export const isLocalId = (id: number) => id < 0;

const EMPTY_ROWS: Row[] = [];
const EMPTY_PARAMETERS: Parameter[] = [];
const EMPTY_PARAMS: Snapshot['thingParameters'] = [];

const lower = (value: string) => value.toLocaleLowerCase();
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'ru');

// «<parameterId>:<valueId>» у вещи — по ним работает фильтр по параметрам
export type ParamKeys = Map<number, Set<string>>;

export type Derived = {
  rows: Row[];
  paramKeys: ParamKeys;
};

// object-URL для фото из очереди: один на blob, живёт до удаления вещи из очереди
const objectUrls = new Map<Blob, string>();
export const blobUrl = (blob: Blob): string => {
  let url = objectUrls.get(blob);
  if (!url) {
    url = URL.createObjectURL(blob);
    objectUrls.set(blob, url);
  }
  return url;
};

export const revokeBlobUrls = (item: PendingThing) => {
  for (const photo of item.photos) {
    const url = objectUrls.get(photo.blob);
    if (url) {
      URL.revokeObjectURL(url);
      objectUrls.delete(photo.blob);
    }
  }
};

/** Сводный список: вещи из снимка + вещи из очереди. Для очереди «где лежит»,
 *  число детей и обложку считаем сами; число детей контейнеров — по сводному списку,
 *  чтобы вещи из очереди тоже учитывались */
export const derive = (snapshot: Snapshot | null, pending: PendingThing[]): Derived => {
  const rows: Row[] = [];
  const paramKeys: ParamKeys = new Map();
  const dictionary = new Map((snapshot?.parameters ?? []).map((p) => [lower(p.name), p]));

  for (const thing of snapshot?.things ?? []) {
    rows.push({ ...thing, coverUrl: thing.cover ? photoUrl(thing.cover) : null, local: false });
  }
  for (const tp of snapshot?.thingParameters ?? []) {
    const keys = paramKeys.get(tp.thingId) ?? new Set<string>();
    keys.add(`${tp.parameterId}:${tp.valueId}`);
    paramKeys.set(tp.thingId, keys);
  }

  // вещь, у которой остались только фото, в списке уже есть — из снимка
  const serverIds = new Set(rows.map((r) => r.id));
  let hasLocal = false;
  for (const item of pending) {
    if (item.remoteId !== null && serverIds.has(item.remoteId)) continue;
    hasLocal = true;
    const { input, localId } = item;
    rows.push({
      id: localId,
      name: input.name,
      description: input.description,
      storedIn: input.storedIn,
      storedInName: null,
      isContainer: input.isContainer,
      childCount: 0,
      photoCount: item.photos.length,
      coverUrl: item.photos[0] ? blobUrl(item.photos[0].blob) : null,
      local: true,
    });
    // параметры локальной вещи знаем по именам; фильтр идёт по id — сверяем со словарём
    const keys = new Set<string>();
    for (const p of input.parameters ?? []) {
      const parameter = dictionary.get(lower(p.name));
      const value = parameter?.values.find((v) => lower(v.name) === lower(p.value));
      if (parameter && value) keys.add(`${parameter.id}:${value.id}`);
    }
    paramKeys.set(localId, keys);
  }

  if (hasLocal) {
    const names = new Map(rows.map((r) => [r.id, r.name]));
    for (const r of rows) {
      r.storedInName = r.storedIn === null ? null : (names.get(r.storedIn) ?? null);
    }
    const counts = new Map<number, number>();
    for (const r of rows) {
      if (r.storedIn !== null) counts.set(r.storedIn, (counts.get(r.storedIn) ?? 0) + 1);
    }
    for (const r of rows) {
      if (r.isContainer) r.childCount = counts.get(r.id) ?? 0;
    }
  }
  return { rows, paramKeys };
};

export type Filter = {
  search?: string;
  storedIn?: 'root' | number;
  containersOnly?: boolean;
  sort: 'new' | 'old' | 'name';
  /** '<paramId>:<valueId>[,<valueId>…][&<paramId>:…]' — ИЛИ внутри параметра, И между */
  params?: string;
  /** только вещи из очереди (есть только на телефоне) */
  localOnly?: boolean;
};

// Вещи из очереди — самые новые: при сортировке по дате идут перед серверными,
// внутри — новые выше (localId с каждой новой вещью уменьшается, поэтому вычитаем).
// 1e15 больше любого id сервера
const orderKey = (row: Row) => (row.local ? 1e15 - row.id : row.id);

/** Поиск, фильтры и сортировка списка — по локальной копии: серверного списка нет,
 *  данные приходят снимком (GET /api/snapshot) */
export const filterRows = (rows: Row[], paramKeys: ParamKeys, filter: Filter): Row[] => {
  let result = rows;
  if (filter.localOnly) result = result.filter((r) => r.local);
  if (filter.storedIn === 'root') result = result.filter((r) => r.storedIn === null);
  else if (filter.storedIn !== undefined) result = result.filter((r) => r.storedIn === filter.storedIn);
  if (filter.containersOnly) result = result.filter((r) => r.isContainer);

  const query = filter.search?.trim().toLowerCase();
  if (query) {
    result = result.filter((t) => t.name.toLowerCase().includes(query) || t.description.toLowerCase().includes(query));
  }

  if (filter.params) {
    const wanted = filter.params.split('&').map((group) => {
      const [parameterId, values] = group.split(':');
      return { parameterId, valueIds: values.split(',') };
    });
    result = result.filter((r) => {
      const keys = paramKeys.get(r.id);
      return wanted.every((w) => w.valueIds.some((valueId) => keys?.has(`${w.parameterId}:${valueId}`)));
    });
  }

  // «по названию» и «сначала старые» — по возрастанию, «сначала новые» — по убыванию даты
  const byCreated = (a: Row, b: Row) => orderKey(a) - orderKey(b);
  const compare = filter.sort === 'name'
    ? byName
    : filter.sort === 'old' ? byCreated : (a: Row, b: Row) => byCreated(b, a);
  return [...result].sort(compare);
};

export type Details = {
  thing: Row;
  photos: { id: number; description: string; url: string }[];
  parameters: ThingParameter[];
  children: Row[];
  ancestors: { id: number; name: string }[];
  /** вещь из очереди — есть только на телефоне */
  local: PendingThing | null;
};

/** Страница вещи целиком, из локальной копии */
export const detailsFor = (
  source: { rows: Row[]; snapshot: Snapshot | null; pending: PendingThing[] },
  id: number,
): Details | null => {
  const thing = source.rows.find((r) => r.id === id);
  if (!thing) return null;

  const local = thing.local ? (source.pending.find((p) => p.localId === id) ?? null) : null;
  let photos: Details['photos'];
  let parameters: ThingParameter[];
  if (local) {
    photos = local.photos.map((photo, index) => ({
      id: -(index + 1),
      description: '',
      url: blobUrl(photo.blob),
    }));
    parameters = (local.input.parameters ?? []).map((p) => ({
      parameterId: 0,
      parameterName: p.name,
      valueId: 0,
      valueName: p.value,
    }));
  } else {
    const snapshot = source.snapshot ?? { photos: [], thingParameters: [] };
    photos = snapshot.photos
      .filter((p) => p.itemId === id)
      .map((p) => ({ id: p.id, description: p.description, url: photoUrl(p.fileName) }));
    parameters = snapshot.thingParameters
      .filter((p) => p.thingId === id)
      .map((p) => ({
        parameterId: p.parameterId,
        parameterName: p.parameterName,
        valueId: p.valueId,
        valueName: p.valueName,
      }))
      .sort((a, b) => a.parameterName.localeCompare(b.parameterName, 'ru'));
  }

  const children = source.rows.filter((r) => r.storedIn === id).sort(byName);

  // цепочка контейнеров от самого внешнего к непосредственному родителю
  const ancestors: Details['ancestors'] = [];
  const seen = new Set<number>([id]);
  let current = thing.storedIn;
  while (current !== null && !seen.has(current)) {
    seen.add(current);
    const parent = source.rows.find((r) => r.id === current);
    if (!parent) break;
    ancestors.push({ id: parent.id, name: parent.name });
    current = parent.storedIn;
  }
  ancestors.reverse();

  return { thing, photos, parameters, children, ancestors, local };
};

export const emptyParameters = EMPTY_PARAMETERS;
export const emptyRows = EMPTY_ROWS;
export const emptyThingParameters = EMPTY_PARAMS;
