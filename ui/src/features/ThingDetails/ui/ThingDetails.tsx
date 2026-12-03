import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { api, type ThingInput } from '../../../shared/api'
import { resizeImage } from '../../../shared/lib/resizeImage'
import {
  detailsFor,
  refresh,
  removePending,
  retryPending,
  useOnline,
  usePending,
  useReady,
  useRows,
  useSnapshot,
  useSyncedIds,
  type Details,
  type Row,
} from '../../../shared/sync'
import { InlineEdit } from './InlineEdit'
import { ParameterSection } from './ParameterSection'
import classes from './styles.module.scss'

const byName = (a: Row, b: Row) => a.name.localeCompare(b.name, 'ru')

// Страница вещи собирается из локальной копии, поэтому открывается и без связи.
// Менять можно только то, что уже на сервере, и только при связи с ним;
// вещь из очереди телефона можно убрать или повторить отправку
export const ThingDetails = () => {
  const { id } = useParams()
  const thingId = Number(id)
  const navigate = useNavigate()

  const ready = useReady()
  const online = useOnline()
  const rows = useRows()
  const snapshot = useSnapshot()
  const pending = usePending()
  const syncedIds = useSyncedIds()

  const [busy, setBusy] = useState(false)
  const [lightbox, setLightbox] = useState<Details['photos'][number] | null>(null)
  // id серверной вещи, для которой уже попробовали обновить копию (её там нет)
  const [refreshedFor, setRefreshedFor] = useState(0)

  const validId = Number.isInteger(thingId)
  const data = ready && validId ? detailsFor({ rows, snapshot, pending }, thingId) : null

  // вещи нет в копии, а она должна быть на сервере: копия могла устареть — обновляем
  const missingOnServer = ready && data === null && thingId > 0
  useEffect(() => {
    if (!missingOnServer) return
    let cancelled = false
    void refresh().then(() => {
      if (!cancelled) setRefreshedFor(thingId)
    })
    return () => {
      cancelled = true
    }
  }, [missingOnServer, thingId])

  // вещь только что ушла из очереди на сервер — открываем её серверную страницу
  const syncedTo = ready && data === null && thingId < 0 ? syncedIds[thingId] : undefined
  if (syncedTo) return <Navigate to={`/things/${syncedTo}`} replace />

  // нет в копии: локальную уже убрали, а серверная не появилась и после обновления (или связи нет)
  const notFound = data === null && ready && (
    !validId || thingId < 0 || online === false || refreshedFor === thingId
  )
  if (notFound) {
    return <div className={classes.error}>Вещь не найдена — <Link to="/">к списку</Link></div>
  }
  if (!data) {
    return <div className={classes.status}>Загрузка…</div>
  }

  const { thing, photos, parameters, children, ancestors, local } = data
  const readOnly = online !== true || local !== null
  // положить вещь с сервера можно только в контейнер, который тоже уже на сервере;
  // у вещи из очереди селектор только показывает — контейнер может быть оттуда же
  const containers = rows
    .filter((row) => row.isContainer && row.id !== thing.id && (local !== null || !row.local))
    .sort(byName)

  const patchThing = async (patch: Partial<ThingInput>) => {
    try {
      await api.updateThing(thing.id, patch)
    } catch (e) {
      alert((e as Error).message)
    }
    // при ошибке контролы возвращаются к серверным значениям сами — они рисуются из копии
  }

  const onAddPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    try {
      for (const file of Array.from(files)) {
        const blob = await resizeImage(file)
        await api.uploadPhoto(thing.id, blob)
      }
    } catch (e) {
      alert((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const onDeletePhoto = async (photo: Details['photos'][number]) => {
    if (!confirm('Удалить это фото?')) return
    try {
      await api.deletePhoto(photo.id)
      setLightbox(null)
    } catch (e) {
      alert((e as Error).message)
    }
  }

  const onDelete = async () => {
    if (!confirm(`Удалить «${thing.name}»?`)) return
    try {
      await api.deleteThing(thing.id)
      navigate('/')
    } catch (e) {
      alert((e as Error).message)
    }
  }

  const onRemoveLocal = async () => {
    if (!confirm(`Убрать «${thing.name}» с телефона, не отправляя на сервер?`)) return
    try {
      await removePending(thing.id)
      navigate('/')
    } catch (e) {
      alert((e as Error).message)
    }
  }

  return (
    <div>
      <nav className={classes.crumbs}>
        {ancestors.map((a) => (
          <span key={a.id} className={classes.crumb}>
            <Link to={`/things/${a.id}`}>{a.name}</Link> ›
          </span>
        ))}
        <span>{thing.name}</span>
      </nav>

      <div className={classes.titleRow}>
        <h1 className={classes.title}>
          <InlineEdit value={thing.name} onSave={(name) => patchThing({ name })} readOnly={readOnly} />
        </h1>
        {local && <span className={classes.badgeLocal}>на телефоне</span>}
        {thing.isContainer && <span className={classes.badge}>контейнер</span>}
      </div>

      <p className={classes.description}>
        <InlineEdit
          value={thing.description}
          multiline
          emptyText="Добавить описание…"
          onSave={(description) => patchThing({ description })}
          readOnly={readOnly}
        />
      </p>

      <div className={classes.meta}>
        <label className={classes.metaField}>
          Хранится в
          <select
            className={classes.metaSelect}
            value={thing.storedIn === null ? 'none' : String(thing.storedIn)}
            disabled={readOnly}
            onChange={(e) => patchThing({ storedIn: e.target.value === 'none' ? null : Number(e.target.value) })}
          >
            <option value="none">— не в контейнере —</option>
            {containers.map((c) => (
              <option key={c.id} value={c.id}>{c.local ? `⇡ ${c.name}` : c.name}</option>
            ))}
          </select>
        </label>
        <label className={classes.metaCheck}>
          <input
            type="checkbox"
            checked={thing.isContainer}
            disabled={readOnly}
            onChange={(e) => patchThing({ isContainer: e.target.checked })}
          />
          Это контейнер
        </label>
      </div>

      {local && (
        local.error ? (
          <div className={classes.noticeError}>
            <span className={classes.noticeText}>Сервер не принял вещь: {local.error}</span>
            <button className="button buttonGhost" type="button" onClick={() => void retryPending(thing.id)}>
              Повторить
            </button>
          </div>
        ) : (
          <div className={classes.notice}>
            {online === false
              ? 'Вещь пока только на телефоне — уйдёт на сервер, когда появится связь.'
              : 'Вещь на телефоне, ждёт отправки на сервер…'}
          </div>
        )
      )}
      {!local && online === false && (
        <div className={classes.notice}>
          Нет связи с сервером — вещь показана из локальной копии, изменения недоступны.
        </div>
      )}

      <div className={classes.actions}>
        {thing.isContainer && (
          <>
            <Link className="button buttonGhost" to={`/things/new?storedIn=${thing.id}`}>＋ Добавить внутрь</Link>
            <Link className="button buttonGhost" to={`/batch?storedIn=${thing.id}`}>Пакетное добавление</Link>
          </>
        )}
        {local
          ? <button className="button buttonDanger" onClick={onRemoveLocal}>Убрать с телефона</button>
          : !readOnly && <button className="button buttonDanger" onClick={onDelete}>Удалить</button>}
      </div>

      <section className={classes.section}>
        <h2 className={classes.sectionTitle}>Фото</h2>
        <div className={classes.photoGrid}>
          {photos.map((photo) => (
            <div key={photo.id} className={classes.photoItem}>
              <img
                src={photo.url}
                alt={photo.description || thing.name}
                loading="lazy"
                onClick={() => setLightbox(photo)}
              />
              {!readOnly && (
                <button
                  className={classes.photoDelete}
                  title="Удалить фото"
                  onClick={() => onDeletePhoto(photo)}
                >✕</button>
              )}
            </div>
          ))}
          {!readOnly && (
            <label className={`${classes.addPhoto} ${busy ? classes.busy : ''}`}>
              {busy ? 'Загрузка…' : '＋ Фото'}
              <input
                type="file"
                accept="image/*"
                multiple
                hidden
                disabled={busy}
                onChange={(e) => {
                  onAddPhotos(e.target.files)
                  e.target.value = ''
                }}
              />
            </label>
          )}
        </div>
      </section>

      <ParameterSection thingId={thing.id} parameters={parameters} readOnly={readOnly} />

      {thing.isContainer && (
        <section className={classes.section}>
          <h2 className={classes.sectionTitle}>Содержимое ({children.length})</h2>
          {children.length === 0 && (
            <div className={classes.empty}>Пусто. Добавьте вещи кнопкой «＋ Добавить внутрь».</div>
          )}
          <div className={classes.children}>
            {children.map((child) => (
              <Link key={child.id} to={`/things/${child.id}`} className={classes.childRow}>
                <span className={classes.childName}>
                  {child.name}
                  {child.local && <span className={classes.badgeLocal}>на телефоне</span>}
                  {child.isContainer && <span className={classes.badge}>контейнер</span>}
                </span>
                {child.photoCount > 0 && <span className={classes.childMeta}>📷 {child.photoCount}</span>}
                <span className={classes.chevron}>›</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {lightbox && (
        <div className={classes.lightbox} onClick={() => setLightbox(null)}>
          <img src={lightbox.url} alt={lightbox.description || thing.name} />
          {!readOnly && (
            <button
              className={classes.lightboxDelete}
              title="Удалить фото"
              onClick={(e) => {
                e.stopPropagation()
                onDeletePhoto(lightbox)
              }}
            >✕ Удалить</button>
          )}
        </div>
      )}
    </div>
  )
}
