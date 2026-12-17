// books.js: everything about the books that does not need the network or the page: the search address,
// the cover address, turning Open Library's answer into the books the page shows, sorting and filtering.
// check.mjs tests each function on its own.

export const API = 'https://openlibrary.org/search.json';
export const COVERS = 'https://covers.openlibrary.org/b/id/';
export const FIELDS = ['key', 'title', 'author_name', 'first_publish_year', 'cover_i'];
export const LIMIT = 24;

// TODO 2: two addresses.
//   searchUrl(query): API, then ?q= with the query, fields= with FIELDS joined by commas (Open Library then
//     sends only those), and limit= with LIMIT. Build the part after ? with new URLSearchParams({ ... }): it
//     encodes spaces and symbols for you. Take the spaces off both ends of the query first, and throw an
//     Error ('Type a title, an author or a subject first.') when nothing is left.
//   coverUrl(coverId, size): COVERS + `${coverId}-${size}.jpg`, such as
//     https://covers.openlibrary.org/b/id/179647-M.jpg. size is 'S', 'M' or 'L', and 'M' when not given.
//     null when coverId is null or undefined: the book has no cover.
export function searchUrl(query) {
  const words = String(query ?? '').trim();
  if (words === '') throw new Error('Type a title, an author or a subject first.');
  const params = new URLSearchParams({ q: words, fields: FIELDS.join(','), limit: String(LIMIT) });
  return `${API}?${params}`;
}

export function coverUrl(coverId, size = 'M') {
  if (coverId === null || coverId === undefined) return null;
  return COVERS + `${coverId}-${size}.jpg`;
}

// TODO 3: Open Library's answer, as books.
//   toBook(doc): one entry of the answer's docs, as { key, title, authors, year, coverId }. Open Library
//     leaves out what it does not know, so plan for each part to be missing:
//       key: doc.key ('/works/OL8108334W');  title: doc.title, or 'Untitled';
//       authors: the names in doc.author_name joined with ', '. With more than three, the first three and
//         ' and 2 more' (or however many); with none, 'Unknown author';
//       year: doc.first_publish_year, or null;  coverId: doc.cover_i, or null.
//   readResults(json): { total: json.numFound, books: json.docs, each made a book with toBook }. Throw an
//     Error when json.docs is not an array: the answer is not a search result.
export function toBook(doc) {
  const names = Array.isArray(doc.author_name) ? doc.author_name : [];
  let authors;
  if (names.length === 0) authors = 'Unknown author';
  else if (names.length > 3) authors = `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
  else authors = names.join(', ');
  return {
    key: doc.key,
    title: doc.title || 'Untitled',
    authors,
    year: doc.first_publish_year ?? null,
    coverId: doc.cover_i ?? null,
  };
}

export function readResults(json) {
  if (!json || !Array.isArray(json.docs)) {
    throw new Error('The answer from Open Library is not a search result');
  }
  return { total: json.numFound, books: json.docs.map(toBook) };
}

// TODO 4: what the page shows. Each function returns a new array and leaves the one it is given as it was.
//   sortBooks(books, order): 'relevance' keeps Open Library's order. 'newest' and 'oldest' sort by year,
//     with the books that have no year at the end either way. 'title' sorts A to Z with
//     a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }). Any other order: as 'relevance'.
//   filterByYear(books, from, to): the books with a year from `from` to `to`, both included. from or to may
//     be null: no limit on that side. With both null, every book, even those with no year; with a limit, a
//     book with no year is left out.
//   countText(total, shown, query): the line above the results, with numbers written by
//     n.toLocaleString('en-IN') and the query trimmed:
//       total 0:            'No books found for "query".'
//       total 1:            '1 book found for "query".'
//       shown equal total:  '58 books found for "query".'
//       fewer shown:        '1,279 books found for "monsoon"; showing 24.'
export function sortBooks(books, order) {
  const copy = [...books];
  if (order === 'newest' || order === 'oldest') {
    const dir = order === 'newest' ? -1 : 1;
    return copy.sort((a, b) => {
      if (a.year === null && b.year === null) return 0;
      if (a.year === null) return 1;   // no year: always at the end
      if (b.year === null) return -1;
      return (a.year - b.year) * dir;
    });
  }
  if (order === 'title') {
    return copy.sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }));
  }
  return copy;
}

export function filterByYear(books, from, to) {
  const hasFrom = from !== null && from !== undefined;
  const hasTo = to !== null && to !== undefined;
  if (!hasFrom && !hasTo) return [...books];
  return books.filter((book) => {
    if (book.year === null || book.year === undefined) return false;
    if (hasFrom && book.year < from) return false;
    if (hasTo && book.year > to) return false;
    return true;
  });
}

export function countText(total, shown, query) {
  const q = String(query).trim();
  const n = (value) => value.toLocaleString('en-IN');
  if (total === 0) return `No books found for "${q}".`;
  if (total === 1) return `1 book found for "${q}".`;
  if (shown === total) return `${n(total)} books found for "${q}".`;
  return `${n(total)} books found for "${q}"; showing ${n(shown)}.`;
}
