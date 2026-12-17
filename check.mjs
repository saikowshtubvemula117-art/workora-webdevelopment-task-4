// check.mjs: checks your code the way a reviewer would.
//
// Run it in this folder:
//
//     node check.mjs
//
// Each line says PASS or FAIL, and a FAIL line says what came back instead. It reads your files fresh
// every time, so just run it again after a change. The checks read your HTML and CSS as text and call your
// JavaScript functions with values of their own, so they run without a browser. You do not need to change
// this file.

import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

const SECONDS = 5;                                // the most time one check may take
const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------- what the checks use
const CHECKS = [];

function check(name, fn) {
  CHECKS.push({ name, fn });
}

class Failed extends Error {}

function fail(message) {
  throw new Failed(message);
}

function show(value) {
  const text = inspect(value, { depth: 5, breakLength: Infinity, maxArrayLength: 40, maxStringLength: 200 });
  return text.length > 400 ? `${text.slice(0, 400)} (and more)` : text;
}

// expect(actual, wanted): the same value, compared all the way down (arrays and objects too).
function expect(actual, wanted, what = '') {
  if (!isDeepStrictEqual(actual, wanted)) {
    fail(`${what ? `${what}: ` : ''}got ${show(actual)}, expected ${show(wanted)}`);
  }
}

// ok(test, message): fail with the message when the test is false.
function ok(test, message) {
  if (!test) fail(message);
}

// near(actual, wanted): numbers equal to within a small tolerance (for sums of decimals).
function near(actual, wanted, what = '', tolerance = 1e-6) {
  if (typeof actual !== 'number' || !(Math.abs(actual - wanted) <= tolerance)) {
    fail(`${what ? `${what}: ` : ''}got ${show(actual)}, expected ${wanted}`);
  }
}

// throws(fn, what): the call must throw an Error; gives back its message.
function throws(fn, what) {
  try {
    fn();
  } catch (err) {
    if (err instanceof Failed || isTodo(err)) throw err;
    return String(err && err.message);
  }
  return fail(`${what}: expected an error, but it gave an answer instead`);
}

// randomFrom(0.5, 0.1): a stand-in for Math.random that gives these numbers in turn, then again.
function randomFrom(...values) {
  let i = 0;
  const random = () => {
    random.calls += 1;
    const v = values[i % values.length];
    i += 1;
    return v;
  };
  random.calls = 0;
  return random;
}

// fakeStorage(): a stand-in for localStorage. Like the real one, it keeps every value as text.
function fakeStorage(start = {}) {
  const data = new Map(Object.entries(start).map(([k, v]) => [k, String(v)]));
  return {
    data,
    get length() { return data.size; },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => (data.has(String(k)) ? data.get(String(k)) : null),
    setItem: (k, v) => { data.set(String(k), String(v)); },
    removeItem: (k) => { data.delete(String(k)); },
    clear: () => { data.clear(); },
  };
}

// load('./tasks.js'): your module, loaded fresh, or a message that says why it would not load.
async function load(file) {
  try {
    return await import(`${pathToFileURL(path.join(HERE, file)).href}?fresh=${Date.now()}`);
  } catch (err) {
    parentPort.postMessage({ type: 'fatal', text: `${file} could not be loaded, so no check ran.\n${describe(err)}` });
    setInterval(() => {}, 60000);              // wait here until the supervisor stops this thread
    return new Promise(() => {});
  }
}

function isTodo(err) {
  return err instanceof Error && /^TODO \d+/.test(err.message);
}

// Where an error happened in your files: "tasks.js line 42".
function whereIn(err) {
  for (const line of String(err && err.stack).split('\n')) {
    const m = line.match(/file:\/\/\/?(.+?):(\d+):\d+\)?$/);
    if (!m) continue;
    const name = path.basename(decodeURIComponent(m[1]).replace(/\?fresh=\d+$/, ''));
    if (name !== 'check.mjs') return `${name} line ${m[2]}`;
  }
  return '';
}

function describe(err) {
  if (err instanceof Failed) return err.message;
  if (isTodo(err)) return `not written yet: ${err.message}`;
  if (!(err instanceof Error)) return `your code threw ${show(err)}, not an Error`;
  const where = whereIn(err);
  let text = `${err.name}: ${err.message}${where ? ` (${where})` : ''}`;
  if (err.name === 'ReferenceError' && /\b(document|window|localStorage|requestAnimationFrame)\b/.test(err.message)) {
    text += '\nThe checks run without a page: keep code that uses the page in main.js';
  } else if (err.name === 'SyntaxError' && !where) {
    const at = String(err.stack).split('\n')[0];
    if (at.includes('file:')) text += `\nat ${at.replace(/^file:\/\/\/?/, '')}`;
  }
  return text;
}

// ---------------------------------------------------------------- reading your HTML and CSS files
// The checks read your files as text, the way a reviewer reads the source. They never open a browser, so
// what a page looks like is for you to test by hand (the test plan in the guide).

// fileText('index.html'): the text of a file in this folder, or a FAIL that says it is missing.
function fileText(file) {
  const full = path.join(HERE, file);
  if (!existsSync(full)) fail(`${file} is missing: it should be in this folder, next to check.mjs`);
  return readFileSync(full, 'utf8');
}

// fileExists('images/one.webp'), and fileSize('images/one.webp') in bytes.
function fileExists(file) {
  return existsSync(path.join(HERE, file));
}

function fileSize(file) {
  return statSync(path.join(HERE, file)).size;
}

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source',
  'track', 'wbr']);
const RAW_TAGS = new Set(['script', 'style', 'textarea', 'title']);
const TAG_RE = /<!--[\s\S]*?(?:-->|$)|<![^>]*>|<[/]([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*([/]?)>/g;
const ATTR_RE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '(c)', middot: '-' };

function decode(textIn) {
  return textIn.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, name) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return Number.isFinite(code) ? String.fromCodePoint(code) : all;
    }
    return ENTITIES[name.toLowerCase()] ?? all;
  });
}

// page('index.html'): the page as a tree. Each element is { tag, attrs, children, parent, line, file }, and
// the text between tags is kept as { text } children. find(), first() and text() below work on it.
// parseHtml(text, name) does the same for HTML that is not in a file, such as what a component draws.
function page(file) {
  return parseHtml(fileText(file), file);
}

function parseHtml(source, file) {
  const starts = [0];
  for (let i = source.indexOf('\n'); i !== -1; i = source.indexOf('\n', i + 1)) starts.push(i + 1);
  const lineOf = (index) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= index) lo = mid; else hi = mid - 1;
    }
    return lo + 1;
  };
  const root = { tag: '#document', attrs: {}, children: [], parent: null, line: 1, file };
  let node = root;
  let last = 0;
  const re = new RegExp(TAG_RE.source, 'g');
  for (let m = re.exec(source); m; m = re.exec(source)) {
    if (m.index > last) node.children.push({ text: decode(source.slice(last, m.index)) });
    last = re.lastIndex;
    if (m[1]) {
      const name = m[1].toLowerCase();
      for (let n = node; n && n !== root; n = n.parent) {
        if (n.tag === name) {
          node = n.parent;
          break;
        }
      }
    } else if (m[2]) {
      const name = m[2].toLowerCase();
      const attrs = {};
      for (const a of m[3].matchAll(ATTR_RE)) attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? '');
      const el = { tag: name, attrs, children: [], parent: node, line: lineOf(m.index), file };
      node.children.push(el);
      if (RAW_TAGS.has(name)) {
        const close = source.toLowerCase().indexOf(`</${name}`, last);
        const end = close === -1 ? source.length : close;
        el.children.push({ text: name === 'title' || name === 'textarea' ? decode(source.slice(last, end)) : source.slice(last, end) });
        last = close === -1 ? source.length : source.indexOf('>', close) + 1;
        re.lastIndex = last;
      } else if (!VOID_TAGS.has(name) && !m[4]) {
        node = el;
      }
    }
  }
  if (last < source.length) node.children.push({ text: decode(source.slice(last)) });
  return root;
}

function parseSelector(selector) {
  const steps = [];
  let comb = ' ';
  for (const token of selector.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/)) {
    if (token === '>') {
      comb = '>';
      continue;
    }
    const m = /^([a-zA-Z][\w-]*|\*)?((?:#[\w-]+|\.[\w-]+|\[[^\]]+\])*)$/.exec(token);
    if (!m) throw new Error(`check.mjs cannot read the selector "${selector}"`);
    const simple = { tag: m[1] && m[1] !== '*' ? m[1].toLowerCase() : null, id: null, classes: [], attrs: [] };
    for (const part of m[2].match(/#[\w-]+|\.[\w-]+|\[[^\]]+\]/g) || []) {
      if (part[0] === '#') simple.id = part.slice(1);
      else if (part[0] === '.') simple.classes.push(part.slice(1));
      else {
        const a = /^\[\s*([\w:-]+)\s*(?:([~^$*|]?=)\s*["']?([^"'\]]*)["']?\s*)?\]$/.exec(part);
        simple.attrs.push({ name: a[1].toLowerCase(), op: a[2] || null, value: a[3] ?? null });
      }
    }
    steps.push({ simple, comb });
    comb = ' ';
  }
  return steps;
}

function matchesSimple(el, s) {
  if (!el.tag || el.tag === '#document') return false;
  if (s.tag && el.tag !== s.tag) return false;
  if (s.id && el.attrs.id !== s.id) return false;
  const classes = (el.attrs.class || '').split(/\s+/);
  if (s.classes.some((c) => !classes.includes(c))) return false;
  return s.attrs.every(({ name, op, value }) => {
    if (!(name in el.attrs)) return false;
    const v = el.attrs[name];
    if (op === '=') return v === value;
    if (op === '^=') return v.startsWith(value);
    if (op === '$=') return v.endsWith(value);
    if (op === '*=') return v.includes(value);
    if (op === '~=') return v.split(/\s+/).includes(value);
    return true;
  });
}

function matchesAt(el, steps, i) {
  if (!matchesSimple(el, steps[i].simple)) return false;
  if (i === 0) return true;
  if (steps[i].comb === '>') return Boolean(el.parent) && matchesAt(el.parent, steps, i - 1);
  for (let p = el.parent; p; p = p.parent) if (matchesAt(p, steps, i - 1)) return true;
  return false;
}

function allElements(root) {
  const out = [];
  const walk = (n) => {
    for (const c of n.children || []) {
      if (c.tag) {
        out.push(c);
        walk(c);
      }
    }
  };
  walk(root);
  return out;
}

// find(root, 'section > h2'): every element inside root that matches, in page order. A selector is tags,
// #ids, .classes and [attributes] (also [attr="value"], ^= $= *= ~=), joined by spaces or >.
function find(root, selector) {
  const steps = parseSelector(selector);
  return allElements(root).filter((el) => matchesAt(el, steps, steps.length - 1));
}

// first(root, 'h1'): the first match, or null.
function first(root, selector) {
  return find(root, selector)[0] ?? null;
}

function rawText(n) {
  if (n.text !== undefined) return n.text;
  if (n.tag === 'script' || n.tag === 'style' || n.tag === 'template') return '';
  if (n.tag === 'br') return ' ';
  if (n.tag === 'img') return ` ${n.attrs.alt ?? ''} `;
  return n.children.map(rawText).join('');
}

// text(el): the words inside an element (with the alt text of images), runs of spaces made one.
function text(el) {
  return el ? rawText(el).replace(/\s+/g, ' ').trim() : '';
}

// at(el): "index.html line 12", for messages.
function at(el) {
  return `${el.file} line ${el.line}`;
}

// tagOf(el): a short picture of an element for messages, such as <img src="photo.webp">.
function tagOf(el) {
  const keys = ['id', 'class', 'href', 'src', 'name', 'type', 'for'].filter((k) => k in el.attrs);
  return `<${el.tag}${keys.map((k) => ` ${k}="${el.attrs[k]}"`).join('')}>`;
}

// css('style.css'): the rules of a style sheet, in order: { selectors, decls, media, line, file }. A rule
// inside @media keeps its condition in media (null outside); @keyframes and @font-face are left out.
// decls maps each property (lower case) to its last value, as written.
function css(file) {
  const source = fileText(file).replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const rules = [];
  let i = 0;
  const lineAt = (pos) => source.slice(0, pos).split('\n').length;
  const skipBlock = () => {
    let depth = 1;
    while (i < source.length && depth > 0) {
      if (source[i] === '{') depth += 1;
      else if (source[i] === '}') depth -= 1;
      i += 1;
    }
  };
  const readBlock = (media) => {
    while (i < source.length) {
      const open = source.indexOf('{', i);
      const close = source.indexOf('}', i);
      const semi = source.indexOf(';', i);
      if (close !== -1 && (open === -1 || close < open)) {
        i = close + 1;
        return;
      }
      if (open === -1) {
        i = source.length;
        return;
      }
      if (semi !== -1 && semi < open && source.slice(i, semi).trim().startsWith('@')) {
        i = semi + 1;
        continue;
      }
      const prelude = source.slice(i, open).trim();
      const line = lineAt(open);
      i = open + 1;
      if (/^@media/i.test(prelude)) {
        const inner = prelude.replace(/^@media\s*/i, '');
        readBlock(media ? `${media} and ${inner}` : inner);
        continue;
      }
      if (/^@(supports|layer|container)/i.test(prelude)) {
        readBlock(media);
        continue;
      }
      if (prelude.startsWith('@')) {
        skipBlock();
        continue;
      }
      const end = source.indexOf('}', i);
      const body = source.slice(i, end === -1 ? source.length : end);
      i = end === -1 ? source.length : end + 1;
      const decls = {};
      for (const part of body.split(';')) {
        const c = part.indexOf(':');
        if (c > 0) decls[part.slice(0, c).trim().toLowerCase()] = part.slice(c + 1).trim().replace(/\s+/g, ' ');
      }
      const selectors = prelude.split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
      rules.push({ selectors, decls, media, line, file });
    }
  };
  readBlock(null);
  return rules;
}

// rulesFor(rules, '.card'): the rules whose selector list has exactly this selector.
function rulesFor(rules, selector) {
  const wanted = selector.trim().replace(/\s+/g, ' ');
  return rules.filter((r) => r.selectors.includes(wanted));
}

// prop(rules, '.card', 'display'): the last value given to a property for a selector, outside media
// queries; prop(rules, '.card', 'display', 'min-width') looks only inside media queries whose condition
// includes that text. null when it is never set.
function prop(rules, selector, property, mediaText = null) {
  let value = null;
  for (const r of rulesFor(rules, selector)) {
    const inMedia = mediaText === null ? r.media === null : r.media !== null && r.media.includes(mediaText);
    if (inMedia && property in r.decls) value = r.decls[property];
  }
  return value;
}

// ---------------------------------------------------------------- the supervisor (the first thread)
// The checks run in a second thread, so a loop that never ends can be stopped after SECONDS and the
// checks after it still run.
function runFrom(from) {
  return new Promise((resolve) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { from }, stdout: true, stderr: true });
    let total = 0;
    let passed = 0;
    let current = null;
    let logs = [];
    let timer = null;
    let settled = false;
    const finish = (stoppedAt) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      resolve({ total, passed, stoppedAt });
    };
    const report = (good, name, detail) => {
      console.log(`  ${good ? 'PASS' : 'FAIL'}  ${name}`);
      if (detail) for (const line of detail.split('\n')) console.log(`        ${line}`);
      for (const line of logs.slice(0, 5)) console.log(`        console.log in your code: ${line}`);
      if (logs.length > 5) console.log(`        (and ${logs.length - 5} more console.log lines)`);
      logs = [];
    };
    worker.stdout.on('data', (d) => process.stdout.write(d));
    worker.stderr.on('data', (d) => process.stdout.write(d));
    worker.on('message', (m) => {
      if (m.type === 'total') total = m.n;
      if (m.type === 'done') finish(null);         // every check ran: stop the thread, even if a tool it used is open
      if (m.type === 'log') logs.push(m.text);
      if (m.type === 'fatal') {
        console.log(m.text);
        finish(null);
      }
      if (m.type === 'start') {
        current = m;
        clearTimeout(timer);
        timer = setTimeout(() => {
          report(false, m.name, `still running after ${SECONDS} seconds: look for a loop that never ends`);
          finish(m.i);
        }, SECONDS * 1000);
      }
      if (m.type === 'result') {
        clearTimeout(timer);
        current = null;
        if (m.ok) passed += 1;
        report(m.ok, m.name, m.detail);
      }
    });
    worker.on('error', (err) => {
      if (settled) return;
      if (current) {
        report(false, current.name, describe(err));
        finish(current.i);
      } else {
        console.log(describe(err));
        finish(null);
      }
    });
    worker.on('exit', () => {
      if (current && !settled) {
        report(false, current.name, 'it waited for something that never happened (a Promise that never settles?)');
        finish(current.i);
      } else {
        finish(null);
      }
    });
  });
}

if (isMainThread) {
  console.log('Checking your code\n');
  let from = 0;
  let total = 0;
  let passed = 0;
  for (;;) {
    const r = await runFrom(from);
    total = Math.max(total, r.total);
    passed += r.passed;
    if (r.stoppedAt === null) break;
    from = r.stoppedAt + 1;
  }
  if (total > 0) console.log(`\n${passed} of ${total} checks passed.`);
  process.exit(total > 0 && passed === total ? 0 : 1);
}

// ---------------------------------------------------------------- the checks (the second thread)
for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
  console[level] = (...args) => parentPort.postMessage({
    type: 'log', text: args.map((a) => (typeof a === 'string' ? a : show(a))).join(' ').slice(0, 300),
  });
}

// Page Turner: the page (index.html), the books (books.js), Open Library (api.js) and the page script (main.js).
const html = () => page('index.html');

// An answer shaped like Open Library's, made up for the checks.
const answer = () => ({
  numFound: 1279,
  docs: [
    { key: '/works/OL1W', title: 'Monsoon Letters', author_name: ['Anjali Kurup'], first_publish_year: 2011, cover_i: 101 },
    { key: '/works/OL2W', title: 'the clockmaker', author_name: ['Farid Qureshi'], first_publish_year: 1987 },
    { key: '/works/OL3W', title: 'Paper Boats', author_name: ['Joseph Mathew'], cover_i: 103 },
    { key: '/works/OL4W', title: 'Ferry at Dusk', author_name: ['Kavitha Rao', 'Imran Ali', 'Sunil Das', 'Maria Pinto', 'Ravi Menon'],
      first_publish_year: 2008, cover_i: 104 },
  ],
});

const book = (key, title, year) => ({ key, title, authors: 'Someone', year, coverId: null });
const shelf = () => [book('a', 'Monsoon Letters', 2011), book('b', 'the clockmaker', 1987), book('c', 'Paper Boats', null),
  book('d', 'Ferry at Dusk', 2008), book('e', 'arithmetic for all', 1987)];

// A stand-in for fetch: notes what it was called with, then answers like a Response would.
function fakeFetch(status, body) {
  const calls = [];
  const fn = async (url, options) => {
    calls.push({ url, options });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.calls = calls;
  return fn;
}

// main.js without its comments, so a TODO comment that names a call does not count as one.
const script = () => fileText('main.js').replace(/[/][*][\s\S]*?[*][/]/g, '').replace(/^\s*[/][/].*$/gm, '');

// ---------------------------------------------------------------- the page (given, and TODO 1)
check('the head is complete, and results and status are in the page', () => {
  const doc = html();
  ok(first(doc, 'html[lang]') && first(doc, 'meta[name="viewport"]') && first(doc, 'title')
    && first(doc, 'meta[name="description"]'), 'a line of the head is missing');
  ok(first(doc, 'script[type="module"][src="main.js"]'), 'no <script type="module" src="main.js">');
  ok(first(doc, 'ul#results') && first(doc, '#status[role="status"]'), 'ul#results or #status (role="status") is missing');
});

check('the search form: role="search", a labelled search box that is required, and a Search button', () => {
  const doc = html();
  const form = first(doc, 'form#search');
  ok(form, 'no <form id="search"> yet (TODO 1)');
  ok(form.attrs.role === 'search', `${at(form)}: add role="search", so screen readers can jump to it`);
  const box = first(form, 'input#query');
  if (!box) fail('the form has no <input id="query"> (TODO 1)');
  ok(box.attrs.type === 'search' && 'required' in box.attrs, `${at(box)}: the box should be type="search" and required`);
  ok(find(doc, 'label').some((l) => l.attrs.for === 'query'), 'no <label for="query"> for the box (TODO 1)');
  ok(first(form, 'button[type="submit"]'), 'the form needs a <button type="submit">Search</button> (TODO 1)');
});

check('the sort list: a labelled select#sort with relevance, newest, oldest and title', () => {
  const doc = html();
  const select = first(doc, 'select#sort');
  ok(select, 'no <select id="sort"> yet (TODO 1)');
  ok(find(doc, 'label').some((l) => l.attrs.for === 'sort'), 'no <label for="sort"> (TODO 1)');
  expect(find(select, 'option').map((o) => o.attrs.value), ['relevance', 'newest', 'oldest', 'title'], 'the values of its options');
});

check('the years: two labelled number boxes, #from and #to, from 1400 to 2100', () => {
  const doc = html();
  for (const id of ['from', 'to']) {
    const box = first(doc, `input#${id}`);
    if (!box) fail(`no <input id="${id}"> yet (TODO 1)`);
    ok(box.attrs.type === 'number', `${at(box)}: #${id} should be type="number"`);
    ok(box.attrs.min === '1400' && box.attrs.max === '2100', `${at(box)}: give #${id} min="1400" and max="2100"`);
    ok(find(doc, 'label').some((l) => l.attrs.for === id), `no <label for="${id}"> (TODO 1)`);
  }
});

// ---------------------------------------------------------------- the addresses (TODO 2)
check('searchUrl asks Open Library for the query, only the fields it needs, and LIMIT books', async () => {
  const { searchUrl, FIELDS, LIMIT } = await load('./books.js');
  const url = new URL(searchUrl('monsoon'));
  expect(`${url.origin}${url.pathname}`, 'https://openlibrary.org/search.json', 'the address before the ?');
  expect(url.searchParams.get('q'), 'monsoon', 'q');
  expect((url.searchParams.get('fields') || '').split(','), FIELDS, 'fields, split at the commas');
  expect(url.searchParams.get('limit'), String(LIMIT), 'limit');
});

check('searchUrl trims the query, encodes spaces and symbols, and throws on an empty one', async () => {
  const { searchUrl } = await load('./books.js');
  const url = searchUrl('  tea & toast ');
  expect(new URL(url).searchParams.get('q'), 'tea & toast', "q for '  tea & toast '");
  ok(!/[ ]/.test(url) && url.includes('%26'), `the address should have no spaces and & as %26: ${url}`);
  for (const empty of ['', '   ']) throws(() => searchUrl(empty), `searchUrl('${empty}')`);
});

check('coverUrl gives the cover address in the size asked for, and null with no cover', async () => {
  const { coverUrl } = await load('./books.js');
  expect(coverUrl(179647), 'https://covers.openlibrary.org/b/id/179647-M.jpg', 'coverUrl(179647)');
  expect(coverUrl(179647, 'L'), 'https://covers.openlibrary.org/b/id/179647-L.jpg', "coverUrl(179647, 'L')");
  expect(coverUrl(null), null, 'coverUrl(null)');
  expect(coverUrl(undefined), null, 'coverUrl(undefined)');
});

// ---------------------------------------------------------------- the answer (TODO 3)
check('toBook turns a full result into { key, title, authors, year, coverId }', async () => {
  const { toBook } = await load('./books.js');
  expect(toBook(answer().docs[0]),
    { key: '/works/OL1W', title: 'Monsoon Letters', authors: 'Anjali Kurup', year: 2011, coverId: 101 }, 'toBook of a full result');
});

check('toBook copes with missing parts, and with many authors', async () => {
  const { toBook } = await load('./books.js');
  expect(toBook({ key: '/works/OL9W' }), { key: '/works/OL9W', title: 'Untitled', authors: 'Unknown author', year: null, coverId: null },
    'toBook of a result with only a key');
  expect(toBook(answer().docs[3]).authors, 'Kavitha Rao, Imran Ali, Sunil Das and 2 more', 'the authors of a book with five');
  expect(toBook({ key: 'k', author_name: ['A. Bose', 'R. Bose'] }).authors, 'A. Bose, R. Bose', 'the authors of a book with two');
});

check('readResults gives { total, books }, and throws when the answer has no docs', async () => {
  const { readResults } = await load('./books.js');
  const result = readResults(answer());
  expect(result.total, 1279, 'total');
  expect(result.books.map((b) => b.title), ['Monsoon Letters', 'the clockmaker', 'Paper Boats', 'Ferry at Dusk'], 'the titles');
  expect(result.books[2].year, null, 'the year of a result without first_publish_year');
  for (const bad of [{}, { docs: 'none' }, null]) throws(() => readResults(bad), `readResults(${JSON.stringify(bad)})`);
});

// ---------------------------------------------------------------- sorting, years, count (TODO 4)
check('sortBooks by year: newest and oldest first, the books with no year last', async () => {
  const { sortBooks } = await load('./books.js');
  expect(sortBooks(shelf(), 'newest').map((b) => b.key), ['a', 'd', 'b', 'e', 'c'], "sortBooks(shelf, 'newest')");
  expect(sortBooks(shelf(), 'oldest').map((b) => b.key), ['b', 'e', 'd', 'a', 'c'], "sortBooks(shelf, 'oldest')");
});

check('sortBooks by title ignores capitals; relevance and other orders keep the order', async () => {
  const { sortBooks } = await load('./books.js');
  expect(sortBooks(shelf(), 'title').map((b) => b.key), ['e', 'd', 'a', 'c', 'b'], "sortBooks(shelf, 'title')");
  expect(sortBooks(shelf(), 'relevance').map((b) => b.key), ['a', 'b', 'c', 'd', 'e'], "sortBooks(shelf, 'relevance')");
  expect(sortBooks(shelf(), 'colour').map((b) => b.key), ['a', 'b', 'c', 'd', 'e'], "sortBooks(shelf, 'colour')");
  const before = shelf();
  const sorted = sortBooks(before, 'newest');
  expect(before.map((b) => b.key), ['a', 'b', 'c', 'd', 'e'], 'the array given to sortBooks, afterwards');
  ok(sorted !== before, 'sortBooks returned the array it was given: sort a copy, [...books]');
});

check('filterByYear keeps the years from..to, both included, and treats null as no limit', async () => {
  const { filterByYear } = await load('./books.js');
  expect(filterByYear(shelf(), 1987, 2008).map((b) => b.key), ['b', 'd', 'e'], 'filterByYear(shelf, 1987, 2008)');
  expect(filterByYear(shelf(), 2000, null).map((b) => b.key), ['a', 'd'], 'filterByYear(shelf, 2000, null)');
  expect(filterByYear(shelf(), null, 1990).map((b) => b.key), ['b', 'e'], 'filterByYear(shelf, null, 1990)');
  expect(filterByYear(shelf(), null, null).map((b) => b.key), ['a', 'b', 'c', 'd', 'e'], 'filterByYear(shelf, null, null)');
});

check('countText: none found, one, all shown, and fewer shown, with Indian digit grouping', async () => {
  const { countText } = await load('./books.js');
  expect(countText(0, 0, ' zzzz '), 'No books found for "zzzz".', "countText(0, 0, ' zzzz ')");
  expect(countText(1, 1, 'dune'), '1 book found for "dune".', "countText(1, 1, 'dune')");
  expect(countText(58, 58, 'tea'), '58 books found for "tea".', "countText(58, 58, 'tea')");
  expect(countText(1279, 24, 'monsoon'), '1,279 books found for "monsoon"; showing 24.', "countText(1279, 24, 'monsoon')");
  expect(countText(123456, 24, 'india'), '1,23,456 books found for "india"; showing 24.', "countText(123456, 24, 'india')");
});

// ---------------------------------------------------------------- Open Library (TODOs 5 and 6)
check('fetchBooks asks for searchUrl(query), passes the signal on, and gives { total, books }', async () => {
  const { fetchBooks } = await load('./api.js');
  const { searchUrl } = await load('./books.js');
  const fetcher = fakeFetch(200, answer());
  const signal = new AbortController().signal;
  const result = await fetchBooks('monsoon', { fetcher, signal });
  ok(fetcher.calls.length === 1, `fetchBooks called fetcher ${fetcher.calls.length} times: once is right`);
  expect(fetcher.calls[0].url, searchUrl('monsoon'), 'the address fetcher was called with');
  ok(fetcher.calls[0].options && fetcher.calls[0].options.signal === signal, 'pass { signal } to fetcher as its second argument');
  expect(result.total, 1279, 'total');
  expect(result.books.length, 4, 'the number of books');
});

check('fetchBooks throws an HttpError with the status when the answer is not ok', async () => {
  const { fetchBooks, HttpError } = await load('./api.js');
  for (const status of [404, 503]) {
    let caught = null;
    try {
      await fetchBooks('monsoon', { fetcher: fakeFetch(status, { error: 'busy' }) });
    } catch (err) {
      caught = err;
    }
    if (caught && /^TODO/.test(caught.message)) throw caught;
    ok(caught instanceof HttpError, `an answer with status ${status} should throw new HttpError(${status})`);
    expect(caught.status, status, 'the status of the HttpError');
  }
});

check('describeError: nothing for a cancelled search, and plain words for each kind of failure', async () => {
  const { describeError, HttpError } = await load('./api.js');
  expect(describeError(new DOMException('cancelled', 'AbortError')), null, 'describeError of an AbortError');
  expect(describeError(new TypeError('Failed to fetch')), 'Could not reach Open Library. Check your internet connection, then try again.',
    'describeError of a TypeError');
  expect(describeError(new HttpError(503)), 'Open Library is having trouble right now (error 503). Try again in a minute.',
    'describeError(new HttpError(503))');
  expect(describeError(new HttpError(429)), 'Open Library has had a lot of searches from here. Wait a minute, then try again.',
    'describeError(new HttpError(429))');
  expect(describeError(new HttpError(404)), 'The search did not work (error 404). Try other words.', 'describeError(new HttpError(404))');
  expect(describeError(new Error('odd')), 'Something went wrong: odd', "describeError(new Error('odd'))");
});

// ---------------------------------------------------------------- the page script (TODOs 7 and 8)
check('main.js never puts text in with innerHTML, outerHTML or insertAdjacentHTML', () => {
  fileText('main.js').split('\n').forEach((line, i) => {
    if (/^\s*[/][/]/.test(line)) return;
    if (/[.](innerHTML|outerHTML)\s*[+]?=(?!=)/.test(line) && !/innerHTML\s*=\s*(''|"")\s*;?\s*$/.test(line)) {
      fail(`main.js line ${i + 1}: titles and names come from the internet; innerHTML would run any HTML in them. Use textContent`);
    }
    if (/insertAdjacentHTML|document[.]write/.test(line)) fail(`main.js line ${i + 1}: build elements with createElement instead`);
  });
});

check('bookCard builds the card with createElement: an li, an img with alt, size and lazy loading, an h3', () => {
  const code = script();
  ok(/createElement\(\s*['"]li['"]\s*\)/.test(code) && /createElement\(\s*['"]h3['"]\s*\)/.test(code),
    "bookCard() does not build the li and the h3 with document.createElement yet (TODO 7)");
  ok(/createElement\(\s*['"]img['"]\s*\)/.test(code), "bookCard() does not make the img with createElement('img') yet (TODO 7)");
  ok(/[.]alt\s*=|setAttribute\(\s*['"]alt['"]/.test(code), 'give the img an alt (TODO 7)');
  ok(/[.]width\s*=|setAttribute\(\s*['"]width['"]/.test(code), 'give the img a width and a height, so the cards do not jump as covers load (TODO 7)');
  ok(/[.]loading\s*=\s*['"]lazy['"]|setAttribute\(\s*['"]loading['"]\s*,\s*['"]lazy['"]/.test(code),
    "give the img loading 'lazy', so covers far down load only when needed (TODO 7)");
});

check('showBooks filters and sorts the last answer, then counts: filterByYear, sortBooks, countText', () => {
  const code = script();
  for (const name of ['filterByYear', 'sortBooks', 'countText']) {
    ok(new RegExp(`${name}\\s*\\(`).test(code), `main.js does not call ${name} yet: showBooks() should (TODO 7)`);
  }
});

check('search shows a loading state, cancels the search before it, and explains failures', () => {
  const code = script();
  ok(/fetchBooks\s*\(/.test(code), 'main.js does not call fetchBooks yet: search() should (TODO 8)');
  ok(/aria-busy/.test(code), "search() should set aria-busy on the results while it waits (TODO 8)");
  ok(/new\s+AbortController\s*\(/.test(code) && /[.]abort\s*\(/.test(code),
    'search() should cancel the search before it: controller?.abort(), then a new AbortController (TODO 8)');
  ok(/describeError\s*\(/.test(code), 'search() should show describeError(err) when the search fails (TODO 8)');
});

parentPort.postMessage({ type: 'total', n: CHECKS.length });
for (let i = workerData.from; i < CHECKS.length; i += 1) {
  const { name, fn } = CHECKS[i];
  parentPort.postMessage({ type: 'start', i, name });
  let detail = null;
  try {
    await fn();
  } catch (err) {
    detail = describe(err);
  }
  parentPort.postMessage({ type: 'result', i, name, ok: detail === null, detail });
}
parentPort.postMessage({ type: 'done' });
