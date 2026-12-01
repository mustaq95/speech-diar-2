// Map icons: 24×24, drawn with the current colour. One stroke style throughout, like SF Symbols at regular weight.
import type { ShortcutId } from '../../data/mapData'

const P: Record<string, string> = {
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20',
  close: 'M6 6l12 12M18 6 6 18',
  locate: 'M20 4 3.5 11l7 2.5L13 20.5z',
  haram: 'M12 3.5 4 7.5v9l8 4 8-4v-9zM4 7.5l8 4 8-4M12 11.5v9M4 10.5l8 4 8-4',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  pin: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  share: 'M12 3v11M8 7l4-4 4 4M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6',
  chevron: 'M9 6l6 6-6 6',
  swap: 'M4 8h15l-4-4M20 16H5l4 4',
  person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  back: 'M15 6l-6 6 6 6',
  gate: 'M4 20V10a8 8 0 0 1 16 0v10M8.5 20v-8a3.5 3.5 0 0 1 7 0v8M2.5 20h19',
  toilet: 'M7 3.5a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5zM17 3.5a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5zM5 9h4v6H8l-.5 5.5h-1L6 15H5zM17 9l3 7h-2l-.5 4.5h-1L16 16h-2zM12 3v18',
  wudu: 'M3 8h9a4 4 0 0 1 4 4v1M3 5.5v5M7.5 8V5M5.5 5h4M16 16s-2.2 2.6-2.2 4a2.2 2.2 0 0 0 4.4 0c0-1.4-2.2-4-2.2-4z',
  zamzam: 'M12 3s-6 6.9-6 11a6 6 0 0 0 12 0c0-4.1-6-11-6-11zM9 14.5a3 3 0 0 0 3 3',
  food: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2.2 1.2-3.5 4.5-3.5 8.5H17',
  pharmacy: 'M4.6 12.6 12.6 4.6a4.95 4.95 0 0 1 7 7l-8 8a4.95 4.95 0 0 1-7-7zM8.6 8.6l7 7',
  atm: 'M3 6.5h18v11H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6.5 12h.01M17.5 12h.01',
  hotel: 'M3 5v15M3 16h18v4M21 16v-3.5a3 3 0 0 0-3-3h-7V16M7 9.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  health: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 7.5v9M7.5 12h9',
  transport: 'M7 3h10a3 3 0 0 1 3 3v10H4V6a3 3 0 0 1 3-3zM4 11h16M7.5 16v3.5M16.5 16v3.5M7.5 13.5h.01M16.5 13.5h.01',
  more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  cafe: 'M4 8h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 9.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3v2.5M12 3v2.5M3 21h14',
  money: 'M4 8h15l-3.5-3.5M20 16H5l3.5 3.5',
  shop: 'M5 8h14l-1.2 12H6.2zM9 8V6.5a3 3 0 0 1 6 0V8',
  supermarket: 'M3 4h2.2l2.4 11h10.2L20 7H6.3M9 19.5h.01M17 19.5h.01',
  mosque: 'M5 20v-6.5a7 7 0 0 1 14 0V20zM12 6.5V3M3 20h18',
  parking: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9.5 17V7H13a3 3 0 0 1 0 6H9.5',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5.5M12 7.5h.01',
  other: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
}

export type IconName = keyof typeof P
export const iconFor = (id: ShortcutId | 'landmark'): IconName => (id === 'landmark' ? 'haram' : id in P ? id : 'other')

export function Icon({ name, filled }: { name: IconName; filled?: boolean }) {
  return <svg className="ic" viewBox="0 0 24 24" aria-hidden="true" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={P[name]} /></svg>
}

/** An arrow pointing the way, rotated by a compass bearing. */
export const Arrow = ({ deg }: { deg: number }) => <svg className="ic arw" viewBox="0 0 24 24" aria-hidden="true" style={{ transform: `rotate(${Math.round(deg)}deg)` }}><path d="M12 3l6 16-6-4-6 4z" fill="currentColor" /></svg>
