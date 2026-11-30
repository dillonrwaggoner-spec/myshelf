// Manage → Settings → Import from other apps: Goodreads, Letterboxd and BoardGameGeek.
// The export file is read right here in the browser; the rows go to /api/import-from a few at a time.
import { api } from './friends-ui.js';
import { parseGoodreads, isGoodreadsCsv, parseLetterboxd, letterboxdKind, countByStatus } from '../lib/importers.js';
import { unzipText } from '../lib/unzip.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const TYPES = JSON.parse($('#admin').dataset.types);

const SOURCE_TYPE = { goodreads: 'book', letterboxd: 'movie', bgg: 'boardgame' };
const BATCH = { lookup: 6, plain: 25 }; // matches server/import-from.js

const imp = { source: '', rows: [], running: false, stop: false };
const msg = (t) => { $('#imp-msg').textContent = t; };
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function pickSource(src) {
  if (imp.running) return;
  imp.source = src;
  $$('#imp-sources .imp-src').forEach((b) => b.classList.toggle('active', b.dataset.src === src));
  $$('.imp-step').forEach((el) => { el.hidden = el.dataset.for !== src; });
  reset();
}

function reset() {
  imp.rows = [];
  $('#imp-review').hidden = true;
  $('#imp-problems').hidden = true;
  $('#imp-progress').hidden = true;
  msg('');
}

$('#imp-sources').addEventListener('click', (e) => {
  const b = e.target.closest('.imp-src');
  if (b) pickSource(b.dataset.src);
});

/** Show what was found, with a tick box per status so you can leave out, say, 400 want-to-reads. */
function review(rows) {
  imp.rows = rows;
  const type = SOURCE_TYPE[imp.source];
  const t = TYPES[type] || {};
  if (!rows.length) { msg('Nothing to import was found in that file.'); $('#imp-review').hidden = true; return; }
  const counts = countByStatus(rows);
  const word = (s) => ({ want: t.want, 'in-progress': t.doing, finished: t.verb, abandoned: t.dropped }[s] || s);
  $('#imp-summary').innerHTML = `Found <strong>${plural(rows.length, (t.label || 'entry').toLowerCase(), (t.plural || 'entries').toLowerCase())}</strong>. Which ones should come in?`;
  $('#imp-statuses').innerHTML = Object.entries(counts).filter(([, n]) => n)
    .map(([s, n]) => `<label class="check"><input type="checkbox" value="${s}" checked /> ${word(s)} <span class="muted small">(${n.toLocaleString()})</span></label>`).join('');
  $('#imp-lookup').disabled = false;
  if (imp.source === 'letterboxd') $('#imp-lookup').closest('label').title = 'Uses your TMDB key; without one, films come in without covers.';
  $('#imp-review').hidden = false;
  msg('');
}

// ───────── reading the files ─────────
$('#imp-goodreads-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  reset();
  const text = await file.text();
  if (!isGoodreadsCsv(text)) { msg('That doesn’t look like a Goodreads library export. It should be a .csv with an “Exclusive Shelf” column.'); return; }
  review(parseGoodreads(text));
});

$('#imp-letterboxd-file').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  reset();
  msg('Reading…');
  try {
    const texts = [];
    for (const f of files) {
      if (/\.zip$/i.test(f.name) || f.type.includes('zip')) {
        if (typeof DecompressionStream === 'undefined') throw new Error('This browser can’t open zip files. Unzip it and pick the CSV files inside instead.');
        texts.push(...await unzipText(await f.arrayBuffer(), (name) => /\.csv$/i.test(name)));
      } else texts.push({ name: f.name, text: await f.text() });
    }
    if (!texts.some((f) => letterboxdKind(f.name, f.text))) throw new Error('That doesn’t look like a Letterboxd export. Pick the .zip from Settings → Data, or its watched.csv / diary.csv.');
    review(parseLetterboxd(texts));
  } catch (err) {
    msg(err.message);
  }
});

$('#imp-bgg-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const user = $('#imp-bgg-user').value.trim();
  if (!user) return;
  reset();
  const btn = e.submitter || $('#imp-bgg-form button');
  btn.disabled = true;
  try {
    // BGG puts big collections together in the background; keep asking for up to a minute or so.
    for (let i = 0; i < 15; i++) {
      msg(i ? 'BoardGameGeek is putting your collection together…' : 'Asking BoardGameGeek…');
      const r = await api('import-from', { method: 'POST', body: { bgg: user } });
      if (!r.queued) return review(r.rows || []);
      await new Promise((ok) => setTimeout(ok, 4000));
    }
    msg('BoardGameGeek is still busy. Try again in a minute.');
  } catch (err) {
    msg(err.message);
  } finally {
    btn.disabled = false;
  }
});

$('#imp-cancel').addEventListener('click', () => { if (!imp.running) reset(); });
$('#imp-stop').addEventListener('click', () => { imp.stop = true; $('#imp-stop').disabled = true; msg('Stopping after this batch…'); });

// ───────── importing ─────────
function showProblems(list) {
  const box = $('#imp-problems');
  box.hidden = !list.length;
  if (!list.length) return;
  $('summary', box).textContent = `${plural(list.length, 'entry', 'entries')} couldn’t be imported`;
  $('ul', box).innerHTML = list.map((p) => `<li><strong>${esc(p.title)}</strong>: ${esc(p.error)}</li>`).join('');
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

$('#imp-start').addEventListener('click', async () => {
  if (imp.running) return;
  const keep = new Set($$('#imp-statuses input:checked').map((i) => i.value));
  const rows = imp.rows.filter((r) => keep.has(r.status));
  if (!rows.length) { msg('Tick at least one group to import.'); return; }
  const lookup = $('#imp-lookup').checked;
  const visibility = $('#imp-visibility').value;
  const size = lookup ? BATCH.lookup : BATCH.plain;
  const tally = { added: 0, duplicate: 0, failed: 0, noCover: 0 };
  const problems = [];
  imp.running = true; imp.stop = false;
  const bar = $('#imp-progress');
  bar.max = rows.length; bar.value = 0; bar.hidden = false;
  $('#imp-start').disabled = true; $('#imp-cancel').disabled = true;
  $('#imp-stop').hidden = false; $('#imp-stop').disabled = false;
  $$('#imp-review input, #imp-review select').forEach((el) => { el.disabled = true; });
  const status = (done) => `${done ? 'Done' : 'Importing'}: ${plural(tally.added, 'added', 'added')}${tally.duplicate ? `, ${tally.duplicate.toLocaleString()} already on your shelf` : ''}${tally.failed ? `, ${tally.failed.toLocaleString()} failed` : ''}${done ? '' : ` (${Math.round((bar.value / rows.length) * 100)}%)`}.`;
  try {
    for (let i = 0; i < rows.length && !imp.stop; i += size) {
      const batch = rows.slice(i, i + size);
      let res;
      for (let attempt = 0; attempt < 3; attempt++) {
        try { res = await api('import-from', { method: 'POST', body: { rows: batch, lookup, visibility } }); break; }
        catch (err) {
          if (attempt === 2 || err.message === 'Unauthorized') throw err;
          await new Promise((ok) => setTimeout(ok, 2000 * (attempt + 1)));
        }
      }
      for (const r of res.results) {
        tally[r.outcome] = (tally[r.outcome] || 0) + 1;
        if (r.outcome === 'added' && !r.cover) tally.noCover++;
        if (r.outcome === 'failed') problems.push(r);
      }
      bar.value = Math.min(rows.length, i + batch.length);
      msg(status(false));
    }
    msg(`${imp.stop ? 'Stopped' : status(true).replace(/\.$/, '')}${imp.stop ? `: ${plural(tally.added, 'added', 'added')} so far. Run it again any time to bring in the rest` : ''}.${lookup && tally.noCover ? ` ${plural(tally.noCover, 'entry', 'entries')} came in without a cover; you can add one from the Library tab.` : ''}`);
  } catch (err) {
    msg(`${err.message} ${plural(tally.added, 'entry', 'entries')} came in before it stopped; run the import again to pick up the rest.`);
  } finally {
    imp.running = false;
    showProblems(problems);
    $('#imp-start').disabled = false; $('#imp-cancel').disabled = false;
    $('#imp-stop').hidden = true;
    $$('#imp-review input, #imp-review select').forEach((el) => { el.disabled = false; });
    if (tally.added) document.dispatchEvent(new CustomEvent('myshelf:library-changed'));
  }
});
