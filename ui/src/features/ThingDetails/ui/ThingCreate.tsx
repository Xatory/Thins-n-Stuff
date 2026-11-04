import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, type Thing } from '../../../shared/api'
import { ParameterEditor, type DraftParameter } from '../../../shared/ui'
import classes from './styles.module.scss'

// Создание вещи как «пустая страница просмотра»: те же поля в тех же местах,
// но они открыты сразу, а «Сохранить» отправляет POST вместо правки существующего
export const ThingCreate = () => {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [containers, setContainers] = useState<Thing[]>([])
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [isContainer, setIsContainer] = useState(false)
  const [parameters, setParameters] = useState<DraftParameter[]>([])
  const [storedIn, setStoredIn] = useState(() => {
    const pre = searchParams.get('storedIn')
    return pre && Number.isInteger(Number(pre)) ? pre : 'none'
  })

  useEffect(() => {
    api.listThings({ container: 'only', sort: 'name' })
      .then(setContainers)
      .catch(() => setContainers([]))
  }, [])

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    try {
      const saved = await api.createThing({
        name: name.trim(),
        description,
        isContainer,
        storedIn: storedIn === 'none' ? null : Number(storedIn),
        parameters,
      })
      navigate(`/things/${saved.id}`)
    } catch (err) {
      alert((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <form className={classes.createForm} onSubmit={onSubmit} noValidate>
      <div className={classes.titleRow}>
        <h1 className={classes.title}>
          <input
            className="input"
            autoFocus
            placeholder="Например: дрель, коробка с болтами…"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </h1>
      </div>

      <p className={classes.description}>
        <textarea
          className="input"
          rows={2}
          placeholder="Добавить описание…"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </p>

      <div className={classes.meta}>
        <label className={classes.metaField}>
          Хранится в
          <select
            className={classes.metaSelect}
            value={storedIn}
            onChange={(e) => setStoredIn(e.target.value)}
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
            checked={isContainer}
            onChange={(e) => setIsContainer(e.target.checked)}
          />
          Это контейнер
        </label>
      </div>

      <section className={classes.section}>
        <h2 className={classes.sectionTitle}>Параметры</h2>
        <ParameterEditor parameters={parameters} onChange={setParameters} />
      </section>

      <div className={classes.actions}>
        <button className="button" type="submit" disabled={!name.trim() || busy}>
          {busy ? 'Сохранение…' : 'Сохранить'}
        </button>
      </div>
    </form>
  )
}
