// Du'as cut from Rafiq-ul-Haramayn by scripts/build_duas.py (Arabic as printed, book's English). Not in the repo.
export type BookDua = { id: string; title: string; when: string; page: number; imgs: { src: string; w: number; h: number }[]; en: string; tr?: string; ar?: string }
export type BookDuas = Record<string, Omit<BookDua, 'id' | 'title' | 'when'>>

const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh']
const LABEL: Record<string, [string, string]> = {
  'tawaf-start': ['At the Black Stone', 'At the Black Stone, to start each round: raise both hands to your ears'],
  'tawaf-yemeni': ['Rukn Yamani to the Black Stone', 'Between the Yemeni Corner and the Black Stone, after this round’s du‘a'],
  'sai-safa-verse': ['First time on Safa', 'First time on Safa only, before the du‘a below'],
  'sai-safa': ['Du‘a of mount Safa', 'On Safa and on Marwah, facing the Ka‘bah, hands raised like for du‘a'],
  'sai-descend': ['Descending from Safa or Marwah', 'When you come down from Safa or Marwah'],
  'sai-green': ['Between the green marks', 'Between the green marks: men walk briskly, women walk'],
  'md-enter': ['Entering Masjid an-Nabawi', 'At the gate (the book prefers Bab al-Baqi‘), then step in with the right foot'],
  'md-itikaf': ['Intention of I‘tikaf', 'Each time you enter the Masjid'],
  'md-nabi': ['Salam to the Prophet ﷺ', 'Facing the golden grille, about two yards back, in a soft voice'],
  'md-shafaah': ['Asking for intercession', 'After the Salam, then make your own du‘as'],
  'md-abubakr': ['Salam to Abu Bakr al-Siddiq', 'Half a yard to the right, at the small opening'],
  'md-umar': ['Salam to Umar al-Faruq', 'Another half a yard to the right, at the last opening'],
  'md-both': ['Salam to both together', 'A hand-span back to the left, between the two openings'],
  'md-baqi': ['Salam at Al-Baqi‘', 'From outside the boundary, facing the graves'],
  'md-farewell': ['Farewell to Madinah', 'On your last visit, before you leave'],
}

let cache: BookDuas | null = null
export const bookDuas = () => cache
export async function loadBookDuas(): Promise<BookDuas> {
  if (cache) return cache
  const r = await fetch('/books/duas.json')
  if (!r.ok) throw new Error(String(r.status))
  return (cache = await r.json())
}

const pick = (all: BookDuas, id: string): BookDua | null => {
  const d = all[id]
  if (!d) return null
  const [title, when] = id.startsWith('tawaf-') && /\d$/.test(id)
    ? [`Supplication of ${ORD[+id.slice(6) - 1]} round`, 'While walking this round; finish before the Yemeni Corner']
    : LABEL[id] ?? [id, '']
  return { id, title, when, ...d }
}

export type Group = { heading: string; duas: BookDua[] }
/** Named groups of book du'as, in order; ids the data lacks are skipped and empty groups dropped. */
export const groups = (all: BookDuas, spec: [string, string[]][]): Group[] =>
  spec.map(([heading, ids]) => ({ heading, duas: ids.map(id => pick(all, id)).filter((d): d is BookDua => !!d) })).filter(g => g.duas.length)

/** Common du'as first (said every round), then the round's own; empty groups are dropped. */
export function duasForRound(all: BookDuas, mode: 'tawaf' | 'sai', round: number) {
  return groups(all, mode === 'tawaf'
    ? [['Every round', ['tawaf-start', 'tawaf-yemeni']], [`Round ${round}`, [`tawaf-${round}`]]]
    : [[`Length ${round}: ${round % 2 ? 'Safa → Marwah' : 'Marwah → Safa'}`, [...(round === 1 ? ['sai-safa-verse'] : []), 'sai-safa', 'sai-descend', 'sai-green']]])
}
