import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readiness, verdict } from '../public/js/readiness.js';
import { winner } from '../public/js/pairs.js';
import { todays } from '../public/js/chapter.js';

const row = (ia, items, firstN, firstK) => ({ ia, items, firstN, firstK });
test('no overall score until the scored topics are most of the exam', () => {
  const r = readiness([row('A', 50, 20, 20), row('B', 50, 9, 9), row('C', 0, 40, 0)]);
  assert.equal(r.overall, null); assert.equal(r.share, .5); assert.equal(r.topics.length, 2);
});
test('topics count by their share of the exam, weakest listed first', () => {
  const r = readiness([row('A', 75, 10, 9), row('B', 25, 20, 10)]);
  assert.equal(r.overall, 80); assert.deepEqual(r.topics.map(t => t.ia), ['B', 'A']);
  assert.deepEqual([verdict(80), verdict(65), verdict(64)], ['Ready', 'Close', 'Not yet']);
});
test('a duel names its winner', () => assert.deepEqual([winner([3, 2]), winner([1, 4]), winner([2, 2])], ['Player 1 wins.', 'Player 2 wins.', "It's a tie."]));
test('today\'s board puts right answers first, then longer streaks, and leaves out other days', () => {
  const at = (name, day, right, streak) => ({ name, daily: { day, right, streak } });
  assert.deepEqual(todays([at('a', 'd', false, 9), at('b', 'd', true, 1), at('c', 'd', true, 5), at('e', 'x', true, 9), { name: 'f', daily: null }], 'd').map(r => r.name), ['c', 'b', 'a']);
});
