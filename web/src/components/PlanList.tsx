import type { PlanItem } from '../data/trip'
import { liveStates } from '../lib/time'

type Props = { dayId: string; items: PlanItem[]; now: Date; onDelete?: (index: number) => void }

export default function PlanList({ dayId, items, now, onDelete }: Props) {
  const live = liveStates(dayId, items, now)
  return (
    <>
      {items.map((e, i) => (
        <div key={i} className={['it', e.key && 'key', live[i].state].filter(Boolean).join(' ')}>
          <time>{e.time}</time>
          <div><b>{e.title}</b><span className="st">{live[i].label}</span>{e.note && <p>{e.note}</p>}</div>
          {onDelete ? <button className="del" aria-label={`Delete ${e.title}`} onClick={() => onDelete(i)}>×</button> : <span />}
        </div>
      ))}
    </>
  )
}
