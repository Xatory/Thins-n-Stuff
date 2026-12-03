import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { createThing, useRows, type Row } from '../../../shared/sync'
import { resizeImage } from '../../../shared/lib/resizeImage'
import { ParameterEditor, type DraftParameter } from '../../../shared/ui'
import classes from './styles.module.scss'

type PendingPhoto = {
  key: string;
  blob: Blob;
  url: string;
};

type Saved = {
  id: number;
  name: string;
  /** вещь на сервере; иначе — в очереди на телефоне */
  remote: boolean;
};

type FormValues = {
  storedIn: string;
  name: string;
  description: string;
};

const byName = (a: Row, b: Row) => a.name.localeCompare(b.name, 'ru');

let photoSeq = 0;

// Фото сжимаются в браузере и сохраняются вместе с вещью: на сервер, а без связи —
// в очередь на телефоне. Вещь и её фото уходят оттуда, когда связь появится
export const BatchAdd = () => {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const rows = useRows()

  const {
    register,
    handleSubmit,
    reset,
    getValues,
    setFocus,
    setError: setFormError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    defaultValues: {
      // предвыбор контейнера из ?storedIn=
      storedIn: (() => {
        const pre = searchParams.get('storedIn')
        return pre && Number.isInteger(Number(pre)) ? pre : 'none'
      })(),
      name: '',
      description: '',
    },
  })

  // в контейнер из очереди можно класть и без связи — вещь тоже уйдёт в очередь
  const containers = rows.filter((row) => row.isContainer).sort(byName)
  const [photos, setPhotos] = useState<PendingPhoto[]>([])
  const [addingPhotos, setAddingPhotos] = useState(false)
  const [saved, setSaved] = useState<Saved[]>([])
  const [parameters, setParameters] = useState<DraftParameter[]>([])

  const photosRef = useRef<PendingPhoto[]>([])

  useEffect(() => {
    photosRef.current = photos
  }, [photos])

  // освобождаем object-URL при уходе со страницы
  useEffect(() => () => {
    for (const p of photosRef.current) URL.revokeObjectURL(p.url)
  }, [])

  const onAddPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    setAddingPhotos(true)
    try {
      const next: PendingPhoto[] = []
      for (const file of Array.from(files)) {
        const blob = await resizeImage(file)
        photoSeq += 1
        next.push({ key: `photo-${photoSeq}`, blob, url: URL.createObjectURL(blob) })
      }
      setPhotos((prev) => [...prev, ...next])
    } finally {
      setAddingPhotos(false)
    }
  }

  const removePhoto = (photo: PendingPhoto) => {
    URL.revokeObjectURL(photo.url)
    setPhotos((prev) => prev.filter((p) => p.key !== photo.key))
  }

  const resetForNext = (keptPhotos: PendingPhoto[]) => {
    for (const p of keptPhotos) URL.revokeObjectURL(p.url)
    setPhotos([])
    setParameters([])
    reset({ name: '', description: '', storedIn: getValues('storedIn') })
    setFocus('name')
  }

  const onSave = handleSubmit(async ({ name, description, storedIn }) => {
    const thingName = name.trim()
    try {
      const thing = await createThing(
        {
          name: thingName,
          description,
          isContainer: false,
          storedIn: storedIn === 'none' ? null : Number(storedIn),
          parameters,
        },
        photos.map((p) => p.blob),
      )
      setSaved((prev) => [{ id: thing.id, name: thingName, remote: thing.remote }, ...prev])
      resetForNext(photos)
      if (thing.photoError) {
        setFormError('root', {
          message: `Вещь «${thingName}» сохранена, но не все фото загрузились (${thing.photoError}). Недостающие можно добавить на странице вещи.`,
        })
      }
    } catch (err) {
      // вещь не создана (сервер отклонил) — фото и поля оставляем для повторной попытки;
      // нет связи сюда не попадает: вещь уже сохранена в очереди на телефоне
      setFormError('root', { message: (err as Error).message })
    }
  })

  const onFinish = () => {
    const { storedIn } = getValues()
    navigate(storedIn === 'none' ? '/' : `/things/${storedIn}`)
  }

  const formError = errors.name?.message ?? errors.root?.message

  return (
    <form className={classes.page} onSubmit={onSave} noValidate>
      <h1 className={classes.title}>Пакетное добавление</h1>

      {saved.length > 0 && (
        <div className={classes.savedNote}>
          <div className={classes.savedCount}>Добавлено за сессию: {saved.length}</div>
          <div className={classes.savedChips}>
            {saved.slice(0, 5).map((s) => (
              <Link
                key={s.id}
                className={classes.chip}
                to={`/things/${s.id}`}
                title={s.remote ? undefined : 'Ещё на телефоне — уйдёт на сервер, когда появится связь'}
              >
                {s.remote ? '✓' : '⇡'} {s.name}
              </Link>
            ))}
          </div>
        </div>
      )}

      {formError && <div className={classes.error}>{formError}</div>}

      <label className={classes.field}>
        Контейнер
        <select className="input" {...register('storedIn')}>
          <option value="none">— не в контейнере —</option>
          {containers.map((c) => <option key={c.id} value={c.id}>{c.local ? `⇡ ${c.name}` : c.name}</option>)}
        </select>
      </label>

      <div className={classes.section}>
        <div className={classes.sectionTitle}>Фото {photos.length > 0 && `(${photos.length})`}</div>
        <div className={classes.photoGrid}>
          {photos.map((photo) => (
            <div key={photo.key} className={classes.photoItem}>
              <img src={photo.url} alt="" />
              <button
                type="button"
                className={classes.photoDelete}
                title="Убрать фото"
                onClick={() => removePhoto(photo)}
              >✕</button>
            </div>
          ))}
        </div>
        <label className={`${classes.addPhoto} ${addingPhotos ? classes.busy : ''}`}>
          {addingPhotos ? 'Обработка…' : photos.length ? '＋ Ещё фото' : '＋ Сделать фото / выбрать файлы'}
          <input
            type="file"
            accept="image/*"
            multiple
            hidden
            disabled={addingPhotos}
            onChange={(e) => {
              onAddPhotos(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
      </div>

      <label className={classes.field}>
        Название
        <input
          className="input"
          {...register('name', {
            required: 'Укажите название',
            validate: (v) => v.trim() !== '' || 'Укажите название',
          })}
          placeholder="Что на фото?"
        />
      </label>

      <label className={classes.field}>
        Описание (необязательно)
        <textarea className="input" rows={2} {...register('description')} />
      </label>

      <div className={classes.section}>
        <div className={classes.sectionTitle}>Параметры</div>
        {/* key по числу сохранённых: после каждой вещи редактор пересоздаётся — набор и форма сброшены */}
        <ParameterEditor key={saved.length} parameters={parameters} onChange={setParameters} />
      </div>

      <div className={classes.buttons}>
        <button className="button" type="submit" disabled={isSubmitting || addingPhotos}>
          {isSubmitting ? 'Сохранение…' : 'Сохранить и продолжить'}
        </button>
        <button className="button buttonGhost" type="button" onClick={onFinish}>
          Завершить
        </button>
      </div>
    </form>
  )
}
