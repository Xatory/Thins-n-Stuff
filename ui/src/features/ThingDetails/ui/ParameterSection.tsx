import { api, type ThingParameter } from '../../../shared/api'
import { ParameterEditor, type DraftParameter } from '../../../shared/ui'
import classes from './styles.module.scss'

type Props = {
  thingId: number
  parameters: ThingParameter[]
  onChanged: () => void
}

const sameName = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase()

// Секция страницы вещи: изменения набора сразу уходят на сервер
export const ParameterSection = ({ thingId, parameters, onChanged }: Props) => {
  const onChange = async (next: DraftParameter[]) => {
    try {
      // разница с серверным набором: добавленные привязываем, снятые убираем
      for (const item of next) {
        if (!parameters.some((p) => sameName(p.parameterName, item.name))) {
          await api.addThingParameter(thingId, item.name, item.value)
        }
      }
      for (const p of parameters) {
        if (!next.some((item) => sameName(item.name, p.parameterName))) {
          await api.removeThingParameter(thingId, p.parameterId)
        }
      }
    } catch (e) {
      alert((e as Error).message)
    }
    // и при ошибке: перечитываем, чтобы набор вернулся к серверному состоянию
    onChanged()
  }

  return (
    <section className={classes.section}>
      <h2 className={classes.sectionTitle}>Параметры</h2>
      <ParameterEditor
        parameters={parameters.map((p) => ({ name: p.parameterName, value: p.valueName }))}
        onChange={onChange}
      />
    </section>
  )
}
