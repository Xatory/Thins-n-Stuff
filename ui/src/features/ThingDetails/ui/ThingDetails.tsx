import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, photoUrl, type Photo, type Thing, type ThingDetails as Details, type ThingInput } from '../../../shared/api'
import { resizeImage } from '../../../shared/lib/resizeImage'
import { InlineEdit } from './InlineEdit'
import { ParameterSection } from './ParameterSection'
import classes from './styles.module.scss'

export const ThingDetails = () => {
  const { id } = useParams()
  const thingId = Number(id)
  const navigate = useNavigate()

  const [data, setData] = useState<Details | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadedId, setLoadedId] = useState<number>(0)
  const [busy, setBusy] = useState(false)
  const [lightbox, setLightbox] = useState<Photo | null>(null)
  const [containers, setContainers] = useState<Thing[]>([])

  const load = useCallback(() => {
    api.getThing(thingId)
      .then((d) => {
        setData(d)
        setError(null)
        setLoadedId(thingId)
      })
      .catch((e: Error) => {
        setError(e.message)
        setData(null)
        setLoadedId(thingId)
      })
  }, [thingId])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    api.listThings({ container: 'only', sort: 'name' })
      .then((list) => setContainers(list.filter((c) => c.id !== thingId)))
      .catch(() => setContainers([]))
  }, [thingId])

  const patchThing = async (patch: Partial<ThingInput>) => {
    try {
      await api.updateThing(thingId, patch)
    } catch (e) {
      alert((e as Error).message)
    }
    // и при ошибке: перечитываем, чтобы контролы вернулись к серверным значениям
    load()
  }

  const onAddPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    try {
      for (const file of Array.from(files)) {
        const blob = await resizeImage(file)
        await api.uploadPhoto(thingId, blob)
      }
      load()
    } catch (e) {
      alert((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const onDeletePhoto = async (photo: Photo) => {
    if (!confirm('Удалить это фото?')) return
    try {
      await api.deletePhoto(photo.id)
      setLightbox(null)
      load()
    } catch (e) {
      alert((e as Error).message)
    }
  }

  const onDelete = async () => {
    if (!data) return
    if (!confirm(`Удалить «${data.thing.name}»?`)) return
    try {
      await api.deleteThing(thingId)
      navigate('/')
    } catch (e) {
      alert((e as Error).message)
    }
  }

  if (error && loadedId === thingId) {
    return <div className={classes.error}>{error} — <Link to="/">к списку</Link></div>
  }
  if (!data || loadedId !== thingId) {
    return <div className={classes.status}>Загрузка…</div>
  }

  const { thing, photos, children, ancestors } = data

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
          <InlineEdit value={thing.name} onSave={(name) => patchThing({ name })} />
        </h1>
        {thing.isContainer && <span className={classes.badge}>контейнер</span>}
      </div>

      <p className={classes.description}>
        <InlineEdit
          value={thing.description}
          multiline
          emptyText="Добавить описание…"
          onSave={(description) => patchThing({ description })}
        />
      </p>

      <div className={classes.meta}>
        <label className={classes.metaField}>
          Хранится в
          <select
            className={classes.metaSelect}
            value={thing.storedIn === null ? 'none' : String(thing.storedIn)}
            onChange={(e) => patchThing({ storedIn: e.target.value === 'none' ? null : Number(e.target.value) })}
          >
            <option value="none">— не в контейнере —</option>
            {containers.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className={classes.metaCheck}>
          <input
            type="checkbox"
            checked={thing.isContainer}
            onChange={(e) => patchThing({ isContainer: e.target.checked })}
          />
          Это контейнер
        </label>
      </div>

      <div className={classes.actions}>
        {thing.isContainer && (
          <>
            <Link className="button buttonGhost" to={`/things/new?storedIn=${thing.id}`}>＋ Добавить внутрь</Link>
            <Link className="button buttonGhost" to={`/batch?storedIn=${thing.id}`}>Пакетное добавление</Link>
          </>
        )}
        <button className="button buttonDanger" onClick={onDelete}>Удалить</button>
      </div>

      <section className={classes.section}>
        <h2 className={classes.sectionTitle}>Фото</h2>
        <div className={classes.photoGrid}>
          {photos.map((photo) => (
            <div key={photo.id} className={classes.photoItem}>
              <img
                src={photoUrl(photo.fileName)}
                alt={photo.description || thing.name}
                loading="lazy"
                onClick={() => setLightbox(photo)}
              />
              <button
                className={classes.photoDelete}
                title="Удалить фото"
                onClick={() => onDeletePhoto(photo)}
              >✕</button>
            </div>
          ))}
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
        </div>
      </section>

      <ParameterSection thingId={thingId} parameters={data.parameters} onChanged={load} />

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
          <img src={photoUrl(lightbox.fileName)} alt={lightbox.description || thing.name} />
          <button
            className={classes.lightboxDelete}
            title="Удалить фото"
            onClick={(e) => {
              e.stopPropagation()
              onDeletePhoto(lightbox)
            }}
          >✕ Удалить</button>
        </div>
      )}
    </div>
  )
}
