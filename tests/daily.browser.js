// The daily question with its own streak, the Report button in each way of studying, and feedback in Settings.
// Needs the dev-google server: BASE=http://localhost:3457/ OUT=folder node tests/daily.browser.js
import { localSite } from './local-site.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = localSite(), OUT = process.env.OUT, errors = [], sent = [], b = await chromium.launch();

for (const [w, h] of [[1280, 800], [390, 700]]) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: OUT ? 2 : 1 }), p = await c.newPage(), at = `${w}px`;
  await c.addInitScript(() => { try { localStorage.setItem('study-tour', 'off'); } catch { /* a blank page has no storage */ } });
  p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.stack));
  p.on('response', r => { if (/\/api\/(report|feedback)$/.test(r.url())) sent.push([r.url().split('/').pop(), r.status()]); });
  const shot = async name => { assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${at} ${name}: scrolls sideways`); if (OUT) await p.screenshot({ path: `${OUT}/${name}-${w}.png` }); };
  const open = async hash => { await p.goto(U + hash); await p.reload(); };
  const report = async name => {
    await p.click('#report'); await p.waitForSelector('#reportbox'); await shot(name);
    await p.fill('#rtext', 'looks off'); await p.click('#rsend'); await p.waitForSelector('#reportbox', { state: 'detached' });
  };

  await p.goto(U + '#try'); await p.waitForSelector('.choice');
  await p.click('.choice'); await p.click('[data-sure="sure"]'); await report('learning');
  await open('#home'); await p.waitForSelector('.streakw a[href="#daily"]');
  assert.match(await p.innerText('main'), /Study[\s\S]*Daily ICDC[\s\S]*Answer today/, at);
  const studied = await p.locator('.streakw').first().innerText(); await p.locator('.streakw a[href="#daily"]').scrollIntoViewIfNeeded(); await shot('widget');
  await p.click('.streakw a[href="#daily"]'); await p.waitForSelector('.daily .choice');
  const stem = await p.innerText('.daily .stem');
  await p.click('.daily .choice'); await p.waitForSelector('.daily [role=status]'); await shot('daily');
  assert.match(await p.innerText('.daily .streakw'), /1 day/, at);
  await open('#daily'); await p.waitForSelector('.daily [role=status]');
  assert.equal(await p.innerText('.daily .stem'), stem, `${at}: the same question all day`);
  assert.equal(await p.locator('.daily .choice:not([disabled])').count(), 0, `${at}: one try`);
  await open('#home'); await p.waitForSelector('.streakw a[href="#daily"]');
  assert.match(await p.innerText('main'), /Daily ICDC\s+Done/, at);
  await open('#daily'); await p.click('#dailymore'); await p.waitForSelector('.study #howsure'); assert.match(await p.innerText('.qhead'), /1 of 20/, at); await open('#home'); await p.waitForSelector('.streakw');
  assert.equal(await p.locator('.streakw').first().innerText(), studied, `${at}: the daily answer leaves the study streak alone`);

  await open('#flashcards'); await p.click('#deal'); await report('flashcards');
  await open('#mock-tests'); await p.click('#tstart'); await p.waitForSelector('#report'); await report('mock');
  await open('#profile'); await p.fill('#ftext', 'Please add more roleplays'); await p.locator('#sec-feedback').scrollIntoViewIfNeeded(); await shot('feedback');
  await p.click('#sec-feedback .btn'); await p.waitForFunction(() => !document.querySelector('#ftext').value);
  await c.close();
  console.log(`ok  ${at}: daily question, both streaks, reports and feedback`);
}
assert.equal(sent.length, 8); assert.ok(sent.every(([, status]) => status === 200), JSON.stringify(sent));
await b.close(); assert.deepEqual(errors, []); console.log('All good');
