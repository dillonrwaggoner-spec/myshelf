// Importers: Goodreads CSV, Letterboxd export, BoardGameGeek collection (run: npm test). No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { parseCsv, parseGoodreads, isGoodreadsCsv, splitSeries, parseLetterboxd, letterboxdKind, parseBggCollection, bggCollectionError, sameItem, cleanImportRow, reviewText } from '../src/lib/importers.js';
import { unzipText } from '../src/lib/unzip.js';
import { importRows, bggCollectionRows, pickMatch } from '../server/import-from.js';
import { listItems } from '../server/db.js';
import { fakeEnv } from './fake-cloudflare.mjs';

const PNG_1x2 = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAACCAYAAACZgbYnAAAAEUlEQVR4nGP4z8DAwMDAAAAMBgEAqqqdNwAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

function mockFetch(routes) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    url = String(url);
    calls.push(url);
    for (const [match, fn] of routes) {
      if (typeof match === 'string' ? url.includes(match) : match.test(url)) {
        const r = await fn(url, init);
        if (r instanceof Response) return r;
        return new Response(typeof r === 'string' ? r : JSON.stringify(r), { status: 200, headers: { 'content-type': typeof r === 'string' ? 'text/xml' : 'application/json' } });
      }
    }
    return new Response('not mocked: ' + url, { status: 599 });
  };
  return calls;
}

const GOODREADS = `﻿Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies\r
7235533,"The Way of Kings (The Stormlight Archive, #1)",Brandon Sanderson,"Sanderson, Brandon",,"=""0765326353""","=""9780765326355""",5,4.65,Tor Books,Hardcover,1007,2010,2010,2023/05/14,2021/01/02,"favorites, fantasy","favorites (#3), fantasy (#1)",read,"Loved it.<br/><br/>Kaladin <i>forever</i> &amp; ever.",,,1,1\r
11,"The Hitchhiker's Guide to the Galaxy",Douglas Adams,"Adams, Douglas",,"=""""","=""""",0,4.22,,Paperback,,1997,1979,,2024/03/09,,,to-read,,,,0,0\r
22,Dnf Book,Some One,"One, Some","Co Writer, Third Person",,,2,3.1,,,,,2001,,2024/03/10,did-not-finish,did-not-finish (#1),did-not-finish,,,,0,0\r
33,Now Reading,Some One,"One, Some",,,,0,3.1,,,300,,2020,,2024/03/11,,,currently-reading,,,,0,0\r
`;

test('parseCsv handles quotes, escaped quotes, newlines in fields and CRLF', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","he said ""hi""\nthere"\r\n,\r\n'), [['a', 'b'], ['x, y', 'he said "hi"\nthere']]);
});

test('Goodreads export → books with status, rating, dates, tags, review and ISBN', () => {
  assert.ok(isGoodreadsCsv(GOODREADS));
  assert.ok(!isGoodreadsCsv('Date,Name,Year,Letterboxd URI\n'));
  const [wok, hhg, dnf, reading] = parseGoodreads(GOODREADS);
  assert.equal(wok.title, 'The Way of Kings');
  assert.equal(wok.status, 'finished');
  assert.equal(wok.rating, 5);
  assert.equal(wok.dateFinished, '2023-05-14');
  assert.equal(wok.dateAdded, '2021-01-02');
  assert.deepEqual(wok.tags, ['favorites', 'fantasy', 'The Stormlight Archive']);
  assert.equal(wok.details.isbn, '9780765326355');
  assert.equal(wok.details.pages, 1007);
  assert.equal(wok.owned, true);
  assert.equal(wok.body, 'Loved it.\n\nKaladin _forever_ & ever.');
  assert.equal(wok.year, '2010');
  assert.equal(hhg.status, 'want');
  assert.equal(hhg.rating, null);
  assert.equal(hhg.year, '1979');
  assert.equal(hhg.lookup.isbn, '');
  assert.equal(dnf.status, 'abandoned');
  assert.equal(dnf.creator, 'Some One, Co Writer, Third Person');
  assert.deepEqual(dnf.tags, ['did-not-finish']);
  assert.equal(reading.status, 'in-progress');
  assert.equal(reading.dateFinished, null);
});

test('splitSeries and reviewText', () => {
  assert.deepEqual(splitSeries('Dune (Dune #1)'), { title: 'Dune', series: 'Dune', number: '1' });
  assert.deepEqual(splitSeries('Plain Title (Annotated)'), { title: 'Plain Title (Annotated)' });
  assert.equal(reviewText('<p>One</p><p>Two</p>'), 'One\n\nTwo');
});

function makeZip(files) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(text));
    const n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(Buffer.byteLength(text), 22); local.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(Buffer.byteLength(text), 24);
    c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    parts.push(local, n, data); central.push(c, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

const LB = {
  'watched.csv': 'Date,Name,Year,Letterboxd URI\n2022-01-05,Arrival,2016,https://boxd.it/aaa\n2023-02-01,"Crouching Tiger, Hidden Dragon",2000,https://boxd.it/bbb\n',
  'diary.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2022-01-06,Arrival,2016,https://boxd.it/x1,4,,"sci-fi, cinema",2022-01-04\n2024-06-01,Arrival,2016,https://boxd.it/x2,4.5,Yes,,2024-05-30\n',
  'ratings.csv': 'Date,Name,Year,Letterboxd URI,Rating\n2024-06-01,Arrival,2016,https://boxd.it/aaa,5\n',
  'reviews.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n2024-06-01,Arrival,2016,https://boxd.it/x2,4.5,Yes,"Even better the second time.",,2024-05-30\n',
  'watchlist.csv': 'Date,Name,Year,Letterboxd URI\n2024-01-01,Past Lives,2023,https://boxd.it/ccc\n2021-12-01,Arrival,2016,https://boxd.it/aaa\n',
  'profile.csv': 'Date Joined,Username,Given Name\n2020-01-01,me,Me\n',
  'lists/best.csv': 'Letterboxd list export v7\n',
  'likes/films.csv': 'Date,Name,Year,Letterboxd URI\n2024-01-01,Zzz,2000,https://boxd.it/z\n',
};

test('Letterboxd zip → films merged across watched, diary, ratings, reviews and watchlist', async () => {
  const files = await unzipText(makeZip(LB), (n) => n.endsWith('.csv'));
  assert.equal(files.length, 8);
  assert.equal(letterboxdKind('profile.csv', LB['profile.csv']), null);
  assert.equal(letterboxdKind('likes/films.csv', LB['likes/films.csv']), null);
  assert.equal(letterboxdKind('my-diary-copy.csv', LB['diary.csv']), 'diary');
  const rows = parseLetterboxd(files);
  assert.equal(rows.length, 3);
  const arrival = rows.find((r) => r.title === 'Arrival');
  assert.equal(arrival.status, 'finished');
  assert.equal(arrival.rating, 5); // ratings.csv wins
  assert.equal(arrival.dateFinished, '2024-05-30');
  assert.equal(arrival.dateAdded, '2021-12-01');
  assert.deepEqual(arrival.tags, ['sci-fi', 'cinema']);
  assert.equal(arrival.body, 'Even better the second time.');
  assert.equal(arrival.from.url, 'https://boxd.it/aaa');
  const ct = rows.find((r) => r.title.startsWith('Crouching'));
  assert.equal(ct.dateFinished, '2023-02-01');
  assert.equal(rows.find((r) => r.title === 'Past Lives').status, 'want');
});

const BGG_COLLECTION = `<?xml version="1.0" encoding="utf-8" standalone="yes"?>
<items totalitems="4" termsofuse="https://boardgamegeek.com/xmlapi/termsofuse" pubdate="Sun, 29 Nov 2026">
<item objecttype="thing" objectid="13" subtype="boardgame" collid="1"><name sortindex="1">CATAN</name><yearpublished>1995</yearpublished>
<image>https://cf.geekdo-images.com/catan.jpg</image><thumbnail>https://cf.geekdo-images.com/catan_t.jpg</thumbnail>
<stats minplayers="3" maxplayers="4"><rating value="7"><average value="7.1"/></rating></stats>
<status own="1" prevowned="0" fortrade="0" want="0" wanttoplay="0" wanttobuy="0" wishlist="0" preordered="0" lastmodified="2020-03-04 10:00:00"/>
<numplays>12</numplays><comment>Family classic &amp; staple.</comment></item>
<item objecttype="thing" objectid="174430" subtype="boardgame" collid="2"><name sortindex="1">Gloomhaven</name><yearpublished>2017</yearpublished>
<stats><rating value="N/A"></rating></stats>
<status own="1" prevowned="0" fortrade="0" want="0" wanttoplay="0" wanttobuy="0" wishlist="0" preordered="0" lastmodified="2021-05-06 10:00:00"/>
<numplays>0</numplays></item>
<item objecttype="thing" objectid="99" subtype="boardgame" collid="3"><name sortindex="1">Wishlist Game</name><yearpublished>2024</yearpublished>
<stats><rating value="N/A"></rating></stats>
<status own="0" prevowned="0" fortrade="0" want="0" wanttoplay="0" wanttobuy="0" wishlist="1" wishlistpriority="2" preordered="0" lastmodified="2025-01-01 10:00:00"/>
<numplays>0</numplays></item>
<item objecttype="thing" objectid="100" subtype="boardgame" collid="4"><name sortindex="1">For Trade Only</name>
<stats><rating value="N/A"></rating></stats>
<status own="0" prevowned="0" fortrade="1" want="0" wanttoplay="0" wanttobuy="0" wishlist="0" preordered="0" lastmodified="2025-01-01 10:00:00"/>
<numplays>0</numplays></item>
</items>`;

test('BGG collection → played, owned-unplayed and wishlist games', () => {
  const rows = parseBggCollection(BGG_COLLECTION);
  assert.equal(rows.length, 3);
  const [catan, gloom, wish] = rows;
  assert.equal(catan.status, 'finished');
  assert.equal(catan.rating, 3.5);
  assert.equal(catan.owned, true);
  assert.equal(catan.body, 'Family classic & staple.');
  assert.equal(catan.dateAdded, '2020-03-04');
  assert.equal(catan.lookup.bggId, '13');
  assert.equal(gloom.status, 'want');
  assert.equal(gloom.rating, null);
  assert.equal(wish.status, 'want');
  assert.equal(wish.owned, undefined);
  assert.equal(bggCollectionError('<errors><error><message>Invalid username specified</message></error></errors>'), 'Invalid username specified');
});

test('sameItem and cleanImportRow', () => {
  assert.ok(sameItem({ type: 'book', title: 'The Hobbit', year: '1937' }, { type: 'book', title: 'Hobbit', year: '1937' }));
  assert.ok(sameItem({ type: 'movie', title: 'Arrival', year: '' }, { type: 'movie', title: 'Arrival', year: '2016' }));
  assert.ok(!sameItem({ type: 'movie', title: 'Dune', year: '1984' }, { type: 'movie', title: 'Dune', year: '2021' }));
  assert.ok(!sameItem({ type: 'book', title: 'Dune' }, { type: 'movie', title: 'Dune' }));
  const r = cleanImportRow({ type: 'book', title: ' X ', status: 'bogus', rating: 4.3, cover: 'javascript:alert(1)', details: { pages: 10, bad: { a: 1 } }, tags: 'nope' });
  assert.equal(r.title, 'X');
  assert.equal(r.status, 'want');
  assert.equal(r.rating, 4.5);
  assert.equal(r.cover, '');
  assert.deepEqual(r.details, { pages: 10 });
  assert.deepEqual(r.tags, []);
});

test('pickMatch prefers the same title and year', () => {
  const hit = pickMatch({ type: 'movie', title: 'Dune', year: '2021' }, [
    { title: 'Dune', year: '1984', cover: 'x' },
    { title: 'Dune', year: '2021', cover: 'y' },
    { title: 'Dune: Part Two', year: '2024', cover: 'z' },
  ]);
  assert.equal(hit.year, '2021');
  assert.equal(pickMatch({ type: 'movie', title: 'Arrival', year: '2016' }, [{ title: 'Something Else', year: '2016' }]), null);
});

test('importRows saves new entries, skips ones already on the shelf, and keeps the export’s fields', async () => {
  const env = fakeEnv();
  mockFetch([]);
  const rows = parseGoodreads(GOODREADS);
  const first = await importRows(env, rows, { lookup: false, visibility: 'private' });
  assert.deepEqual(first.results.map((r) => r.outcome), ['added', 'added', 'added', 'added']);
  const items = await listItems(env);
  const wok = items.find((r) => r.item.title === 'The Way of Kings');
  assert.equal(wok.item.rating, 5);
  assert.equal(wok.item.dateFinished, '2023-05-14');
  assert.equal(wok.item.dateAdded, '2021-01-02');
  assert.equal(wok.item.visibility, 'private');
  assert.equal(wok.item.owned, true);
  assert.deepEqual(wok.item.tags, ['favorites', 'fantasy', 'The Stormlight Archive']);
  assert.match(wok.body, /Kaladin/);
  const again = await importRows(env, rows, { lookup: false });
  assert.deepEqual(again.results.map((r) => r.outcome), ['duplicate', 'duplicate', 'duplicate', 'duplicate']);
  await assert.rejects(() => importRows(env, new Array(7).fill(rows[0]), { lookup: true }), /at most 6/);
});

test('importRows looks books up by ISBN and stores the cover', async () => {
  const env = fakeEnv();
  mockFetch([
    ['openlibrary.org/search.json', () => ({ docs: [{ key: '/works/OL1W', title: 'The Way of Kings', author_name: ['Brandon Sanderson'], first_publish_year: 2010, cover_i: 42, subject: ['Fantasy'] }] })],
    ['googleapis.com/books', () => ({ items: [] })],
    ['openlibrary.org/works/OL1W.json', () => ({ description: 'Roshar.' })],
    ['covers.openlibrary.org', () => new Response(PNG_1x2, { headers: { 'content-type': 'image/png' } })],
  ]);
  const [wok] = parseGoodreads(GOODREADS);
  const { results } = await importRows(env, [wok], { lookup: true });
  assert.equal(results[0].outcome, 'added');
  const [row] = await listItems(env);
  assert.match(row.item.cover, /^\/img\//);
  assert.equal(row.item.description, 'Roshar.');
  assert.equal(row.item.source.name, 'Open Library');
  assert.equal(row.item.details.pages, 1007); // the export's own page count wins
});

test('importRows fills board games from one BGG request and skips games already there by BGG id', async () => {
  const env = fakeEnv();
  env.BGG_TOKEN = 't';
  const calls = mockFetch([
    ['xmlapi2/collection', () => BGG_COLLECTION],
    ['xmlapi2/thing', () => `<items><item type="boardgame" id="13"><name type="primary" value="CATAN"/><yearpublished value="1995"/><image>https://cf.geekdo-images.com/catan.jpg</image><link type="boardgamedesigner" id="1" value="Klaus Teuber"/><link type="boardgamecategory" id="2" value="Negotiation"/><minplayers value="3"/><maxplayers value="4"/></item></items>`],
    ['geekdo-images', () => new Response(PNG_1x2, { headers: { 'content-type': 'image/png' } })],
  ]);
  const { rows } = await bggCollectionRows(env, 'someone');
  const { results } = await importRows(env, rows, { lookup: true });
  assert.deepEqual(results.map((r) => r.outcome), ['added', 'added', 'added']);
  assert.equal(calls.filter((u) => u.includes('xmlapi2/thing')).length, 1);
  const catan = (await listItems(env)).find((r) => r.item.title === 'CATAN').item;
  assert.equal(catan.creator, 'Klaus Teuber');
  assert.equal(catan.source.id, '13');
  assert.equal(catan.details.players, '3–4');
  const renamed = { ...rows[0], title: 'Catan (renamed)' };
  assert.equal((await importRows(env, [renamed], { lookup: false })).results[0].outcome, 'duplicate');
  await assert.rejects(() => bggCollectionRows({ ...env, BGG_TOKEN: '' }, 'someone'), /BGG token/);
});
