import { useCallback, useEffect, useState } from 'react'
import { api, type Parameter, type ThingParameter } from '../../../shared/api'
import classes from './styles.module.scss'

type Props = {
  thingId: number
  parameters: ThingParameter[]
  onChanged: () => void
}

// Выбор в строке добавления: id существующего параметра/значения или 'new'
const NEW = 'new'

export const ParameterSection = ({ thingId, parameters, onChanged }: Props) => {
  const [dictionary, setDictionary] = useState<Parameter[]>([])
  const [open, setOpen] = useState(false)
  const [paramChoice, setParamChoice] = useState(NEW)
  const [valueChoice, setValueChoice] = useState(NEW)
  const [newParamName, setNewParamName] = useState('')
  const [newValueName, setNewValueName] = useState('')
  const [busy, setBusy] = useState(false)

  const loadDictionary = useCallback(() => {
    api.listParameters()
      .then(setDictionary)
      .catch(() => setDictionary([]))
  }, [])

  useEffect(() => {
    loadDictionary()
  }, [loadDictionary])

  // параметры, которых у вещи ещё нет
  const available = dictionary.filter((p) => !parameters.some((tp) => tp.parameterId === p.id))
  const chosenParam = paramChoice !== NEW ? dictionary.find((p) => p.id === Number(paramChoice)) : undefined

  const openAdd = () => {
    const first = available[0]
    setParamChoice(first ? String(first.id) : NEW)
    setValueChoice(first?.values[0] ? String(first.values[0].id) : NEW)
    setNewParamName('')
    setNewValueName('')
    setOpen(true)
  }

  const onParamChange = (value: string) => {
    setParamChoice(value)
    setNewParamName('')
    setNewValueName('')
    const param = value !== NEW ? dictionary.find((p) => p.id === Number(value)) : undefined
    setValueChoice(param?.values[0] ? String(param.values[0].id) : NEW)
  }

  const submit = async () => {
    const name = paramChoice === NEW
      ? newParamName.trim()
      : chosenParam?.name ?? ''
    const value = valueChoice === NEW
      ? newValueName.trim()
      : chosenParam?.values.find((v) => String(v.id) === valueChoice)?.name ?? ''
    if (!name) {
      alert('Укажите название параметра')
      return
    }
    if (!value) {
      alert('Укажите значение параметра')
      return
    }
    setBusy(true)
    try {
      await api.addThingParameter(thingId, name, value)
      setOpen(false)
      // в словаре могли появиться новые параметр/значение — обновим для будущих добавлений
      loadDictionary()
      onChanged()
    } catch (e) {
      alert((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (parameterId: number) => {
    try {
      await api.removeThingParameter(thingId, parameterId)
      onChanged()
    } catch (e) {
      alert((e as Error).message)
    }
  }

  return (
    <section className={classes.section}>
      <h2 className={classes.sectionTitle}>Параметры</h2>

      {parameters.length === 0 && !open && (
        <div className={classes.empty}>Параметров пока нет</div>
      )}

      {parameters.length > 0 && (
        <div className={classes.paramChips}>
          {parameters.map((p) => (
            <span key={p.parameterId} className={classes.paramChip}>
              <span className={classes.paramChipName}>{p.parameterName}:</span>
              {p.valueName}
              <button
                className={classes.paramRemove}
                title={`Убрать «${p.parameterName}»`}
                onClick={() => remove(p.parameterId)}
              >✕</button>
            </span>
          ))}
        </div>
      )}

      {open ? (
        <div className={classes.paramAdd}>
          {available.length > 0 && (
            <div className={classes.paramField}>
              <select className="input" value={paramChoice} onChange={(e) => onParamChange(e.target.value)}>
                {available.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
                <option value={NEW}>Новый параметр…</option>
              </select>
            </div>
          )}
          {paramChoice === NEW && (
            <div className={classes.paramField}>
              <input
                className="input"
                placeholder="Название параметра"
                value={newParamName}
                autoFocus
                onChange={(e) => setNewParamName(e.target.value)}
              />
            </div>
          )}
          {chosenParam && (
            <div className={classes.paramField}>
              <select
                className="input"
                value={valueChoice}
                onChange={(e) => {
                  setValueChoice(e.target.value)
                  setNewValueName('')
                }}
              >
                {chosenParam.values.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
                <option value={NEW}>Новое значение…</option>
              </select>
            </div>
          )}
          {valueChoice === NEW && (
            <div className={classes.paramField}>
              <input
                className="input"
                placeholder="Значение"
                value={newValueName}
                onChange={(e) => setNewValueName(e.target.value)}
              />
            </div>
          )}
          <button className="button" disabled={busy} onClick={submit}>
            {busy ? 'Добавление…' : 'Добавить'}
          </button>
          <button className="button buttonGhost" disabled={busy} onClick={() => setOpen(false)}>
            Отмена
          </button>
        </div>
      ) : (
        <button className="button buttonGhost" onClick={openAdd}>＋ Параметр</button>
      )}
    </section>
  )
}
