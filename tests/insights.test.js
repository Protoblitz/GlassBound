import test from 'node:test';
import assert from 'node:assert/strict';
import { predicted, recap, quickSize, whyCounts, piRows } from '../public/js/insights.js';
import { streak } from '../public/js/streak.js';
import { ics } from '../public/js/reminder.js';
import { PAIRS } from '../public/js/pairs.js';

const now = new Date(2026, 2, 10, 15), at = ago => new Date(2026, 2, 10 - ago, 12).getTime();
const set = (ago, n, more = {}) => ({ items: Array.from({ length: n }, () => ({ choice: 'A', correct: true, at: at(ago), ms: 30000, ...more })) });

test('a predicted score needs enough answers, and weighs topics by the exam', () => {
  assert.equal(predicted([{ items: 100, firstN: 10, firstK: 10 }]), null);
  const p = predicted([{ items: 90, firstN: 98, firstK: 89 }, { items: 10, firstN: 98, firstK: 9 }]);
  assert.equal(p.score, 82); assert.ok(p.low < 82 && p.high > 82);
});
test('this week against last', () => {
  assert.deepEqual(recap([set(1, 4), set(9, 2, { correct: false })], now.getTime()), { now: { n: 4, right: 100 }, before: { n: 2, right: 0 } });
});
test('a five minute set follows your own pace', () => { assert.equal(quickSize([], 5), 8); assert.equal(quickSize([set(1, 25)], 5), 10); });
test('reasons for misses are counted, most common first', () => {
  assert.deepEqual(whyCounts([set(1, 2, { correct: false, why: 'read' }), set(1, 1, { correct: false, why: 'know' }), set(1, 3)]), [['read', 2], ['know', 1]]);
});
test('indicators, weakest first, first try only', () => {
  const qs = [{ id: 'a', familyId: 'a', pi: 'X:1', piText: 'One' }, { id: 'b', familyId: 'b', pi: 'X:2', piText: 'Two' }];
  const s = [{ items: [{ qid: 'a', choice: 'A', correct: true, at: 1 }, { qid: 'b', choice: 'A', correct: false, at: 2 }, { qid: 'b', choice: 'B', correct: true, at: 3 }] }];
  assert.deepEqual(piRows(qs, s, t => t).map(r => [r.name, r.right, r.n]), [['Two', 0, 1], ['One', 1, 1]]);
});
test('a streak freeze is earned every 50 questions and covers a missed day', () => {
  assert.equal(streak([set(1, 5), set(3, 5), set(4, 5)], 5, now).days, 1, 'under 50 answered, nothing to use');
  const covered = streak([set(1, 5), set(3, 5), set(4, 50)], 5, now);
  assert.deepEqual([covered.days, covered.freezes], [3, 0]);
  const tooLong = streak([set(1, 5), set(4, 50)], 5, now);
  assert.deepEqual([tooLong.days, tooLong.freezes], [1, 1], 'two missed days and one freeze: nothing is spent');
  assert.equal(streak([set(1, 400)], 5, now).freezes, 3, 'three held at most');
});
test('the reminder repeats daily at the chosen time', () => { const s = ics('07:05', 'https://x.test/', now); assert.match(s, /DTSTART:20260310T070500/); assert.match(s, /RRULE:FREQ=DAILY/); });
test('every pair has two different terms and meanings', () => { for (const p of PAIRS) assert.equal(new Set(p).size, 4); });
