import { Link } from 'react-router-dom'
import { useOnline, usePending, useSyncing } from '../../../shared/sync'
import classes from './styles.module.scss'

// Точка в шапке: доступен ли сервер. Показана всегда — по её отсутствию не понять,
// всё ли в порядке или индикатор сломался
export const ServerDot = () => {
  const online = useOnline()
  const label = online === null ? 'Проверяю связь с сервером' : online ? 'Сервер доступен' : 'Нет связи с сервером'
  const tone = online === null ? classes.dotUnknown : online ? classes.dotOnline : classes.dotOffline
  return (
    <span
      className={`${classes.dot} ${tone}`}
      role="img"
      aria-label={label}
      title={label}
    />
  )
}

// 1 вещь, 2 вещи, 5 вещей
const plural = (n: number, forms: [string, string, string]) => {
  const tens = n % 10
  const hundreds = n % 100
  if (tens === 1 && hundreds !== 11) return forms[0]
  if (tens >= 2 && tens <= 4 && (hundreds < 10 || hundreds >= 20)) return forms[1]
  return forms[2]
}

const onPhone = (n: number) => `${n} ${plural(n, ['вещь', 'вещи', 'вещей'])} на телефоне`
const notSent = (n: number) => `${n} ${plural(n, ['вещь не отправилась', 'вещи не отправились', 'вещей не отправились'])}`

// Плашка под шапкой: видна, только когда нет связи или есть неотправленное.
// Пока на телефоне есть вещи, которых нет на сервере, ведёт на их список
export const SyncStrip = () => {
  const online = useOnline()
  const syncing = useSyncing()
  const pending = usePending()

  // вещи, которых нет на сервере; их фото и оставшиеся фото уже созданных вещей
  const waiting = pending.filter((item) => item.remoteId === null).length
  const failed = pending.filter((item) => item.error)
  const photoCount = pending.reduce((n, item) => n + item.photos.filter((p) => !p.uploaded).length, 0)
  if (online !== false && pending.length === 0) return null

  const queue = [waiting > 0 ? onPhone(waiting) : '', photoCount > 0 ? `${photoCount} фото` : '']
    .filter(Boolean)
    .join(' · ')

  let head: string
  let tone: string
  let detail = ''
  if (online === false) {
    head = 'Нет связи с сервером'
    tone = classes.stripOffline
  } else if (failed.length > 0) {
    // сервер отклонил — сами не повторяем, показываем причину
    head = notSent(failed.length)
    tone = classes.stripError
    detail = failed[0].error ?? ''
  } else if (syncing) {
    head = 'Синхронизирую'
    tone = classes.stripSyncing
  } else {
    head = 'Ждут отправки'
    tone = classes.stripWaiting
  }
  const text = [head, queue].filter(Boolean).join(' · ')

  const className = `${classes.strip} ${tone}`
  const body = (
    <>
      <span className={classes.stripText}>
        {text}
        {detail && <span className={classes.stripDetail}>{detail}</span>}
      </span>
      {waiting > 0 && <span className={classes.stripChevron} aria-hidden>›</span>}
    </>
  )
  // остались только фото уже созданных вещей — списка «с телефона» для них нет
  return waiting > 0
    ? <Link to="/?local=1" className={className}>{body}</Link>
    : <div className={className}>{body}</div>
}
