// Book search: accent- and apostrophe-insensitive, so "haram" finds "Ḥarām" and "umrah" finds "‘Umraĥ".

const foldChar = (c: string) => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[‘’ʿʾ'`´]/g, '').replace(/[-–—]/g, ' ').toLowerCase()
export const fold = (s: string) => [...s].map(foldChar).join('')

export type Hit = { page: number; count: number; before: string; match: string; after: string }

/** Pages containing the query (pages are 1-based), each with its first match in the book's own spelling. */
export function searchPages(pages: string[], query: string, limit = 80): Hit[] {
  const q = fold(query).replace(/\s+/g, ' ').trim()
  if (q.length < 2) return []
  const hits: Hit[] = []
  for (let p = 0; p < pages.length && hits.length < limit; p++) {
    const text = pages[p]
    // Fold char by char, remembering where each folded char came from, so the snippet can show the original text.
    let folded = ''; const from: number[] = []
    for (let i = 0; i < text.length; i++) { const f = foldChar(text[i]); folded += f; for (let k = 0; k < f.length; k++) from.push(i) }
    let at = folded.indexOf(q)
    if (at < 0) continue
    let count = 0
    for (let j = at; j >= 0; j = folded.indexOf(q, j + q.length)) count++
    const s = from[at], e = from[at + q.length - 1] + 1
    hits.push({ page: p + 1, count, before: (s > 60 ? '…' : '') + text.slice(Math.max(0, s - 60), s), match: text.slice(s, e), after: text.slice(e, e + 80) + (e + 80 < text.length ? '…' : '') })
  }
  return hits
}
