import { Router, type Request, type Response } from 'express';
import { unlinkSync } from 'node:fs';
import path from 'node:path';
import { all, db, get, lastInsertRowid, photosDir, run } from './db.js';
import { badRequest, conflict, notFound } from './errors.js';
import { attachParameter } from './parameters.js';

type ThingRow = {
  id: number;
  name: string;
  description: string | null;
  stored_in: number | null;
  is_container: number;
};

export type ThingDto = {
  id: number;
  name: string;
  description: string;
  storedIn: number | null;
  storedInName: string | null;
  isContainer: boolean;
  childCount: number;
  photoCount: number;
  cover: string | null;
};

export type ListRow = ThingRow & {
  stored_in_name: string | null;
  child_count: number | bigint;
  photo_count: number | bigint;
  cover: string | null;
};

export const LIST_SELECT = `
  SELECT
    t.id, t.name, t.description, t.stored_in, t.is_container,
    c.name AS stored_in_name,
    (SELECT COUNT(*) FROM things ch WHERE ch.stored_in = t.id) AS child_count,
    (SELECT COUNT(*) FROM photos p WHERE p.item_id = t.id) AS photo_count,
    (SELECT p.file_name FROM photos p WHERE p.item_id = t.id ORDER BY p.id LIMIT 1) AS cover
  FROM things t
  LEFT JOIN things c ON c.id = t.stored_in
`;

export const toDto = (row: ListRow): ThingDto => ({
  id: row.id,
  name: row.name,
  description: row.description ?? '',
  storedIn: row.stored_in,
  storedInName: row.stored_in_name,
  isContainer: row.is_container === 1,
  childCount: Number(row.child_count),
  photoCount: Number(row.photo_count),
  cover: row.cover,
});

const getThingRow = (id: number): ThingRow => {
  const row = get<ThingRow>('SELECT id, name, description, stored_in, is_container FROM things WHERE id = ?', id);
  if (!row) throw notFound('Вещь не найдена');
  return row;
};

const getThingDto = (id: number): ThingDto => {
  const row = get<ListRow>(`${LIST_SELECT} WHERE t.id = ?`, id);
  if (!row) throw notFound('Вещь не найдена');
  return toDto(row);
};

/** Цепочка контейнеров от самого внешнего к непосредственному родителю. */
const getAncestors = (id: number): { id: number; name: string }[] => {
  const chain: { id: number; name: string }[] = [];
  const seen = new Set<number>([id]);
  let current = getThingRow(id).stored_in;
  while (current != null && !seen.has(current)) {
    seen.add(current);
    const parent = get<ThingRow>('SELECT id, name, stored_in FROM things WHERE id = ?', current);
    if (!parent) break;
    chain.push({ id: parent.id, name: parent.name });
    current = parent.stored_in;
  }
  return chain.reverse();
};

/** Можно ли положить thingId в targetId: цель существует, контейнер, цикла нет. */
const assertCanBeStoredIn = (thingId: number, targetId: number) => {
  const target = get<ThingRow>('SELECT id, name, is_container FROM things WHERE id = ?', targetId);
  if (!target) throw badRequest('Указанный контейнер не существует');
  if (target.is_container !== 1) throw badRequest(`«${target.name}» — не контейнер`);
  if (targetId === thingId) throw badRequest('Вещь не может храниться сама в себе');
  // поднимаемся от цели вверх: если встретим thingId, цель лежит внутри вещи — цикл
  const seen = new Set<number>();
  let current: number | null = targetId;
  while (current != null && !seen.has(current)) {
    seen.add(current);
    if (current === thingId) throw badRequest('Нельзя положить контейнер сам в себя (цикл)');
    const row: ThingRow | undefined = get<ThingRow>('SELECT stored_in FROM things WHERE id = ?', current);
    if (!row) break;
    current = row.stored_in;
  }
};

const childCount = (id: number): number => {
  const row = get<{ n: number | bigint }>('SELECT COUNT(*) AS n FROM things WHERE stored_in = ?', id);
  return Number(row?.n ?? 0);
};

const parseId = (value: string): number => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('Некорректный id');
  return id;
};

const parseBodyId = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw badRequest('Некорректный идентификатор контейнера');
  }
  return value;
};

const removePhotoFiles = (fileNames: string[]) => {
  for (const fileName of fileNames) {
    try {
      unlinkSync(path.join(photosDir, fileName));
    } catch {
      // файл уже отсутствует — не критично
    }
  }
};

export const thingsRouter = Router();

// Список: фильтры storedIn/container — в SQL, поиск и сортировка — в JS
// (SQLite LIKE нечувствителен к регистру только для ASCII, кириллицу ищем сами)
thingsRouter.get('/', (req: Request, res: Response) => {
  const conditions: string[] = [];
  const params: (null | number)[] = [];

  const { storedIn, container, search, sort, order } = req.query as Record<string, string | undefined>;

  if (storedIn === 'root') {
    conditions.push('t.stored_in IS NULL');
  } else if (storedIn !== undefined && storedIn !== '') {
    conditions.push('t.stored_in = ?');
    params.push(parseId(storedIn));
  }
  if (container === 'only') {
    conditions.push('t.is_container = 1');
  }

  // фильтр по параметрам: повторяющиеся query-параметры p=<paramId>:<valueId>[,<valueId>…]
  // значения одного параметра — ИЛИ, разные параметры — И
  const pRaw = (req.query as Record<string, string | string[] | undefined>).p;
  const pEntries = pRaw === undefined ? [] : Array.isArray(pRaw) ? pRaw : [pRaw];
  for (const entry of pEntries) {
    const [paramPart, valuesPart, ...rest] = entry.split(':');
    if (!paramPart || !valuesPart || rest.length > 0) {
      throw badRequest('Некорректный фильтр параметров');
    }
    const paramId = parseId(paramPart);
    const valueIds = valuesPart.split(',').map((v) => parseId(v));
    conditions.push(
      `EXISTS (
        SELECT 1 FROM thing_parameters tp
        WHERE tp.thing_id = t.id AND tp.parameter_id = ? AND tp.value_id IN (${valueIds.map(() => '?').join(',')})
      )`,
    );
    params.push(paramId, ...valueIds);
  }

  const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
  const rows = all<ListRow>(LIST_SELECT + where, ...params);

  let result = rows.map(toDto);
  if (search) {
    const q = search.trim().toLowerCase();
    if (q) {
      result = result.filter(
        (t) => t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q),
      );
    }
  }

  const cmp = sort === 'name'
    ? (a: ThingDto, b: ThingDto) => a.name.localeCompare(b.name, 'ru')
    : (a: ThingDto, b: ThingDto) => a.id - b.id;
  result.sort(order === 'desc' ? (a, b) => cmp(b, a) : cmp);

  res.json(result);
});

thingsRouter.post('/', (req: Request, res: Response) => {
  const { name, description, isContainer, storedIn, parameters, clientId } = req.body as Record<string, unknown>;

  if (typeof name !== 'string' || name.trim().length === 0) {
    throw badRequest('Укажите название');
  }
  // clientId — идемпотентность для офлайн-очереди клиента: если ответ на первый POST
  // потерялся (телефон вышел из сети), повторная отправка вернёт уже созданную вещь
  let clientKey: string | null = null;
  if (clientId !== undefined) {
    if (typeof clientId !== 'string' || clientId.length === 0 || clientId.length > 64) {
      throw badRequest('Некорректный clientId');
    }
    const existing = get<ListRow>(`${LIST_SELECT} WHERE t.client_id = ?`, clientId);
    if (existing) {
      res.json(toDto(existing));
      return;
    }
    clientKey = clientId;
  }
  const storedInId = parseBodyId(storedIn);
  if (storedInId != null) {
    const target = get<ThingRow>('SELECT id, is_container FROM things WHERE id = ?', storedInId);
    if (!target) throw badRequest('Указанный контейнер не существует');
    if (target.is_container !== 1) throw badRequest('Выбранная вещь — не контейнер');
  }
  if (parameters !== undefined && !Array.isArray(parameters)) {
    throw badRequest('parameters должно быть массивом');
  }
  const paramList = (parameters as unknown[] | undefined)?.map((p) => {
    if (!p || typeof p !== 'object' || !('name' in p) || !('value' in p)) {
      throw badRequest('Каждый параметр должен быть { name, value }');
    }
    return p as { name: unknown; value: unknown };
  }) ?? [];

  // вещь и параметры — одной транзакцией: частично созданную вещь не оставляем
  db.exec('BEGIN');
  try {
    run(
      'INSERT INTO things (name, description, stored_in, is_container, client_id) VALUES (?, ?, ?, ?, ?)',
      name.trim(),
      typeof description === 'string' ? description : '',
      storedInId,
      isContainer === true ? 1 : 0,
      clientKey,
    );
    const thingId = lastInsertRowid();
    for (const p of paramList) {
      attachParameter(thingId, p.name, p.value);
    }
    db.exec('COMMIT');
    res.status(201).json(getThingDto(thingId));
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

thingsRouter.get('/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id as string);
  const thing = getThingDto(id);
  const photos = all<{ id: number; item_id: number; file_name: string; description: string }>(
    'SELECT id, item_id, file_name, description FROM photos WHERE item_id = ? ORDER BY id',
    id,
  ).map((p) => ({
    id: p.id,
    itemId: p.item_id,
    fileName: p.file_name,
    description: p.description ?? '',
  }));
  const parameters = all<{
    parameter_id: number;
    parameter_name: string;
    value_id: number;
    value_name: string;
  }>(
    `SELECT tp.parameter_id, p.name AS parameter_name, tp.value_id, pv.name AS value_name
     FROM thing_parameters tp
     JOIN parameters p ON p.id = tp.parameter_id
     JOIN parameter_values pv ON pv.id = tp.value_id
     WHERE tp.thing_id = ?`,
    id,
  ).map((row) => ({
    parameterId: row.parameter_id,
    parameterName: row.parameter_name,
    valueId: row.value_id,
    valueName: row.value_name,
  }));
  // сортировка в JS — COLLATE NOCASE в SQLite не умеет кириллицу
  parameters.sort((a, b) => a.parameterName.localeCompare(b.parameterName, 'ru'));
  const children = all<ListRow>(
    `${LIST_SELECT} WHERE t.stored_in = ? ORDER BY t.name COLLATE NOCASE`,
    id,
  ).map(toDto);
  res.json({ thing, photos, parameters, children, ancestors: getAncestors(id) });
});

thingsRouter.patch('/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id as string);
  const current = getThingRow(id);
  const body = req.body as Record<string, unknown>;

  const sets: string[] = [];
  const params: (null | number | string)[] = [];

  if ('name' in body) {
    const { name } = body;
    if (typeof name !== 'string' || name.trim().length === 0) throw badRequest('Название не может быть пустым');
    sets.push('name = ?');
    params.push(name.trim());
  }
  if ('description' in body) {
    const { description } = body;
    if (typeof description !== 'string') throw badRequest('Описание должно быть строкой');
    sets.push('description = ?');
    params.push(description);
  }
  if ('storedIn' in body) {
    const storedInId = parseBodyId(body.storedIn);
    if (storedInId != null) {
      assertCanBeStoredIn(id, storedInId);
    }
    sets.push('stored_in = ?');
    params.push(storedInId);
  }
  if ('isContainer' in body) {
    const { isContainer } = body;
    if (typeof isContainer !== 'boolean') throw badRequest('isContainer должно быть boolean');
    if (current.is_container === 1 && !isContainer && childCount(id) > 0) {
      throw conflict('В контейнере лежат вещи — сначала перенесите или удалите их');
    }
    sets.push('is_container = ?');
    params.push(isContainer ? 1 : 0);
  }

  if (sets.length) {
    params.push(id);
    run(`UPDATE things SET ${sets.join(', ')} WHERE id = ?`, ...params);
  }
  res.json(getThingDto(id));
});

thingsRouter.delete('/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id as string);
  getThingRow(id);

  if (childCount(id) > 0) {
    throw conflict('Контейнер не пуст — сначала перенесите или удалите содержимое');
  }

  const photos = all<{ file_name: string }>('SELECT file_name FROM photos WHERE item_id = ?', id);
  // внешних ключей в схеме нет — записи фото и привязки параметров убираем сами,
  // одной транзакцией с вещью
  db.exec('BEGIN');
  try {
    run('DELETE FROM photos WHERE item_id = ?', id);
    run('DELETE FROM thing_parameters WHERE thing_id = ?', id);
    run('DELETE FROM things WHERE id = ?', id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  removePhotoFiles(photos.map((p) => p.file_name));

  res.status(204).end();
});
