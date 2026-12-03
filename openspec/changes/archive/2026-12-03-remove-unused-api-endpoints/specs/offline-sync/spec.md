# Spec Delta

## MODIFIED Requirements

### Requirement: Снимок данных

Сервер SHALL отдавать по `GET /api/snapshot` полный снимок данных для локальной копии — `{ things, photos, parameters, thingParameters }`: все вещи с агрегатами, описания фото (без самих файлов), словарь параметров и привязки параметров к вещам. Снимок SHALL оставаться единственным способом чтения данных.

#### Scenario: Полный снимок
- **WHEN** запрошен `GET /api/snapshot`
- **THEN** ответ `200`; `things` — все вещи, каждая с полями и агрегатами как в ответах создания и изменения, `photos` — `{ id, itemId, fileName, description }`, `parameters` — словарь, `thingParameters` — `{ thingId, parameterId, parameterName, valueId, valueName }`

#### Scenario: Пустая база
- **WHEN** в базе нет данных
- **THEN** ответ `200` с четырьмя пустыми массивами

#### Scenario: Других способов чтения нет
- **WHEN** запрошены списки или справочники отдельными эндпоинтами (`GET /api/things`, `GET /api/things/<id>`, `GET /api/parameters`)
- **THEN** ответ `404` с `{ "error": "Метод не найден" }`
