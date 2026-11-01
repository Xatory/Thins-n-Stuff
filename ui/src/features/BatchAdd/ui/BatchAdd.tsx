import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, type Thing } from '../../../shared/api'
import { resizeImage } from '../../../shared/lib/resizeImage'
import classes from './styles.module.scss'

type PendingPhoto = {
  key: string;
  blob: Blob;
  url: string;
};

let photoSeq = 0;

export const BatchAdd = () => {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const [storedIn, setStoredIn] = useState(() => {
    const pre = searchParams.get('storedIn')
    return pre && Number.isInteger(Number(pre)) ? pre : 'none'
  })
  const [containers, setContainers] = useState<Thing[]>([])
  const [photos, setPhotos] = useState<PendingPhoto[]>([])
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [addingPhotos, setAddingPhotos] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<{ id: number; name: string }[]>([])

  const nameInputRef = useRef<HTMLInputElement>(null)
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
    setName('')
    setDescription('')
    nameInputRef.current?.focus()
  }

  const onSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setError('Укажите название')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const thing = await api.createThing({
        name: name.trim(),
        description,
        isContainer: false,
        storedIn: storedIn === 'none' ? null : Number(storedIn),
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
      if (uploadError) setError(uploadError)
    } catch (err) {
      // вещь не создана — фото и поля оставляем для повторной попытки
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const onFinish = () => {
    navigate(storedIn === 'none' ? '/' : `/things/${storedIn}`)
  }

  return (
    <form className={classes.page} onSubmit={onSave}>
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

      {error && <div className={classes.error}>{error}</div>}

      <label className={classes.field}>
        Контейнер
        <select
          className="input"
          value={storedIn}
          onChange={(e) => setStoredIn(e.target.value)}
        >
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
          ref={nameInputRef}
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Что на фото?"
        />
      </label>

      <label className={classes.field}>
        Описание (необязательно)
        <textarea
          className="input"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>

      <div className={classes.buttons}>
        <button className="button" type="submit" disabled={saving || addingPhotos}>
          {saving ? 'Сохранение…' : 'Сохранить и продолжить'}
        </button>
        <button className="button buttonGhost" type="button" onClick={onFinish}>
          Завершить
        </button>
      </div>
    </form>
  )
}
