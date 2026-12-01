// Books in the Read tab. Files are built by scripts/build_books.py into public/books/ (not in the repo: copyrighted).
export type Book = { id: string; title: string; lang: string; pdf: string; text: string }

export const BOOKS: Book[] = [
  { id: 'en', title: 'Rafiq-ul-Haramayn (English)', lang: 'en', pdf: '/books/rafiq-ul-haramayn-en.pdf', text: '/books/rafiq-ul-haramayn-en.json' },
  { id: 'ur', title: 'Rafeeq-ul-Haramayn (Roman Urdu)', lang: 'ur-Latn', pdf: '/books/rafiq-ul-haramayn-ur.pdf', text: '/books/rafiq-ul-haramayn-ur.json' },
]
