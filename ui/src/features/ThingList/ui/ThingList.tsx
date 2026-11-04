import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, photoUrl, type Parameter, type Thing } from '../../../shared/api'
import { Table, type Column } from '../../../shared/ui'
import classes from './styles.module.scss'

type ContainerFilter = 'all' | 'root' | number
type SortMode = 'new' | 'old' | 'name'

const Cover = ({ thing, className }: { thing: Thing; className?: string }) =>
  thing.cover
    ? <img className={className} src={photoUrl(thing.cover)} alt="" loading="lazy" />
    : <div className={`${className} ${classes.placeholder}`}>{thing.isContainer ? '📦' : ''}</div>;

export const ThingList = () => {
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [container, setContainer] = useState<ContainerFilter>('all')
  const [containersOnly, setContainersOnly] = useState(false)
  const [sort, setSort] = useState<SortMode>('new')
  const [containers, setContainers] = useState<Thing[]>([])
  const [parameters, setParameters] = useState<Parameter[]>([])
  const [showParams, setShowParams] = useState(false)
  // parameterId → выбранные valueId; значения одного параметра — ИЛИ, разные параметры — И
  const [selectedParams, setSelectedParams] = useState<Record<number, number[]>>({})
  // результат привязан к ключу запроса: пока ключи не совпали — идёт загрузка
  const [result, setResult] = useState<{ key: string; things: Thing[]; error: string | null } | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 300)
    return () => clearTimeout(t)
  }, [search]);

  // список контейнеров для фильтра
  useEffect(() => {
    api.listThings({ container: 'only', sort: 'name' })
      .then(setContainers)
      .catch(() => setContainers([]))
  }, [])

  // словарь параметров для фильтра
  useEffect(() => {
    api.listParameters()
      .then(setParameters)
      .catch(() => setParameters([]))
  }, [])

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

  const queryKey = JSON.stringify([debounced, container, containersOnly, sort, paramKey])

  useEffect(() => {
    let cancelled = false
    api.listThings({
      search: debounced || undefined,
      storedIn: container === 'all' ? undefined : container,
      container: containersOnly ? 'only' : 'all',
      sort: sort === 'name' ? 'name' : 'id',
      order: sort === 'new' ? 'desc' : 'asc',
      p: paramKey ? paramKey.split('&') : undefined,
    })
      .then((rows) => {
        if (!cancelled) setResult({ key: queryKey, things: rows, error: null })
      })
      .catch((e: Error) => {
        if (!cancelled) setResult({ key: queryKey, things: [], error: e.message })
      })
    return () => {
      cancelled = true
    }
  }, [queryKey, debounced, container, containersOnly, sort, paramKey])

  const ready = result?.key === queryKey
  const things = ready && result ? result.things : []
  const error = ready && result ? result.error : null
  const loading = !ready
  const isEmpty = !loading && !error && things.length === 0

  const columns = useMemo<Column<Thing>[]>(() => [
    {
      title: '',
      width: 64,
      render: ({ row }) => <Cover thing={row} className={classes.thumb} />,
    },
    {
      key: 'name',
      title: 'Название',
      render: ({ row }) => (
        <span className={classes.nameCell}>
          <Link className={classes.nameLink} to={`/things/${row.id}`}>{row.name}</Link>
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
          {containers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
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
      {error && <div className={classes.error}>{error}</div>}

      {isEmpty && (
        <div className={classes.status}>
          {debounced || container !== 'all' || containersOnly || activeParamCount > 0
            ? 'Ничего не найдено — попробуйте изменить фильтры'
            : 'Здесь пока пусто. Добавьте первую вещь кнопкой «＋ Добавить».'}
        </div>
      )}

      {!loading && !error && things.length > 0 && (
        <>
          <div className={classes.tableWrap}>
            <Table columns={columns} rows={things} />
          </div>
          <div className={classes.mobileList}>
            {things.map((thing) => (
              <Link key={thing.id} to={`/things/${thing.id}`} className={classes.mobileRow}>
                <Cover thing={thing} className={classes.thumb} />
                <span className={classes.mobileInfo}>
                  <span className={classes.mobileName}>
                    {thing.name}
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
