# Page Turner

A page that searches the free Open Library catalogue and shows each book's cover, title, authors and first year, with sorting, a year filter, a loading state and clear error messages.

**Built for:** Workora Web Development, Task 4 (Book Finder with a Public API)

**See it live:** PASTE YOUR LIVE ADDRESS HERE

![Page Turner in a browser](screenshot.png)

## What it does

- Search Open Library by title, author or subject, with fetch() and async/await
- Cards with the cover, the title, the authors and the year each book first came out
- Sort by best match, year or title, and keep only the years you choose, with no new search
- A loading state, a message when nothing matches, and plain words and a Try again button when the search fails
- An older search is cancelled when a new one starts
- A demo mode (?demo) with made-up books, for testing without the internet

## Running it locally

You need Node.js 20 or newer for the small web server and the checks. There is nothing to install with npm.

1. In this folder, run `node serve.mjs`.
2. Open http://localhost:8080 in your browser.
3. Add `?demo` to the address to try it with made-up books and no internet (`?demo=slow`, `?demo=fail`).
4. Run the checks: `node check.mjs`.

## How I checked it

- `node check.mjs` runs the checks that came with the task.
- WRITE ONE OR TWO LINES ON WHAT ELSE YOU TESTED BY HAND.

## What this project taught me

WRITE TWO OR THREE SENTENCES IN YOUR OWN WORDS: WHAT WAS NEW, WHAT WAS HARD, WHAT YOU WOULD DO NEXT.
