// Readiness, speed round, duels and the daily leaderboard.
// Needs the dev-google server: BASE=http://localhost:3457/ OUT=folder node tests/features.browser.js
import { localSite } from './local-site.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = localSite(), OUT = process.env.OUT, errors = [], b = await chromium.launch();
const person = async (w = 1280, h = 800) => {
  const c = await b.newContext({ viewport: { width: w, height: h } }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.stack));
  await c.addInitScript(() => { try { localStorage.setItem('study-tour', 'off'); } catch { /* a blank page has no storage */ } });
  return p;
};
const shot = async (p, n) => { assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${n}: scrolls sideways`); if (OUT) await p.screenshot({ path: `${OUT}/f-${n}.png` }); };
const go = async (p, h) => { await p.evaluate(h => { location.hash = h; }, h); await p.waitForTimeout(300); };

for (const [w, h] of [[1280, 800], [320, 640]]) {
  const p = await person(w, h);
  await p.goto(U + '#try'); await p.waitForSelector('.choice');
  await go(p, 'readiness'); await p.waitForSelector('.ready'); assert.match(await p.innerText('.ready'), /Too early to say/); await shot(p, 'ready-' + w);
  await go(p, 'speed'); await p.click('#go'); await p.waitForSelector('.speed .choice');
  await p.click('.speed .choice'); await p.keyboard.press('2'); assert.match(await p.innerText('.speed'), /seconds · \d right/); await shot(p, 'speed-' + w);
  await p.evaluate(() => { const now = Date.now; Date.now = () => now() + 61000; }); await p.waitForSelector('#go');
  assert.match(await p.innerText('.speed'), /\d right out of 2/);
  await go(p, 'pairs'); await p.click('#mode'); await p.waitForSelector('.duelturn');
  for (let i = 0; i < 10; i++) { assert.match(await p.innerText('.duelturn'), new RegExp(`Player ${i % 2 + 1}'s turn`)); await p.click('[data-term]'); if (!i) await shot(p, 'duel-' + w); await p.click('#next'); }
  assert.match(await p.innerText('main'), /wins\.|tie\./);
  await go(p, 'daily'); await p.click('.daily .choice'); await p.waitForSelector('#dboard h2'); assert.match(await p.innerText('#dboard'), /Sign in/);
  await go(p, 'home'); for (const href of ['#speed', '#readiness']) assert.ok(await p.$(`main a[href="${href}"]`), href);
  await shot(p, 'home-' + w);
  await p.context().close();
  console.log(`ok  ${w}px: readiness, speed round, duel, leaderboard note for guests`);
}

// An advisor and a student: the student is listed only after saying yes.
const signIn = async (p, email) => {
  await p.goto(U);
  assert.equal(await p.evaluate(async email => {
    const { nonce } = await (await fetch('/api/signin')).json(), credential = await (await fetch(`/fake-google?email=${email}&nonce=${nonce}`)).text();
    const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential, remember: true }) });
    if (res.ok) { const { me, session, remember } = await res.clone().json(); (await import('/js/device.js')).startDevice({ ...me, session, remember }); }
    return res.status;
  }, email), 200);
  await p.goto(U + '#home'); await p.reload(); await p.waitForSelector('body.in');
};
const api = (p, path, body) => p.evaluate(async ([path, body]) => (await fetch('/api' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})).json(), [path, body]);
const t = Date.now(), boss = await person(), kid = await person();
await signIn(boss, `boss${t}@example.com`); await signIn(kid, `kid${t}@example.com`);
const { code } = await api(boss, '/chapter', { name: 'Test Chapter', advisor: 'Boss' });
await api(kid, '/chapter/join', { code, name: 'Kid Student' });
const { waiting } = await api(boss, '/chapter'); await api(boss, '/chapter/allow', { id: waiting[0].id });
await go(kid, 'chapter'); await kid.waitForSelector('#onboard');
await go(kid, 'daily'); await kid.click('.daily .choice'); await kid.waitForSelector('#ondaily');
assert.equal(await kid.isChecked('#ondaily'), false); assert.match(await kid.innerText('#dboard'), /Nobody on the board/);
assert.equal((await api(boss, '/chapter')).daily.length, 0, 'listed without saying yes');
await kid.check('#ondaily'); await kid.waitForSelector('#dboard .scores li');
assert.match(await kid.innerText('#dboard .scores'), /(Right|Missed), 1 day streak/); await shot(kid, 'board');
assert.equal((await api(boss, '/chapter')).daily.length, 1);
console.log('ok  the daily leaderboard lists only those who said yes');
await b.close(); assert.deepEqual(errors, []); console.log('All good');
