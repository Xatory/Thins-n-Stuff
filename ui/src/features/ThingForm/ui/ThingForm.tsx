import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { api, type Thing } from '../../../shared/api'
import classes from './styles.module.scss'

type FormValues = {
  name: string
  description: string
  isContainer: boolean
  storedIn: string
}

export const ThingForm = () => {
  const { id } = useParams()
  const editing = id !== undefined
  const thingId = Number(id)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [containers, setContainers] = useState<Thing[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(editing)

  const {
    register,
    handleSubmit,
    reset,
    control,
    setError: setFormError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    defaultValues: {
      name: '',
      description: '',
      isContainer: false,
      // при создании — предвыбор контейнера из ?storedIn=
      storedIn: (() => {
        if (editing) return 'none'
        const pre = searchParams.get('storedIn')
        return pre && Number.isInteger(Number(pre)) ? pre : 'none'
      })(),
    },
  })

  useEffect(() => {
    api.listThings({ container: 'only', sort: 'name' })
      .then(setContainers)
      .catch((e: Error) => setError(e.message))
  }, [])

  useEffect(() => {
    if (!editing) return
    api.getThing(thingId)
      .then(({ thing }) => {
        reset({
          name: thing.name,
          description: thing.description,
          isContainer: thing.isContainer,
          storedIn: thing.storedIn === null ? 'none' : String(thing.storedIn),
        })
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }, [editing, thingId, reset])

  const storedIn = useWatch({ control, name: 'storedIn' })

  const onSubmit = handleSubmit(async ({ name, description, isContainer, storedIn }) => {
    try {
      const saved = editing
        ? await api.updateThing(thingId, { name: name.trim(), description, isContainer, storedIn: storedIn === 'none' ? null : Number(storedIn) })
        : await api.createThing({ name: name.trim(), description, isContainer, storedIn: storedIn === 'none' ? null : Number(storedIn) })
      navigate(`/things/${saved.id}`)
    } catch (err) {
      setFormError('root', { message: (err as Error).message })
    }
  })

  if (loading) {
    return <div className={classes.status}>Загрузка…</div>
  }

  const formError = error ?? errors.name?.message ?? errors.root?.message

  return (
    <form className={classes.form} onSubmit={onSubmit} noValidate>
      <h1 className={classes.title}>{editing ? 'Редактирование' : 'Новая вещь'}</h1>

      {formError && <div className={classes.error}>{formError}</div>}

      <label className={classes.field}>
        Название
        <input
          className="input"
          {...register('name', {
            required: 'Укажите название',
            validate: (v) => v.trim() !== '' || 'Укажите название',
          })}
          autoFocus
          placeholder="Например: дрель, коробка с болтами…"
        />
      </label>

      <label className={classes.field}>
        Описание
        <textarea
          className="input"
          rows={4}
          {...register('description')}
          placeholder="Модель, характеристики, примечания…"
        />
      </label>

      <label className={classes.checkRow}>
        <input type="checkbox" {...register('isContainer')} />
        Это контейнер — может хранить другие вещи
      </label>

      <label className={classes.field}>
        Хранится в
        <select className="input" {...register('storedIn')}>
          <option value="none">— не в контейнере —</option>
          {containers
            .filter((c) => c.id !== thingId)
            .map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
        </select>
      </label>

      <div className={classes.buttons}>
        <button className="button" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Сохранение…' : 'Сохранить'}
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
