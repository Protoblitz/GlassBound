// An element whose id is a page's address makes the browser jump to it when that page opens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

test('no element in the app is named like a page', () => {
  const app = readFileSync('public/js/app.js', 'utf8'), start = app.indexOf('const ROUTES = {'), line = app.slice(start, app.indexOf('\n', start));
  const pages = [...line.matchAll(/['"]?([a-z-]+)['"]?: /g)].map(m => m[1]);
  assert.ok(pages.includes('home') && pages.length > 10);
  // account.js draws the signed-out page, where jumping to a section is the point.
  for (const file of readdirSync('public/js').filter(f => f.endsWith('.js') && f !== 'account.js')) {
    const source = readFileSync('public/js/' + file, 'utf8');
    for (const page of pages) assert.ok(!source.includes(`id="${page}"`), `${file} has id="${page}"`);
  }
});
