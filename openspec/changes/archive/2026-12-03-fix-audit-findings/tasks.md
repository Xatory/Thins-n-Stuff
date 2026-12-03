# Tasks

## 1. Ошибки клиента вместо 500

- [x] 1.1 В `server/src/index.ts` после `express.json` подставлять пустой объект в `req.body`, когда парсер тело не разбирал; проверка на стенде (`DATA_DIR=/tmp/…`, `PORT=3999`): `POST /api/things` без тела и без `content-type` отвечает `400` «Укажите название», `PATCH /api/things/<id>` без тела — `200`
- [x] 1.2 В обработчике ошибок `server/src/index.ts` считать ошибкой клиента всё, что body-parser пометил статусом 4xx (статус сохраняется), и лимиты multer `LIMIT_*` (`400`): известным видам — свой русский текст (`entity.parse.failed` → «Некорректное тело запроса», `entity.too.large` → `413` «Тело запроса слишком большое», `LIMIT_FILE_SIZE` → «Файл слишком большой»), остальным — «Некорректный запрос»; проверка: curl с битым JSON, JSON больше 1 МБ, неподдерживаемой кодировкой и файлом больше 15 МБ отвечает `400`/`413`/`415`/`400` с этими текстами, в логе сервера нет стектрейса

## 2. Привязки параметров при удалении вещи

- [x] 2.1 В `DELETE /api/things/:id` (`server/src/things.ts`) удалять `thing_parameters` вещи одной транзакцией с записями фото и самой вещью; проверка: создать вещь с параметром, удалить — в `GET /api/snapshot` нет `thingParameters` с её id
- [x] 2.2 При старте сервера (`server/src/db.ts`) удалять привязки параметров, чьей вещи уже нет; проверка: вставить в базу остановленного стенда запись-сироту, запустить сервер — записи нет, действующие привязки на месте

## 3. Мёртвый код API-клиента

- [x] 3.1 Убрать из `ui/src/shared/api` методы `listThings`, `getThing`, `listParameters` и типы `ListParams`, `ThingDetails`; проверка: `npm run lint` и `npm run build -w ui` без ошибок

## 4. Общая проверка

- [x] 4.1 `npm run typecheck -w server` без ошибок; `openspec validate fix-audit-findings --strict` и `openspec validate --specs --strict` проходят

## Workflow follow-up

- Archive после проверки: `openspec archive fix-audit-findings`.
- Коммит и push.
