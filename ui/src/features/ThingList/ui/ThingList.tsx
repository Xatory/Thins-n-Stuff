import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import {
  filterRows,
  useOnline,
  useParamKeys,
  useParameters,
  usePending,
  useReady,
  useRows,
  useSnapshot,
  type Row,
} from '../../../shared/sync'
import { Table, type Column } from '../../../shared/ui'
import classes from './styles.module.scss'

type ContainerFilter = 'all' | 'root' | number
type SortMode = 'new' | 'old' | 'name'

const byName = (a: Row, b: Row) => a.name.localeCompare(b.name, 'ru')

const Cover = ({ row, className }: { row: Row; className?: string }) =>
  row.coverUrl
    ? <img className={className} src={row.coverUrl} alt="" loading="lazy" />
    : <div className={`${className} ${classes.placeholder}`}>{row.isContainer ? '📦' : ''}</div>;

// Список строится из локальной копии (вещи с сервера + очередь телефона):
// открывается мгновенно и без связи, фильтры и сортировка — те же, что были на сервере
export const ThingList = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  // ?local=1 — только то, что пока есть лишь на телефоне (сюда ведёт плашка под шапкой)
  const localOnly = searchParams.get('local') === '1'

  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [container, setContainer] = useState<ContainerFilter>('all')
  const [containersOnly, setContainersOnly] = useState(false)
  const [sort, setSort] = useState<SortMode>('new')
  const [showParams, setShowParams] = useState(false)
  // parameterId → выбранные valueId; значения одного параметра — ИЛИ, разные параметры — И
  const [selectedParams, setSelectedParams] = useState<Record<number, number[]>>({})

  const ready = useReady()
  const snapshot = useSnapshot()
  const online = useOnline()
  const rows = useRows()
  const paramKeys = useParamKeys()
  const parameters = useParameters()
  const pending = usePending()

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 300)
    return () => clearTimeout(t)
  }, [search]);

  const waiting = pending.filter((item) => item.remoteId === null).length

  const containers = rows.filter((row) => row.isContainer).sort(byName)

  const columns = useMemo<Column<Row>[]>(() => [
    {
      title: '',
      width: 64,
      render: ({ row }) => <Cover row={row} className={classes.thumb} />,
    },
    {
      key: 'name',
      title: 'Название',
      render: ({ row }) => (
        <span className={classes.nameCell}>
          <Link className={classes.nameLink} to={`/things/${row.id}`}>{row.name}</Link>
          {row.local && <span className={classes.badgeLocal}>на телефоне</span>}
          {row.isContainer && <span className={classes.badge}>контейнер</span>}
        </span>
      ),
    },
    {
      title: 'Где лежит',
      render: ({ row }) => (row.storedInName ? `в «${row.storedInName}»` : '—'),
    },
    {
      title: 'Внутри',
      width: 80,
      render: ({ row }) => (row.isContainer ? String(row.childCount) : '—'),
    },
    {
      title: 'Фото',
      width: 70,
      render: ({ row }) => String(row.photoCount),
    },
  ], [])

  // всё из очереди отправилось или убрано — выходим из списка «с телефона»
  if (localOnly && waiting === 0) return <Navigate to="/" replace />

  const paramKey = Object.entries(selectedParams)
    .filter(([, values]) => values.length > 0)
    .map(([parameterId, values]) => `${parameterId}:${values.join(',')}`)
    .join('&')
  const activeParamCount = Object.values(selectedParams).reduce((n, values) => n + values.length, 0)

  const toggleParamValue = (parameterId: number, valueId: number) => {
    setSelectedParams((prev) => {
      const current = prev[parameterId] ?? []
      const next = current.includes(valueId)
        ? current.filter((id) => id !== valueId)
        : [...current, valueId]
      const copy = { ...prev }
      if (next.length) copy[parameterId] = next
      else delete copy[parameterId]
      return copy
    })
  }

  const things = filterRows(rows, paramKeys, {
    search: debounced,
    storedIn: container === 'all' ? undefined : container,
    containersOnly,
    sort,
    params: paramKey || undefined,
    localOnly,
  })

  // локальной копии ещё нет (первый запуск на устройстве): ждём сервер или сообщаем, что связи нет
  const loading = !ready || (snapshot === null && online !== false)
  const hasSnapshot = snapshot !== null
  const filtered = debounced !== '' || container !== 'all' || containersOnly || activeParamCount > 0 || localOnly

  return (
    <div>
      <div className={classes.toolbar}>
        <input
          className={`${classes.search} input`}
          placeholder="Поиск по названию и описанию…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          type="search"
        />
        <select
          className="input"
          value={container === 'all' || container === 'root' ? container : String(container)}
          onChange={(e) => setContainer(e.target.value === 'all' || e.target.value === 'root' ? e.target.value : Number(e.target.value))}
        >
          <option value="all">Все места</option>
          <option value="root">Без контейнера</option>
          {containers.map((c) => <option key={c.id} value={c.id}>{c.local ? `⇡ ${c.name}` : c.name}</option>)}
        </select>
        <label className={classes.checkbox}>
          <input
            type="checkbox"
            checked={containersOnly}
            onChange={(e) => setContainersOnly(e.target.checked)}
          />
          только контейнеры
        </label>
        <select className="input" value={sort} onChange={(e) => setSort(e.target.value as SortMode)}>
          <option value="new">Сначала новые</option>
          <option value="old">Сначала старые</option>
          <option value="name">По названию</option>
        </select>
        <button
          className={`button ${activeParamCount ? '' : 'buttonGhost'}`}
          onClick={() => setShowParams((v) => !v)}
        >
          Параметры{activeParamCount > 0 ? `: ${activeParamCount}` : ''}
        </button>
        {waiting > 0 && (
          <button
            className={`button ${localOnly ? '' : 'buttonGhost'}`}
            title="Вещи, созданные на телефоне и ещё не отправленные на сервер"
            onClick={() => setSearchParams(localOnly ? {} : { local: '1' }, { replace: true })}
          >
            На телефоне: {waiting}
          </button>
        )}
      </div>

      {showParams && (
        <div className={classes.paramPanel}>
          {parameters.length === 0 && (
            <div className={classes.paramEmpty}>
              Параметров пока нет — добавьте их на странице любой вещи
            </div>
          )}
          {parameters.map((parameter) => (
            <div key={parameter.id} className={classes.paramRow}>
              <span className={classes.paramLabel}>{parameter.name}</span>
              <div className={classes.paramValues}>
                {parameter.values.map((value) => {
                  const active = (selectedParams[parameter.id] ?? []).includes(value.id)
                  return (
                    <button
                      key={value.id}
                      className={active ? classes.paramValueActive : classes.paramValue}
                      onClick={() => toggleParamValue(parameter.id, value.id)}
                    >{value.name}</button>
                  )
                })}
              </div>
            </div>
          ))}
          {activeParamCount > 0 && (
            <button className="button buttonGhost" onClick={() => setSelectedParams({})}>
              Сбросить фильтры
            </button>
          )}
        </div>
      )}

      {loading && <div className={classes.status}>Загрузка…</div>}

      {!loading && !hasSnapshot && (
        <div className={classes.error}>
          Нет связи с сервером, а локальной копии на этом устройстве ещё нет. Откройте приложение, когда сервер доступен.
        </div>
      )}

      {hasSnapshot && things.length === 0 && (
        <div className={classes.status}>
          {!filtered
            ? 'Здесь пока пусто. Добавьте первую вещь кнопкой «＋ Добавить».'
            : localOnly
              ? 'Среди вещей на телефоне ничего не нашлось — попробуйте изменить фильтры'
              : 'Ничего не найдено — попробуйте изменить фильтры'}
        </div>
      )}

      {hasSnapshot && things.length > 0 && (
        <>
          <div className={classes.tableWrap}>
            <Table columns={columns} rows={things} />
          </div>
          <div className={classes.mobileList}>
            {things.map((thing) => (
              <Link key={thing.id} to={`/things/${thing.id}`} className={classes.mobileRow}>
                <Cover row={thing} className={classes.thumb} />
                <span className={classes.mobileInfo}>
                  <span className={classes.mobileName}>
                    {thing.name}
                    {thing.local && <span className={classes.badgeLocal}>на телефоне</span>}
                    {thing.isContainer && <span className={classes.badge}>контейнер</span>}
                  </span>
                  <span className={classes.mobileSub}>
                    {thing.storedInName ? `в «${thing.storedInName}»` : 'не в контейнере'}
                  </span>
                </span>
                <span className={classes.chevron}>›</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
