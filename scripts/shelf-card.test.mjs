import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shelfCardItem, layoutShelfCard, shelfCardFits } from '../src/lib/shelf-card.js';

const book = (n) => shelfCardItem({ type: 'book', title: `Book ${n}`, shelfCover: `/img/b${n}.jpg` });

test('shelfCardItem keeps only same-site covers and uses the saved aspect', () => {
  assert.equal(book(1).src, '/img/b1.jpg');
  assert.equal(shelfCardItem({ type: 'book', title: 'X', shelfCover: 'https://evil.example/x.jpg' }).src, undefined);
  assert.equal(shelfCardItem({ type: 'boardgame', title: 'Box', coverAspect: 1.4 }).a, 1.4);
  assert.equal(shelfCardItem({ type: 'music', title: 'LP', details: { kind: 'Album' } }).s, 1.18);
});

test('a few items are drawn big, all of them', () => {
  const items = [1, 2, 3].map(book);
  const { h, rows } = layoutShelfCard(items, 900, 1000);
  assert.equal(rows.flat().length, 3);
  assert.ok(h >= 200);
});

test('many items shrink to fit, all of them when they can', () => {
  const items = Array.from({ length: 60 }, (_, i) => book(i));
  const { h, rows } = layoutShelfCard(items, 900, 1000);
  assert.equal(rows.flat().length, 60);
  assert.ok(h < 200);
});

test('too many items: as many as fit at the smallest size, in order', () => {
  const items = Array.from({ length: 1000 }, (_, i) => book(i));
  const { rows } = layoutShelfCard(items, 900, 1000);
  const shown = rows.flat();
  assert.ok(shown.length > 50 && shown.length < 1000);
  assert.deepEqual(shown, shown.map((_, i) => i));
  assert.ok(shelfCardFits(items) >= shown.length);
});
