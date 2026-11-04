import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { api, type Thing } from '../../../shared/api'
import { resizeImage } from '../../../shared/lib/resizeImage'
import { ParameterEditor, type DraftParameter } from '../../../shared/ui'
import classes from './styles.module.scss'

type PendingPhoto = {
  key: string;
  blob: Blob;
  url: string;
};

type FormValues = {
  storedIn: string;
  name: string;
  description: string;
};

let photoSeq = 0;

export const BatchAdd = () => {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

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

  const [containers, setContainers] = useState<Thing[]>([])
  const [photos, setPhotos] = useState<PendingPhoto[]>([])
  const [addingPhotos, setAddingPhotos] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<{ id: number; name: string }[]>([])
  const [parameters, setParameters] = useState<DraftParameter[]>([])

  const photosRef = useRef<PendingPhoto[]>([])

  useEffect(() => {
    api.listThings({ container: 'only', sort: 'name' })
      .then(setContainers)
      .catch((e: Error) => setError(e.message))
  }, [])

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
    try {
      const thing = await api.createThing({
        name: name.trim(),
        description,
        isContainer: false,
        storedIn: storedIn === 'none' ? null : Number(storedIn),
        parameters,
      })
      let uploadError: string | null = null
      try {
        for (const p of photos) {
          await api.uploadPhoto(thing.id, p.blob)
        }
      } catch (err) {
        uploadError = `Вещь «${thing.name}» сохранена, но не все фото загрузились (${(err as Error).message}). Недостающие можно добавить на странице вещи.`
      }
      setSaved((prev) => [{ id: thing.id, name: thing.name }, ...prev])
      resetForNext(photos)
      if (uploadError) setFormError('root', { message: uploadError })
    } catch (err) {
      // вещь не создана — фото и поля оставляем для повторной попытки
      setFormError('root', { message: (err as Error).message })
    }
  })

  const onFinish = () => {
    const { storedIn } = getValues()
    navigate(storedIn === 'none' ? '/' : `/things/${storedIn}`)
  }

  const formError = error ?? errors.name?.message ?? errors.root?.message

  return (
    <form className={classes.page} onSubmit={onSave} noValidate>
      <h1 className={classes.title}>Пакетное добавление</h1>

      {saved.length > 0 && (
        <div className={classes.savedNote}>
          <div className={classes.savedCount}>Добавлено за сессию: {saved.length}</div>
          <div className={classes.savedChips}>
            {saved.slice(0, 5).map((s) => (
              <Link key={s.id} className={classes.chip} to={`/things/${s.id}`}>✓ {s.name}</Link>
            ))}
          </div>
        </div>
      )}

      {formError && <div className={classes.error}>{formError}</div>}

      <label className={classes.field}>
        Контейнер
        <select className="input" {...register('storedIn')}>
          <option value="none">— не в контейнере —</option>
          {containers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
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
