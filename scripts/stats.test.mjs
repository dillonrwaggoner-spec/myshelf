import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeStats, statYears, defaultYear, fmtHours } from '../src/lib/stats.js';

const e = (data) => ({ id: data.title, data: { status: 'finished', rating: null, genres: [], details: {}, ...data }, body: '' });
const items = [
  e({ type: 'book', title: 'Dune', creator: 'Frank Herbert', dateFinished: '2026-01-15', rating: 4.5, details: { pages: '688' }, genres: ['Sci-fi'] }),
  e({ type: 'book', title: 'Children of Dune', creator: 'Frank Herbert', dateFinished: '2026-03-02T23:30:00Z', rating: 4, details: { pages: 444 }, genres: ['Sci-fi'] }),
  e({ type: 'movie', title: 'Arrival', dateFinished: '2026-03-20', rating: 5, details: { runtime: 116 } }),
  e({ type: 'tv', title: 'Severance', dateFinished: '2026-12-31', details: { episodes: 19 } }),
  e({ type: 'book', title: 'Old', dateFinished: '2024-06-01', rating: 2, details: { pages: 100 } }),
  e({ type: 'book', title: 'Reading', status: 'in-progress', dateStarted: '2026-11-01' }),
  e({ type: 'movie', title: 'Someday', status: 'want' }),
  e({ type: 'book', title: 'No date', rating: 3 }),
];

test('statYears lists years with activity, newest first', () => {
  assert.deepEqual(statYears(items), [2026, 2024]);
  assert.equal(defaultYear([2026, 2024], new Date('2026-05-01')), 2026);
  assert.equal(defaultYear([2024], new Date('2026-05-01')), 2024);
  assert.equal(defaultYear([], new Date('2026-05-01')), null);
});

test('computeStats for one year', () => {
  const s = computeStats(items, 2026);
  assert.equal(s.count, 4);
  assert.equal(s.started, 1);
  assert.deepEqual(s.byType.map((t) => [t.type, t.count]), [['book', 2], ['movie', 1], ['tv', 1]]);
  assert.equal(s.timeline.length, 12);
  assert.equal(s.timeline[2].count, 2, 'March, read from the text so the UTC time does not move it');
  assert.deepEqual(s.timeline[2].types, { book: 1, movie: 1 });
  assert.equal(s.timeline[11].count, 1);
  assert.equal(s.busiest.label, 'Mar');
  assert.equal(s.pages, 1132);
  assert.equal(s.movieMinutes, 116);
  assert.equal(s.episodes, 19);
  assert.equal(s.avgRating, 4.5);
  assert.equal(s.ratedCount, 3);
  assert.deepEqual(s.ratings.map((r) => r.count), [0, 0, 0, 1, 2]);
  assert.equal(s.longestBook.data.title, 'Dune');
  assert.equal(s.topRated[0].data.title, 'Arrival');
  assert.deepEqual(s.topGenres, [{ name: 'Sci-fi', count: 2 }]);
  assert.deepEqual(s.topCreators, [{ name: 'Frank Herbert', count: 2 }]);
  assert.equal(s.first.data.title, 'Dune');
  assert.equal(s.last.data.title, 'Severance');
});

test('computeStats for all time includes undated finishes and goes by year', () => {
  const s = computeStats(items, null);
  assert.equal(s.count, 6);
  assert.deepEqual(s.timeline.map((t) => [t.label, t.count]), [['2024', 1], ['2025', 0], ['2026', 4]]);
  assert.equal(s.first, null);
});

test('computeStats with nothing finished', () => {
  const s = computeStats([], 2026);
  assert.equal(s.count, 0);
  assert.equal(s.avgRating, null);
  assert.equal(s.busiest, null);
  assert.equal(s.longestBook, null);
});

test('fmtHours', () => {
  assert.equal(fmtHours(0), '0 h');
  assert.equal(fmtHours(45), '45 min');
  assert.equal(fmtHours(150), '3 h');
});
