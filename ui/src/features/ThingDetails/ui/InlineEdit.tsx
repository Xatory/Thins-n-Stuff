import { useEffect, useRef, useState } from 'react'
import classes from './styles.module.scss'

type Props = {
  value: string
  /** текст кнопки, когда значение пустое */
  emptyText?: string
  /** textarea вместо input — для многострочного текста */
  multiline?: boolean
  onSave: (value: string) => Promise<void>
  /** только показать, без редактирования (нет связи с сервером) */
  readOnly?: boolean
}

// Клик по тексту превращает его в поле: Enter/потеря фокуса — сохранить, Esc — отменить
export const InlineEdit = ({ value, emptyText, multiline, onSave, readOnly }: Props) => {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  // после Enter/Esc поле размонтируется и может прийти blur — не срабатываем повторно
  const done = useRef(false)
  const areaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = areaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [draft])

  const start = () => {
    setDraft(value)
    done.current = false
    setEditing(true)
  }

  const cancel = () => {
    done.current = true
    setEditing(false)
  }

  const commit = async () => {
    if (done.current) return
    done.current = true
    setEditing(false)
    if (draft === value) return
    // пустое название не сохраняем — просто выходим из редактирования
    if (!multiline && draft.trim() === '') return
    try {
      await onSave(draft)
    } catch (e) {
      alert((e as Error).message)
    }
  }

  if (readOnly) {
    return (
      <span className={value === '' ? `${classes.inlineView} ${classes.inlineEmpty}` : classes.inlineView}>
        {value === '' ? (emptyText ?? '—') : value}
      </span>
    )
  }

  if (!editing) {
    const empty = value === ''
    return (
      <button
        type="button"
        className={`${classes.inlineView} ${empty ? classes.inlineEmpty : ''}`}
        onClick={start}
      >
        {empty ? (emptyText ?? '—') : value}
        <span className={classes.inlinePencil} aria-hidden>✎</span>
      </button>
    )
  }

  const fieldProps = {
    className: 'input',
    autoFocus: true,
    value: draft,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') cancel()
      if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) commit()
    },
  }

  return multiline
    ? <textarea {...fieldProps} ref={areaRef} rows={2} />
    : <input {...fieldProps} />
}
