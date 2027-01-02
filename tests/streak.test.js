import test from 'node:test';
import assert from 'node:assert/strict';
import { streak, dailyGoal } from '../public/js/streak.js';

const now = new Date(2026, 2, 10, 15), on = (ago, n) => ({ items: Array.from({ length: n }, () => ({ choice: 'A', at: new Date(2026, 2, 10 - ago, 12).getTime() })) });

test('counts days in a row that met the goal', () => {
  assert.deepEqual(streak([on(0, 5), on(1, 5), on(2, 6), on(4, 9)], 5, now), { days: 3, today: 5, freezes: 0 });
});
test('an unfinished today does not break the run', () => {
  assert.deepEqual(streak([on(0, 2), on(1, 5), on(2, 5)], 5, now), { days: 2, today: 2, freezes: 0 });
});
test('a missed day ends it, and skipped questions do not count', () => {
  assert.deepEqual(streak([on(2, 8), { items: [{ at: now.getTime() }] }], 5, now), { days: 0, today: 0, freezes: 0 });
});
test('the goal stays a sensible number', () => {
  assert.equal(dailyGoal(undefined), 10); assert.equal(dailyGoal('25'), 25); assert.equal(dailyGoal(-3), 1); assert.equal(dailyGoal(9999), 500);
});
