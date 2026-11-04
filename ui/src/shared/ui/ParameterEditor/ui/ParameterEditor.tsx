import { useCallback, useEffect, useState } from 'react'
import { api, type Parameter } from '../../../api'
import classes from './styles.module.scss'

export type DraftParameter = {
  name: string
  value: string
}

type Props = {
  parameters: DraftParameter[]
  onChange: (next: DraftParameter[]) => Promise<void> | void
}

// Выбор в строке добавления: id существующего параметра/значения или 'new'
const NEW = 'new'

// Контролируемый набор параметров-черновиков: чипы + форма добавления.
// Сам ничего не сохраняет — новое множество уходит в onChange, а куда его
// деть (сразу на сервер или в черновик вещи), решает родитель
export const ParameterEditor = ({ parameters, onChange }: Props) => {
  const [dictionary, setDictionary] = useState<Parameter[]>([])
  const [open, setOpen] = useState(false)
  const [paramChoice, setParamChoice] = useState(NEW)
  const [valueChoice, setValueChoice] = useState(NEW)
  const [newParamName, setNewParamName] = useState('')
  const [newValueName, setNewValueName] = useState('')

  const loadDictionary = useCallback(() => {
    api.listParameters()
      .then(setDictionary)
      .catch(() => setDictionary([]))
  }, [])

  useEffect(() => {
    loadDictionary()
  }, [loadDictionary])

  const sameName = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase()
  // параметры, которых в наборе ещё нет
  const available = dictionary.filter((p) => !parameters.some((it) => sameName(it.name, p.name)))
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
    const next = [...parameters, { name, value }]
    setOpen(false)
    await onChange(next)
    // в словаре могли появиться новые параметр/значение — обновим для будущих добавлений
    loadDictionary()
  }

  const remove = async (item: DraftParameter) => {
    const next = parameters.filter((it) => it !== item)
    await onChange(next)
  }

  return (
    <div>
      {parameters.length > 0 && (
        <div className={classes.paramChips}>
          {parameters.map((it) => (
            <span key={`${it.name}/${it.value}`} className={classes.paramChip}>
              <span className={classes.paramChipName}>{it.name}:</span>
              {it.value}
              <button
                type="button"
                className={classes.paramRemove}
                title={`Убрать «${it.name}»`}
                onClick={() => remove(it)}
              >✕</button>
            </span>
          ))}
        </div>
      )}

      {parameters.length === 0 && !open && (
        <div className={classes.empty}>Параметров пока нет</div>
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
          <button type="button" className="button" onClick={submit}>
            Добавить
          </button>
          <button type="button" className="button buttonGhost" onClick={() => setOpen(false)}>
            Отмена
          </button>
        </div>
      ) : (
        <button type="button" className="button buttonGhost" onClick={openAdd}>＋ Параметр</button>
      )}
    </div>
  )
}
