import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, type Thing } from '../../../shared/api'
import classes from './styles.module.scss'

export const ThingForm = () => {
  const { id } = useParams()
  const editing = id !== undefined
  const thingId = Number(id)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [isContainer, setIsContainer] = useState(false)
  // при создании — предвыбор контейнера из ?storedIn=
  const [storedIn, setStoredIn] = useState(() => {
    if (editing) return 'none'
    const pre = searchParams.get('storedIn')
    return pre && Number.isInteger(Number(pre)) ? pre : 'none'
  })
  const [containers, setContainers] = useState<Thing[]>([])
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(editing)

  useEffect(() => {
    api.listThings({ container: 'only', sort: 'name' })
      .then(setContainers)
      .catch((e: Error) => setError(e.message))
  }, [])

  useEffect(() => {
    if (!editing) return
    api.getThing(thingId)
      .then(({ thing }) => {
        setName(thing.name)
        setDescription(thing.description)
        setIsContainer(thing.isContainer)
        setStoredIn(thing.storedIn === null ? 'none' : String(thing.storedIn))
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }, [editing, thingId])

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setError('Укажите название')
      return
    }
    setSaving(true)
    setError(null)
    const input = {
      name: name.trim(),
      description,
      isContainer,
      storedIn: storedIn === 'none' ? null : Number(storedIn),
    }
    try {
      const saved = editing
        ? await api.updateThing(thingId, input)
        : await api.createThing(input)
      navigate(`/things/${saved.id}`)
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  if (loading) {
    return <div className={classes.status}>Загрузка…</div>
  }

  return (
    <form className={classes.form} onSubmit={onSubmit}>
      <h1 className={classes.title}>{editing ? 'Редактирование' : 'Новая вещь'}</h1>

      {error && <div className={classes.error}>{error}</div>}

      <label className={classes.field}>
        Название
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          placeholder="Например: дрель, коробка с болтами…"
        />
      </label>

      <label className={classes.field}>
        Описание
        <textarea
          className="input"
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Модель, характеристики, примечания…"
        />
      </label>

      <label className={classes.checkRow}>
        <input
          type="checkbox"
          checked={isContainer}
          onChange={(e) => setIsContainer(e.target.checked)}
        />
        Это контейнер — может хранить другие вещи
      </label>

      <label className={classes.field}>
        Хранится в
        <select
          className="input"
          value={storedIn}
          onChange={(e) => setStoredIn(e.target.value)}
        >
          <option value="none">— не в контейнере —</option>
          {containers
            .filter((c) => c.id !== thingId)
            .map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
        </select>
      </label>

      <div className={classes.buttons}>
        <button className="button" type="submit" disabled={saving}>
          {saving ? 'Сохранение…' : 'Сохранить'}
        </button>
        <button
          className="button buttonGhost"
          type="button"
          onClick={() => navigate(editing ? `/things/${thingId}` : '/')}
        >
          Отмена
        </button>
      </div>

      {!editing && (
        <div className={classes.batchHint}>
          Нужно добавить несколько вещей подряд?{' '}
          <Link to={`/batch${storedIn !== 'none' ? `?storedIn=${storedIn}` : ''}`}>Пакетный режим →</Link>
        </div>
      )}
    </form>
  )
}
