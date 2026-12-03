import { Router, type Request, type Response } from 'express';
import { all } from './db.js';
import { LIST_SELECT, toDto, type ListRow, type ThingDto } from './things.js';
import { listParameters, type ParameterDto } from './parameters.js';

export type SnapshotDto = {
  things: ThingDto[];
  photos: { id: number; itemId: number; fileName: string; description: string }[];
  parameters: ParameterDto[];
  thingParameters: {
    thingId: number;
    parameterId: number;
    parameterName: string;
    valueId: number;
    valueName: string;
  }[];
};

export const snapshotApi = Router();

// Полный снимок данных для локальной копии на клиенте (работа без сервера):
// всё, кроме самих файлов фото — они кэшируются браузером по мере просмотра
snapshotApi.get('/snapshot', (_req: Request, res: Response) => {
  const things = all<ListRow>(LIST_SELECT).map(toDto);
  const photos = all<{ id: number; item_id: number; file_name: string; description: string }>(
    'SELECT id, item_id, file_name, description FROM photos ORDER BY id',
  ).map((p) => ({
    id: p.id,
    itemId: p.item_id,
    fileName: p.file_name,
    description: p.description ?? '',
  }));
  const parameters = listParameters();
  const thingParameters = all<{
    thing_id: number;
    parameter_id: number;
    parameter_name: string;
    value_id: number;
    value_name: string;
  }>(
    `SELECT tp.thing_id, tp.parameter_id, p.name AS parameter_name, tp.value_id, pv.name AS value_name
     FROM thing_parameters tp
     JOIN parameters p ON p.id = tp.parameter_id
     JOIN parameter_values pv ON pv.id = tp.value_id`,
  ).map((row) => ({
    thingId: row.thing_id,
    parameterId: row.parameter_id,
    parameterName: row.parameter_name,
    valueId: row.value_id,
    valueName: row.value_name,
  }));
  res.json({ things, photos, parameters, thingParameters });
});
