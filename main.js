// main.js: the page. It sends a search when the form is sent, shows the books as cards, and sorts and
// filters them without a new search. TODOs 7 and 8 are here; everything else is written for you.
import { sortBooks, filterByYear, countText, coverUrl } from './books.js';
import { fetchBooks, describeError } from './api.js';

const $ = (selector) => document.querySelector(selector);
const params = new URLSearchParams(location.search);

let found = { total: 0, books: [] };  // the last answer, so sorting and the years need no new search
let lastQuery = '';                    // the words of the last search, for the count and Try again
let controller = null;                 // the AbortController of the search in progress, if any

// ---------------------------------------------------------------- demo mode (written for you)
// ?demo in the address: made-up books from sample-search.json, with no internet. ?demo=slow waits two
// seconds first, to show the loading state; ?demo=fail answers with error 503, to show the error state.
const DEMO = params.get('demo');

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('The search was cancelled', 'AbortError'));
    });
  });
}

async function demoFetch(url, { signal } = {}) {
  if (DEMO === 'slow') await wait(2000, signal);
  if (DEMO === 'fail') return new Response('Busy', { status: 503 });
  const words = new URL(url).searchParams.get('q').toLowerCase().split(/\s+/);
  const sample = await (await fetch('sample-search.json', { signal })).json();
  const docs = sample.docs.filter((doc) => {
    const text = [doc.title, ...(doc.author_name || []), ...(doc.subject || [])].join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  });
  return Response.json({ numFound: docs.length, docs });
}

const fetcher = DEMO === null ? fetch : demoFetch;

// Where a book's cover and page are: the real ones, or the drawn covers of the demo books.
function coverSrc(book) {
  if (book.coverId === null) return 'images/no-cover.svg';
  return DEMO === null ? coverUrl(book.coverId, 'M') : `images/demo/${book.coverId}.svg`;
}

function bookHref(book) {
  return DEMO === null ? `https://openlibrary.org${book.key}` : null;
}

// The years in the two boxes: a number, or null for an empty box.
function yearIn(selector) {
  const value = $(selector).value.trim();
  return value === '' ? null : Number(value);
}

function say(message, kind = 'info') {
  $('#status').textContent = message;
  $('#status').dataset.kind = kind;
}

// ---------------------------------------------------------------- TODO 7: the cards

// TODO 7: two functions. Build with document.createElement and put every word in with textContent: titles
// and names come from the internet, so they must never be read as HTML.
//   bookCard(book): an li with class "book", holding in this order:
//     - an img: src coverSrc(book), alt '' (the title is right below it, so a screen reader would only
//       hear it twice), width 180, height 270 and loading 'lazy' (covers lower down load only when needed);
//     - an h3 with the title; a p with class "by" with the authors; a p with class "year" with
//       `First published ${book.year}`, or 'Year not known' when book.year is null;
//     - when bookHref(book) is not null, an a with that href and the words 'See it on Open Library'.
//   showBooks(): the books of the last search, filtered and sorted as the controls say:
//     const books = sortBooks(filterByYear(found.books, yearIn('#from'), yearIn('#to')), $('#sort').value);
//     then $('#results').replaceChildren(...books.map(bookCard)), and say(countText(found.total,
//     books.length, lastQuery)).
function bookCard(book) {
  const li = document.createElement('li');
  li.className = 'book';

  const img = document.createElement('img');
  img.src = coverSrc(book);
  img.alt = '';
  img.width = 180;
  img.height = 270;
  img.loading = 'lazy';

  const title = document.createElement('h3');
  title.textContent = book.title;

  const by = document.createElement('p');
  by.className = 'by';
  by.textContent = book.authors;

  const year = document.createElement('p');
  year.className = 'year';
  year.textContent = book.year === null ? 'Year not known' : `First published ${book.year}`;

  li.append(img, title, by, year);

  const href = bookHref(book);
  if (href !== null) {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = 'See it on Open Library';
    li.append(link);
  }
  return li;
}

function showBooks() {
  const books = sortBooks(filterByYear(found.books, yearIn('#from'), yearIn('#to')), $('#sort').value);
  $('#results').replaceChildren(...books.map(bookCard));
  say(countText(found.total, books.length, lastQuery));
}

// ---------------------------------------------------------------- TODO 8: the search

// TODO 8: search(query), an async function, in four parts:
//   1. Cancel the search before it, if one is still running (controller?.abort()), then make a new
//      AbortController for this one and keep it in controller.
//   2. The loading state: $('#results').setAttribute('aria-busy', 'true'), $('#retry').hidden = true and
//      say(`Searching for "${query.trim()}"...`). The Search button stays on: a new search cancels this one.
//   3. try: found = await fetchBooks(query, { fetcher, signal: controller.signal }); lastQuery = query;
//      showBooks(). catch (err): const message = describeError(err). null means a newer search took over:
//      stop there. Otherwise empty the results, say(message, 'error') and show the Try again button.
//   4. finally, only if controller is still this search's controller (a newer one may have started): set
//      aria-busy back to 'false'.
async function search(query) {
  controller?.abort();
  controller = new AbortController();
  const mine = controller;

  $('#results').setAttribute('aria-busy', 'true');
  $('#retry').hidden = true;
  say(`Searching for "${query.trim()}"...`);

  try {
    found = await fetchBooks(query, { fetcher, signal: mine.signal });
    lastQuery = query;
    showBooks();
  } catch (err) {
    const message = describeError(err);
    if (message === null) return;   // a newer search took over
    $('#results').replaceChildren();
    say(message, 'error');
    $('#retry').hidden = false;
  } finally {
    if (controller === mine) $('#results').setAttribute('aria-busy', 'false');
  }
}

// ---------------------------------------------------------------- starting up (written for you)

// A TODO that is not written yet: say so at the bottom of the page. The note keeps the earliest TODO.
let shownTodo = Infinity;
function showProblem(err) {
  const box = $('#todo-note');
  const todo = /^TODO (\d+)/.exec(err.message);
  if (todo && Number(todo[1]) > shownTodo) return;
  if (todo) shownTodo = Number(todo[1]);
  box.textContent = todo
    ? `${err.message}. Write it, save, and reload the page. node check.mjs shows what it must do.`
    : `Something went wrong: ${err.message}. Press F12 and open the Console to see where.`;
  box.hidden = false;
}

// Search, and keep the words in the address (?q=monsoon), so a refresh or a shared link searches again.
function searchFromForm(query) {
  const address = new URL(location.href);
  address.searchParams.set('q', query.trim());
  history.replaceState(null, '', address);
  search(query).catch(showProblem);
}

function start() {
  if (!$('#search') || !$('#query') || !$('#sort') || !$('#from') || !$('#to')) {
    throw new Error('TODO 1: the search form and the controls are not in index.html yet');
  }
  $('#search').addEventListener('submit', (event) => {
    event.preventDefault();
    if ($('#query').value.trim() === '') {
      say('Type a title, an author or a subject first.', 'error');
      return;
    }
    searchFromForm($('#query').value);
  });
  for (const selector of ['#sort', '#from', '#to']) {
    $(selector).addEventListener('input', () => {
      if (lastQuery) {
        try {
          showBooks();
        } catch (err) {
          showProblem(err);
        }
      }
    });
  }
  $('#retry').addEventListener('click', () => searchFromForm($('#query').value));
  if (params.get('q')) {
    $('#query').value = params.get('q');
    search(params.get('q')).catch(showProblem);
  }
}

try {
  start();
} catch (err) {
  showProblem(err);
}
window.pageTurner = { get found() { return found; } };     // type pageTurner.found in the Console
