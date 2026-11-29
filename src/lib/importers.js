// Bring a library in from another app: Goodreads (CSV export), Letterboxd (export .zip or its CSVs) and
// BoardGameGeek (collection XML, fetched on the server by username). Each parser turns the export into
// "import rows", plain items the server can save:
//   { type, title, creator, year, status, rating, dateAdded, dateFinished, tags, owned, body, details, lookup }
// `lookup` holds what the server uses to find the cover and details (an ISBN, a BGG id). Pure functions, shared
// by the Manage page (in the browser) and the server, and covered by scripts/importers.test.mjs.

/** RFC 4180 CSV → array of rows (arrays of strings). Handles quotes, "" escapes, newlines in quotes, CRLF and a BOM. */
export function parseCsv(text) {
  const s = String(text || '').replace(/^﻿/, '');
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

/** CSV with a header row → array of objects keyed by header. */
export function csvObjects(text) {
  const [head, ...rows] = parseCsv(text);
  if (!head) return [];
  const keys = head.map((h) => h.trim());
  return rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const decode = (s) => String(s).replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
  return ENTITIES[e.toLowerCase()] ?? m;
});

/** A review written with a little HTML (Goodreads, Letterboxd) → plain text with paragraphs. */
export function reviewText(html) {
  return decode(String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<\/?(i|em)>/gi, '_')
    .replace(/<\/?(b|strong)>/gi, '**')
    .replace(/<[^>]+>/g, ''))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** "2023/05/14", "2023-05-14", "2023-05-14 10:00:00" → "2023-05-14", else null. */
export function isoDate(v) {
  const m = String(v || '').trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (!m) return null;
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

const halfStars = (n) => (Number.isFinite(n) && n > 0 ? Math.max(0.5, Math.min(5, Math.round(n * 2) / 2)) : null);
const latest = (a, b) => (!a ? b : !b ? a : a > b ? a : b);
const earliest = (a, b) => (!a ? b : !b ? a : a < b ? a : b);

/** Comparable title: lowercase, no leading article, letters and digits only. Used to spot duplicates. */
export function titleKey(title) {
  return String(title || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/^(the|a|an)\s+/, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
}

/** Is this import row already on the shelf? Same type, same title, and the same year (or one side has none). */
export function sameItem(a, b) {
  if (a.type !== b.type || titleKey(a.title) !== titleKey(b.title)) return false;
  const ya = parseInt(a.year, 10), yb = parseInt(b.year, 10);
  return !Number.isFinite(ya) || !Number.isFinite(yb) || Math.abs(ya - yb) <= 1;
}

// ───────────────────────── Goodreads ─────────────────────────
// My Books → Import and export → Export Library. One CSV, one row per book.

const GR_BUILT_IN = new Set(['read', 'currently-reading', 'to-read']);

/** Goodreads puts the series in the title: "The Way of Kings (The Stormlight Archive, #1)". */
export function splitSeries(title) {
  const m = String(title || '').match(/^(.*?)\s*\(([^()]*?),?\s*#\s*([\d.]+)\)\s*$/);
  return m ? { title: m[1].trim(), series: m[2].trim(), number: m[3] } : { title: String(title || '').trim() };
}

const unquoteIsbn = (v) => String(v || '').replace(/^="?|"$/g, '').replace(/[^0-9Xx]/g, '').toUpperCase();

export function isGoodreadsCsv(text) {
  const head = parseCsv(String(text || '').split(/\r?\n/, 1)[0])[0] || [];
  return head.includes('Exclusive Shelf') && head.includes('Title');
}

export function parseGoodreads(text) {
  return csvObjects(text).filter((r) => r.Title).map((r) => {
    const shelf = (r['Exclusive Shelf'] || '').toLowerCase();
    const status = shelf === 'read' ? 'finished'
      : shelf === 'currently-reading' ? 'in-progress'
      : /dnf|did-?not-?finish|abandon|gave-?up|stopped/.test(shelf) ? 'abandoned'
      : 'want';
    const { title, series } = splitSeries(r.Title);
    const tags = (r.Bookshelves || '').split(',').map((t) => t.trim()).filter((t) => t && !GR_BUILT_IN.has(t));
    if (shelf && !GR_BUILT_IN.has(shelf) && !tags.includes(shelf)) tags.unshift(shelf);
    const isbn13 = unquoteIsbn(r.ISBN13), isbn10 = unquoteIsbn(r.ISBN);
    const pages = parseInt(r['Number of Pages'], 10);
    const authors = [r.Author, ...(r['Additional Authors'] || '').split(',')].map((a) => a.trim()).filter(Boolean);
    return {
      type: 'book',
      title,
      creator: authors.slice(0, 3).join(', '),
      year: r['Original Publication Year'] || r['Year Published'] || '',
      status,
      rating: halfStars(Number(r['My Rating'])),
      dateAdded: isoDate(r['Date Added']),
      dateFinished: status === 'finished' ? isoDate(r['Date Read']) : null,
      tags: series ? [...tags, series] : tags,
      owned: Number(r['Owned Copies']) > 0 || undefined,
      body: reviewText(r['My Review']),
      details: {
        pages: Number.isFinite(pages) && pages > 0 ? pages : undefined,
        isbn: isbn13 || isbn10 || undefined,
        publisher: r.Publisher || undefined,
      },
      lookup: { isbn: isbn13 || isbn10 || '', author: r.Author || '' },
      from: { name: 'Goodreads', id: r['Book Id'] || '', url: r['Book Id'] ? `https://www.goodreads.com/book/show/${r['Book Id']}` : '' },
    };
  });
}

// ───────────────────────── Letterboxd ─────────────────────────
// Settings → Data → Export your data: a .zip of CSVs. The ones we read:
//   watched.csv   Date, Name, Year, Letterboxd URI                     (every film marked watched)
//   diary.csv     Date, Name, Year, Letterboxd URI, Rating, Rewatch, Tags, Watched Date
//   ratings.csv   Date, Name, Year, Letterboxd URI, Rating
//   reviews.csv   …diary columns…, Review
//   watchlist.csv Date, Name, Year, Letterboxd URI
// Diary entries have their own URIs, so films are matched across files by name + year.

/** Which Letterboxd CSV is this? From the file name, else from its columns. */
export function letterboxdKind(name, text) {
  const base = String(name || '').toLowerCase().split('/').pop();
  if (String(name || '').toLowerCase().includes('deleted/')) return null;
  if (String(name || '').toLowerCase().includes('lists/') || base.startsWith('likes') || String(name || '').includes('likes/')) return null;
  const known = ['watched', 'diary', 'ratings', 'reviews', 'watchlist'].find((k) => base === `${k}.csv`);
  if (known) return known;
  if (!base.endsWith('.csv')) return null;
  const head = parseCsv(String(text || '').split(/\r?\n/, 1)[0])[0] || [];
  if (!head.includes('Letterboxd URI') || !head.includes('Name')) return null;
  if (head.includes('Review')) return 'reviews';
  if (head.includes('Watched Date')) return 'diary';
  if (head.includes('Rating')) return 'ratings';
  return base.includes('watchlist') ? 'watchlist' : 'watched';
}

/** files: [{ name, text }] (the CSVs from the zip, or picked one by one) → import rows. */
export function parseLetterboxd(files) {
  const films = new Map();
  const film = (r) => {
    const key = `${titleKey(r.Name)}|${r.Year || ''}`;
    if (!films.has(key)) films.set(key, { title: r.Name, year: r.Year || '', watched: false, watchlist: false, tags: new Set(), uri: '' });
    return films.get(key);
  };
  const byKind = {};
  for (const f of files) {
    const kind = letterboxdKind(f.name, f.text);
    if (kind) (byKind[kind] ||= []).push(...csvObjects(f.text).filter((r) => r.Name));
  }
  for (const r of byKind.watched || []) {
    const f = film(r);
    f.watched = true;
    f.added = earliest(f.added, isoDate(r.Date));
    f.finished = latest(f.finished, isoDate(r.Date));
    if (r['Letterboxd URI']) f.uri = r['Letterboxd URI'];
  }
  for (const r of [...(byKind.diary || []), ...(byKind.reviews || [])]) {
    const f = film(r);
    f.watched = true;
    const when = isoDate(r['Watched Date']) || isoDate(r.Date);
    f.added = earliest(f.added, isoDate(r.Date) || when);
    f.lastWatched = latest(f.lastWatched, when);
    if (r.Rating && (!f.ratedOn || (when && when >= f.ratedOn))) { f.rating = Number(r.Rating); f.ratedOn = when || ''; }
    for (const t of (r.Tags || '').split(',')) if (t.trim()) f.tags.add(t.trim());
    if (r.Review && (!f.reviewOn || (when && when >= f.reviewOn))) { f.review = r.Review; f.reviewOn = when || ''; }
  }
  // ratings.csv holds the current rating for each film; it wins over older diary ratings.
  for (const r of byKind.ratings || []) {
    const f = film(r);
    f.watched = true;
    if (r.Rating) f.rating = Number(r.Rating);
    f.added = earliest(f.added, isoDate(r.Date));
    if (!f.uri && r['Letterboxd URI']) f.uri = r['Letterboxd URI'];
  }
  for (const r of byKind.watchlist || []) {
    const f = film(r);
    f.watchlist = true;
    f.added = earliest(f.added, isoDate(r.Date));
    if (!f.uri && r['Letterboxd URI']) f.uri = r['Letterboxd URI'];
  }
  return [...films.values()].map((f) => ({
    type: 'movie',
    title: f.title,
    creator: '',
    year: f.year,
    status: f.watched ? 'finished' : 'want',
    rating: halfStars(f.rating),
    dateAdded: f.added || null,
    // The diary's "Watched Date" is when you saw it; watched.csv only has the day you logged it.
    dateFinished: f.watched ? f.lastWatched || f.finished || null : null,
    tags: [...f.tags],
    body: reviewText(f.review),
    details: {},
    lookup: {},
    from: { name: 'Letterboxd', id: '', url: f.uri || '' },
  }));
}

// ───────────────────────── BoardGameGeek ─────────────────────────
// xmlapi2/collection?username=…&stats=1 (fetched by the server, which holds the BGG token).

const xmlAttrs = (tag) => Object.fromEntries([...String(tag).matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], decode(m[2])]));

/** BGG's error answer (e.g. "Invalid username specified"), else ''. */
export function bggCollectionError(xml) {
  const m = String(xml || '').match(/<error\b[^>]*>\s*<message>([\s\S]*?)<\/message>/i) || String(xml || '').match(/<errors?>\s*([^<]+)/i);
  return m ? decode(m[1]).trim() : '';
}

export function parseBggCollection(xml) {
  return [...String(xml || '').matchAll(/<item\b([^>]*)>([\s\S]*?)<\/item>/g)].map(([, a, inner]) => {
    const at = xmlAttrs(a);
    const text = (name) => decode((inner.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`)) || [])[1] || '').trim();
    const st = xmlAttrs((inner.match(/<status\b[^>]*\/?>/) || [''])[0]);
    const ratingTag = (inner.match(/<rating\b[^>]*value="([^"]*)"/) || [])[1];
    const r10 = parseFloat(ratingTag);
    const plays = parseInt(text('numplays'), 10) || 0;
    const on = (k) => st[k] === '1';
    const rating = Number.isFinite(r10) && r10 > 0 ? halfStars(r10 / 2) : null;
    const wants = on('wanttoplay') || on('want') || on('wishlist') || on('wanttobuy') || on('preordered');
    // Played (or rated, which means you played it) → "Played". Owned but never played, or on a want list → "Want to play".
    const status = plays > 0 || rating != null || (on('prevowned') && !wants && !on('own')) ? 'finished' : 'want';
    if (!on('own') && !on('prevowned') && !wants && !plays && rating == null && !text('comment')) return null;
    const id = at.objectid;
    return {
      type: 'boardgame',
      title: text('name'),
      creator: '',
      year: text('yearpublished'),
      status,
      rating,
      dateAdded: isoDate(st.lastmodified),
      dateFinished: null,
      tags: [],
      owned: on('own') || undefined,
      body: reviewText(text('comment')),
      cover: text('image') || text('thumbnail') || '',
      details: { kind: at.subtype === 'boardgameexpansion' ? 'Expansion' : undefined },
      lookup: { bggId: id },
      from: { name: 'BoardGameGeek', id, url: id ? `https://boardgamegeek.com/boardgame/${id}` : '' },
    };
  }).filter((r) => r && r.title);
}

/** "312 books: 120 read, 4 reading, 188 want to read" counts, by status. */
export function countByStatus(rows) {
  const out = { finished: 0, 'in-progress': 0, want: 0, abandoned: 0 };
  for (const r of rows) out[r.status] = (out[r.status] || 0) + 1;
  return out;
}

/** Keep an import row to what the server will accept (and cap long text), whatever the client sends. */
export function cleanImportRow(r) {
  const str = (v, n = 300) => String(v ?? '').trim().slice(0, n);
  const rating = Number(r?.rating);
  return {
    type: str(r?.type, 20),
    title: str(r?.title),
    creator: str(r?.creator),
    year: str(r?.year, 8).replace(/[^0-9]/g, ''),
    status: ['want', 'in-progress', 'finished', 'abandoned'].includes(r?.status) ? r.status : 'want',
    rating: Number.isFinite(rating) && rating > 0 ? halfStars(rating) : null,
    dateAdded: isoDate(r?.dateAdded),
    dateFinished: isoDate(r?.dateFinished),
    tags: (Array.isArray(r?.tags) ? r.tags : []).map((t) => str(t, 60)).filter(Boolean).slice(0, 20),
    owned: r?.owned === true || undefined,
    body: str(r?.body, 20000),
    cover: /^https:\/\//i.test(r?.cover || '') ? str(r.cover, 600) : '',
    details: r?.details && typeof r.details === 'object' && !Array.isArray(r.details) ? Object.fromEntries(
      Object.entries(r.details).filter(([, v]) => v != null && v !== '' && (typeof v !== 'object')).slice(0, 12).map(([k, v]) => [str(k, 30), typeof v === 'number' ? v : str(v)]),
    ) : {},
    lookup: { isbn: str(r?.lookup?.isbn, 13).replace(/[^0-9X]/gi, ''), author: str(r?.lookup?.author, 120), bggId: str(r?.lookup?.bggId, 10).replace(/\D/g, '') },
    from: { name: str(r?.from?.name, 40), id: str(r?.from?.id, 40), url: /^https:\/\//i.test(r?.from?.url || '') ? str(r.from.url, 300) : '' },
  };
}
