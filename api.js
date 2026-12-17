// api.js: talking to Open Library. fetchBooks asks for the books; describeError turns what went wrong into
// words for the page. The function that does the fetching comes in as an argument (fetcher): the page
// passes the browser's fetch, and check.mjs passes stand-ins that answer at once, or fail on purpose.
import { searchUrl, readResults } from './books.js';

// An answer that came back, but with an error status such as 404 or 503.
export class HttpError extends Error {
  constructor(status) {
    super(`Open Library answered with error ${status}`);
    this.name = 'HttpError';
    this.status = status;
  }
}

// TODO 5: fetchBooks(query, { fetcher, signal }): an async function that gives back { total, books }.
//   1. const response = await fetcher(searchUrl(query), { signal }); call fetcher just like that, as a plain
//      function (the browser's fetch refuses to run as a method of another object). signal lets a newer
//      search cancel this one.
//   2. response.ok is false when Open Library answered with an error status: throw new HttpError(response.status).
//   3. Otherwise return readResults(await response.json()).
// fetcher is fetch when the page does not pass one: the default value in the parameters below does that.
export async function fetchBooks(query, { fetcher = fetch, signal } = {}) {
  const response = await fetcher(searchUrl(query), { signal });
  if (!response.ok) throw new HttpError(response.status);
  return readResults(await response.json());
}

// TODO 6: describeError(err): the words the page shows for what went wrong, or null to show nothing.
//   - err.name is 'AbortError': a newer search cancelled this one, so null.
//   - an HttpError (err instanceof HttpError), by err.status:
//       429:         'Open Library has had a lot of searches from here. Wait a minute, then try again.'
//       500 or more: `Open Library is having trouble right now (error ${err.status}). Try again in a minute.`
//       any other:   `The search did not work (error ${err.status}). Try other words.`
//   - a TypeError (err instanceof TypeError): fetch could not reach the server at all:
//       'Could not reach Open Library. Check your internet connection, then try again.'
//   - anything else: `Something went wrong: ${err.message}`
export function describeError(err) {
  if (err.name === 'AbortError') return null;
  if (err instanceof HttpError) {
    if (err.status === 429) return 'Open Library has had a lot of searches from here. Wait a minute, then try again.';
    if (err.status >= 500) return `Open Library is having trouble right now (error ${err.status}). Try again in a minute.`;
    return `The search did not work (error ${err.status}). Try other words.`;
  }
  if (err instanceof TypeError) return 'Could not reach Open Library. Check your internet connection, then try again.';
  return `Something went wrong: ${err.message}`;
}
