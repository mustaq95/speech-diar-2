import { useRef } from 'react'
import { usePill } from './Motion'

/** Segmented control whose highlight slides between options (transitions.dev "Tabs sliding"). */
export default function Seg<T extends string>({ value, options, onChange, label, className = '' }: {
  value: T; options: [T, string][]; onChange: (v: T) => void; label?: string; className?: string
}) {
  const bar = useRef<HTMLDivElement>(null)
  usePill(bar, value)
  return <div ref={bar} className={'seg ' + className} role="group" aria-label={label}>
    <span className="t-tabs-pill" aria-hidden="true" />
    {options.map(([v, text]) => <button key={v} className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
  </div>
}
