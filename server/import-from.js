// Import from Goodreads, Letterboxd and BoardGameGeek. The Manage page reads the export file in the browser
// (src/lib/importers.js) and sends the rows here a few at a time; each row is matched against what's already on
// the shelf (duplicates are skipped, so an import can be run again or resumed), optionally looked up for its cover
// and details, and saved like any other entry.
import { HttpError } from './util.js';
import { listItems } from './db.js';
import { saveItem } from './save.js';
import { search, details, bggThings, bggDetails, bggCollectionXml } from './providers.js';
import { cleanImportRow, sameItem, titleKey, parseBggCollection, bggCollectionError } from '../src/lib/importers.js';

/** Most rows a request takes: with look-ups each row costs a few outside requests, and Workers allow 50. */
export const BATCH = { lookup: 6, plain: 25 };

const authorKey = (s) => String(s || '').toLowerCase().split(',')[0].trim().split(/\s+/).pop() || '';

/** The best search result for a row: same title (series and subtitles aside), then the right author or year. */
export function pickMatch(row, results) {
  const want = titleKey(row.title);
  const author = authorKey(row.creator || row.lookup?.author);
  const year = parseInt(row.year, 10);
  const scored = results.map((r, i) => {
    const t = titleKey(r.title);
    const main = titleKey(String(r.title || '').split(':')[0]);
    let s = t === want ? 6 : main === want ? 5 : t.startsWith(want) || want.startsWith(main) ? 2 : -10;
    if (author && authorKey(r.creator) && String(r.creator).toLowerCase().includes(author)) s += 3;
    const ry = parseInt(r.year, 10);
    if (Number.isFinite(year) && Number.isFinite(ry)) s += ry === year ? 3 : Math.abs(ry - year) <= 1 ? 1 : row.type === 'movie' ? -6 : 0;
    if (r.cover) s += 1;
    return { r, s: s - i * 0.01 };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  return scored[0]?.r || null;
}

const SOURCE_NAMES = { openlibrary: 'Open Library', googlebooks: 'Google Books', tmdb: 'TMDB', bgg: 'BoardGameGeek' };

/** Fill in the cover and details from the usual databases. Fields from the export win where both have one. */
async function lookUp(env, row, bggById) {
  let hit = null;
  if (row.type === 'boardgame' && row.lookup.bggId) {
    const t = bggById.get(row.lookup.bggId);
    if (t) {
      return {
        creator: (t.designers || []).filter((d) => d !== '(Uncredited)').slice(0, 3).join(', '),
        cover: t.image || t.thumbnail || row.cover,
        description: String(t.description || '').slice(0, 1200),
        genres: t.categories || [],
        details: bggDetails(t),
      };
    }
    return {};
  }
  if (row.type === 'book') {
    if (row.lookup.isbn) hit = (await search('book', `isbn:${row.lookup.isbn}`, env).catch(() => [])).find((r) => r.cover) || null;
    if (!hit) hit = pickMatch(row, await search('book', `${row.title} ${row.lookup.author || row.creator}`.trim(), env).catch(() => []));
  } else if (row.type === 'movie') {
    if (!env.TMDB_TOKEN) return {};
    hit = pickMatch(row, await search('movie', row.title, env).catch(() => []));
  }
  if (!hit) return {};
  let extra = {};
  if (hit.source === 'tmdb' || hit.source === 'openlibrary') extra = await details(row.type, hit.source, hit.sourceId, env).catch(() => ({}));
  return {
    creator: extra.creator || hit.creator,
    cover: hit.cover,
    description: extra.description || hit.description,
    genres: extra.genres?.length ? extra.genres : hit.genres,
    details: { ...hit.details, ...(extra.details || {}) },
    source: { name: SOURCE_NAMES[hit.source] || hit.source, id: hit.sourceId, url: hit.url },
  };
}

/**
 * rows: import rows (see src/lib/importers.js). opts: { lookup: bool, visibility: 'public'|'friends'|'private' }.
 * Returns { results: [{ title, outcome: 'added' | 'duplicate' | 'failed', slug?, error? }] }.
 */
export async function importRows(env, rawRows, { lookup = true, visibility = 'public' } = {}) {
  if (!Array.isArray(rawRows) || !rawRows.length) throw new HttpError(400, 'Nothing to import');
  const max = lookup ? BATCH.lookup : BATCH.plain;
  if (rawRows.length > max) throw new HttpError(400, `Send at most ${max} entries at a time`);
  const rows = rawRows.map(cleanImportRow);
  const existing = (await listItems(env)).map((r) => r.item);

  // Board games: one BGG request for the whole batch.
  const bggById = new Map();
  const ids = lookup ? rows.filter((r) => r.type === 'boardgame' && r.lookup.bggId).map((r) => r.lookup.bggId) : [];
  if (ids.length) for (const t of await bggThings(env, ids).catch(() => [])) bggById.set(String(t.id), t);

  const results = [];
  for (const row of rows) {
    if (!row.title || !['book', 'movie', 'boardgame'].includes(row.type)) {
      results.push({ title: row.title || '(no title)', outcome: 'failed', error: 'Missing title' });
      continue;
    }
    const dupe = existing.find((it) => sameItem(it, row)
      || (row.lookup.bggId && it.type === 'boardgame' && String(it.source?.id || '') === row.lookup.bggId && /boardgamegeek/i.test(it.source?.name || '')));
    if (dupe) { results.push({ title: row.title, outcome: 'duplicate' }); continue; }
    try {
      const meta = lookup ? await lookUp(env, row, bggById) : {};
      const item = {
        type: row.type,
        title: row.title,
        creator: row.creator || meta.creator || '',
        year: row.year,
        cover: meta.cover || row.cover || '',
        status: row.status,
        rating: row.rating,
        dateAdded: row.dateAdded || undefined,
        dateFinished: row.dateFinished || undefined,
        tags: row.tags,
        description: meta.description || '',
        genres: meta.genres || [],
        // The export's own page count and ISBN beat the database's guess at an edition.
        details: { ...(meta.details || {}), ...row.details },
        source: meta.source || (row.type === 'boardgame' && row.lookup.bggId
          ? { name: 'BoardGameGeek', id: row.lookup.bggId, url: row.from.url }
          : { name: 'Manual' }),
      };
      if (row.owned) item.owned = true;
      if (visibility === 'friends' || visibility === 'private') item.visibility = visibility;
      for (const [k, v] of Object.entries(item.details)) if (v == null || v === '') delete item.details[k];
      const { slug } = await saveItem(env, { item, body: row.body });
      existing.push(item);
      results.push({ title: row.title, outcome: 'added', slug, cover: Boolean(item.cover) });
    } catch (err) {
      results.push({ title: row.title, outcome: 'failed', error: err?.message || 'Could not save' });
    }
  }
  return { results };
}

/** A BGG username → { rows } (or { queued: true } while BGG is still putting the collection together). */
export async function bggCollectionRows(env, username) {
  const name = String(username || '').trim();
  if (!/^[\w .@+-]{1,64}$/.test(name)) throw new HttpError(400, 'Type your BoardGameGeek username');
  if (!env.BGG_TOKEN) throw new HttpError(400, 'Importing from BoardGameGeek needs your BGG token. Add it in Manage → Settings → API keys.');
  const res = await bggCollectionXml(env, name);
  if (res.queued) return { queued: true };
  const err = bggCollectionError(res.xml);
  if (err) throw new HttpError(400, /invalid username/i.test(err) ? `BoardGameGeek doesn’t know the username “${name}”.` : `BoardGameGeek said: ${err}`);
  return { rows: parseBggCollection(res.xml) };
}
