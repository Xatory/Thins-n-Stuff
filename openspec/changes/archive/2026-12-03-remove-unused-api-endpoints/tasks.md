# Tasks

## 1. Сервер: убрать эндпоинты без вызовов

- [x] 1.1 В `server/src/things.ts` удалить обработчики `GET /api/things` (список) и `GET /api/things/:id` вместе с кодом, который нужен только им (сбор цепочки контейнеров); проверка на стенде (`DATA_DIR=/tmp/…`, `PORT=3999`): оба адреса отвечают `404` `{ "error": "Метод не найден" }`
- [x] 1.2 В `server/src/parameters.ts` удалить обработчик `GET /api/parameters` (функция словаря остаётся — она нужна снимку); проверка: `GET /api/parameters` отвечает `404` «Метод не найден», а `parameters` в `GET /api/snapshot` по-прежнему заполнен и отсортирован

## 2. Снимок и документация

- [x] 2.1 Проверить, что `GET /api/snapshot` остаётся полным источником данных: вещи с агрегатами (`storedInName`, `childCount`, `photoCount`, `cover`), фото, словарь, привязки; проверка: создать контейнер, вещь в нём и фото — в снимке у контейнера `childCount` = 1, у вещи `storedInName` = название контейнера и `cover` = имя файла
- [x] 2.2 Обновить README: убрать из таблицы API три эндпоинта, отметить снимок как единственный способ чтения, замечание о поиске перенести на сторону интерфейса; проверка: `grep` не находит в README `GET /api/things?`, `GET /api/things/:id`, `GET /api/parameters`
- [x] 2.3 Поправить комментарий в `ui/src/shared/sync/selectors.ts`, ссылающийся на серверный список; проверка: `npm run lint` и `npm run build -w ui` без ошибок, в `ui/src` не осталось упоминаний `GET /api/things` и `/api/parameters`

## 3. Общая проверка

- [x] 3.1 `npm run typecheck -w server` без ошибок; запись, изменение и удаление вещей, загрузка фото, привязка параметров работают как раньше (регрессия на стенде); `openspec validate remove-unused-api-endpoints --strict` и `openspec validate --specs --strict` проходят

## Workflow follow-up

- Archive после проверки: `openspec archive remove-unused-api-endpoints -y`.
- Коммит в master, пуш в `origin` и `github`, пересборка контейнера.
