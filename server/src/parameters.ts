import { Router, type Request, type Response } from 'express';
import { all, get, lastInsertRowid, run } from './db.js';
import { badRequest, conflict, notFound } from './errors.js';

type ParameterRow = { id: number; name: string };
type ValueRow = { id: number; parameter_id: number; name: string };

export type ParameterDto = {
  id: number;
  name: string;
  values: { id: number; name: string }[];
};

export type ThingParameterDto = {
  parameterId: number;
  parameterName: string;
  valueId: number;
  valueName: string;
};

const parseId = (value: string): number => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('Некорректный id');
  return id;
};

// Поиск без учёта регистра делаем в JS: LOWER/NOCASE в SQLite не умеют кириллицу.
// Сначала точное совпадение (обычный случай), затем полный перебор — словарь маленький.
const findParameterId = (name: string): number | undefined => {
  const exact = get<{ id: number }>('SELECT id FROM parameters WHERE name = ?', name);
  if (exact) return exact.id;
  const lower = name.toLocaleLowerCase();
  return all<ParameterRow>('SELECT id, name FROM parameters')
    .find((p) => p.name.toLocaleLowerCase() === lower)?.id;
};

const findValueId = (parameterId: number, name: string): number | undefined => {
  const exact = get<{ id: number }>(
    'SELECT id FROM parameter_values WHERE parameter_id = ? AND name = ?',
    parameterId,
    name,
  );
  if (exact) return exact.id;
  const lower = name.toLocaleLowerCase();
  return all<{ id: number; name: string }>(
    'SELECT id, name FROM parameter_values WHERE parameter_id = ?',
    parameterId,
  ).find((v) => v.name.toLocaleLowerCase() === lower)?.id;
};

const getOrCreateParameterId = (name: string): number => {
  const existing = findParameterId(name);
  if (existing) return existing;
  run('INSERT INTO parameters (name) VALUES (?)', name);
  return lastInsertRowid();
};

const getOrCreateValueId = (parameterId: number, name: string): number => {
  const existing = findValueId(parameterId, name);
  if (existing) return existing;
  run('INSERT INTO parameter_values (parameter_id, name) VALUES (?, ?)', parameterId, name);
  return lastInsertRowid();
};

export const parametersApi = Router();

// Словарь: все параметры со своими значениями (сортировка в JS — та же причина с кириллицей)
export const listParameters = (): ParameterDto[] => {
  const params = all<ParameterRow>('SELECT id, name FROM parameters');
  const values = all<ValueRow>('SELECT id, parameter_id, name FROM parameter_values');

  const byParameter = new Map<number, { id: number; name: string }[]>();
  for (const value of values) {
    const list = byParameter.get(value.parameter_id) ?? [];
    list.push({ id: value.id, name: value.name });
    byParameter.set(value.parameter_id, list);
  }

  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'ru');
  return params
    .map((p): ParameterDto => ({ id: p.id, name: p.name, values: (byParameter.get(p.id) ?? []).sort(byName) }))
    .sort(byName);
};

parametersApi.get('/parameters', (_req: Request, res: Response) => {
  res.json(listParameters());
});

// Назначить вещи параметр со значением; параметр и значение находятся по имени
// (без учёта регистра) или создаются
export const attachParameter = (
  thingId: number,
  name: unknown,
  value: unknown,
): ThingParameterDto => {
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw badRequest('Укажите название параметра');
  }
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw badRequest('Укажите значение параметра');
  }
  const parameterName = name.trim();
  const valueName = value.trim();

  const parameterId = getOrCreateParameterId(parameterName);
  const taken = get<{ value_id: number }>(
    'SELECT value_id FROM thing_parameters WHERE thing_id = ? AND parameter_id = ?',
    thingId,
    parameterId,
  );
  if (taken) throw conflict('У вещи уже есть значение этого параметра');

  const valueId = getOrCreateValueId(parameterId, valueName);
  run('INSERT INTO thing_parameters (thing_id, parameter_id, value_id) VALUES (?, ?, ?)', thingId, parameterId, valueId);
  return { parameterId, parameterName, valueId, valueName };
};

parametersApi.post('/things/:id/parameters', (req: Request, res: Response) => {
  const thingId = parseId(req.params.id as string);
  if (!get<{ id: number }>('SELECT id FROM things WHERE id = ?', thingId)) {
    throw notFound('Вещь не найдена');
  }

  const { name, value } = req.body as Record<string, unknown>;
  res.status(201).json(attachParameter(thingId, name, value));
});

// Снять параметр с вещи; словарь (parameters/parameter_values) не трогаем
parametersApi.delete('/things/:id/parameters/:parameterId', (req: Request, res: Response) => {
  const thingId = parseId(req.params.id as string);
  const parameterId = parseId(req.params.parameterId as string);
  if (!get<{ id: number }>('SELECT id FROM things WHERE id = ?', thingId)) {
    throw notFound('Вещь не найдена');
  }

  const changes = run(
    'DELETE FROM thing_parameters WHERE thing_id = ? AND parameter_id = ?',
    thingId,
    parameterId,
  );
  if (changes === 0) throw notFound('Параметр не найден у вещи');
  res.status(204).end();
});
