import { Router, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import { writeFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { get, photosDir, run } from './db.js';
import { badRequest, notFound } from './errors.js';

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/heic': 'heic',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

const getPhotoRow = (id: number) => {
  const row = get<{ id: number; item_id: number; file_name: string; description: string }>(
    'SELECT id, item_id, file_name, description FROM photos WHERE id = ?',
    id,
  );
  if (!row) throw notFound('Фото не найдено');
  return row;
};

export const photosApi = Router();

photosApi.post('/things/:id/photos', upload.single('photo'), (req: Request, res: Response) => {
  const thingId = Number(req.params.id);
  if (!Number.isInteger(thingId) || thingId <= 0) throw badRequest('Некорректный id');

  const thing = get<{ id: number }>('SELECT id FROM things WHERE id = ?', thingId);
  if (!thing) throw notFound('Вещь не найдена');

  const file = req.file;
  if (!file) throw badRequest('Файл не передан');
  const ext = EXT_BY_MIME[file.mimetype];
  if (!ext) throw badRequest(`Тип файла не поддерживается: ${file.mimetype}`);

  const fileName = `${randomUUID()}.${ext}`;
  writeFileSync(path.join(photosDir, fileName), file.buffer);

  run(
    'INSERT INTO photos (item_id, file_name, description) VALUES (?, ?, ?)',
    thingId,
    fileName,
    typeof req.body.description === 'string' ? req.body.description : '',
  );
  const id = Number(
    get<{ id: number | bigint }>('SELECT last_insert_rowid() AS id')?.id,
  );

  res.status(201).json({ id, itemId: thingId, fileName, description: req.body.description ?? '' });
});

photosApi.delete('/photos/:id', (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('Некорректный id');

  const photo = getPhotoRow(id);
  run('DELETE FROM photos WHERE id = ?', id);
  try {
    unlinkSync(path.join(photosDir, photo.file_name));
  } catch {
    // файл уже отсутствует — не критично
  }

  res.status(204).end();
});
