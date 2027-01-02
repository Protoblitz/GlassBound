// Guest mode: the whole bank without an account, kept in this browser, moved into a new account and not into one already in use.
// Needs the dev-google server: BASE=http://localhost:3457/ OUT=folder node tests/guest.browser.js
import { localSite } from './local-site.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = localSite(), OUT = process.env.OUT, t = Date.now(), errors = [], b = await chromium.launch();
const person = async (w = 1280, h = 900, scheme = 'light') => {
  const c = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: OUT ? 2 : 1 }), p = await c.newPage(); p.setDefaultTimeout(8000); await c.addInitScript(() => { try { localStorage.setItem('study-tour', 'off'); } catch { /* a blank page has no storage */ } }); p.on('pageerror', e => errors.push(e.stack));
  // The sign-in page loads Google's script; the test doesn't depend on Google being reachable.
  await c.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'text/javascript', body: 'window.google={accounts:{id:{initialize(){},renderButton(){}}}}' }));
  p.calls = []; p.on('request', r => { const u = new URL(r.url()); if (u.pathname.startsWith('/api')) p.calls.push(`${r.method()} ${u.pathname}`); });
  return p;
};
const login = async (p, email) => { assert.equal(await p.evaluate(async email => {
  const { nonce } = await (await fetch('/api/signin')).json(), credential = await (await fetch(`/fake-google?email=${email}&nonce=${nonce}`)).text();
  const loginResponse = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential, remember: true }) });
  if (loginResponse.ok) {
    const { me, session, remember } = await loginResponse.clone().json();
    (await import('/js/device.js')).startDevice({ ...me, session, remember });
  }
  return loginResponse.status;
}, email), 200); await p.goto(U); await p.reload(); };
const shot = async (p, n) => { if (OUT) await p.screenshot({ path: `${OUT}/g-${n}.png` }); };
const main = p => p.innerText('main'), dbs = p => p.evaluate(async () => (await indexedDB.databases()).map(d => d.name));
const answer = async (p, n) => { for (let i = 0; i < n; i++) { await p.click('.choice'); await p.click('[data-sure=sure]'); await p.waitForSelector('#why'); await p.click('#next'); } };
const start = async p => { await p.goto(U); await p.click('.hero .try a'); await p.waitForSelector('.choice'); };

const a = await person(); await a.goto(U); await a.waitForSelector('.hero .try'); await shot(a, 'front'); await a.click('.hero .try a'); await a.waitForSelector('.choice');
assert.match(await a.innerText('.qhead'), /1 of 20/); assert.match(await main(a), /saved only in this browser/); await shot(a, 'question');
await a.click('.choice'); await a.click('[data-sure=sure]'); await a.waitForSelector('#why'); assert.match(await main(a), /Why it's right/); assert.match(await main(a), /Next review|It comes back later/); await a.click('#next');
await answer(a, 2); await a.reload(); await a.waitForSelector('.choice'); assert.match(await a.innerText('.qhead'), /Question 4 of/); console.log('ok  one click to the first of 20 questions, and a reload keeps the place');
for (const h of ['plan', 'questions', 'progress', 'profile', 'mock-tests', 'flashcards']) { await a.evaluate(h => { location.hash = h; }, h); await a.waitForTimeout(300); assert.doesNotMatch(await main(a), /Sign In to Use This/, h); }
const all = await a.evaluate(async () => (await (await fetch('/api/bank')).json()).questions.length); a.calls.pop(); assert.ok(all > 20);
await a.evaluate(() => { location.hash = 'questions'; }); await a.waitForFunction(n => document.querySelector('main').innerText.replaceAll(',', '').includes(n), String(all)); console.log('ok  a guest has the whole bank and the study pages');
for (const h of ['people', 'chapter', 'challenge', 'members']) { await a.evaluate(h => { location.hash = h; }, h); await a.waitForFunction(() => /Sign In to Use This/.test(document.querySelector('main').innerText)); }
console.log('ok  pages about other people ask for an account');
assert.deepEqual([...new Set(a.calls)], ['GET /api/me', 'GET /api/bank']); console.log('ok  only the sign-in button and the bank are asked of the server');
await a.click('nav .gi'); await a.waitForSelector('.signin'); assert.match(await main(a), /guest answers move/); await a.goBack(); await a.waitForSelector('body.in.guest'); console.log('ok  back from the sign-in page to the same answers');
await a.evaluate(() => { location.hash = 'practice'; }); await a.waitForSelector('.choice'); await answer(a, 2);

const email = `gus${t}@example.com`; await login(a, email); await a.waitForFunction(() => /are in your account now/.test(document.querySelector('#toast').textContent));
assert.equal(await a.evaluate(() => document.body.classList.contains('guest')), false); await a.waitForTimeout(1500);
const docs = await a.evaluate(async () => (await (await fetch('/api/docs?since=0', { headers: { 'X-Study-Account': encodeURIComponent(JSON.parse(localStorage.getItem('study-me')).email) } })).json()).docs), of = c => docs.filter(d => d[0] === c && d[2]);
assert.equal(of('sessions').length, 1); assert.equal(of('sessions')[0][2].items.filter(i => !i.retry).length, 5);
assert.ok(!(await dbs(a)).includes('study:guest')); assert.equal(await a.evaluate(() => localStorage.getItem('study-guest')), null); await shot(a, 'moved'); console.log('ok  signing in to a new account moves the answers there');
const a2 = await person(); await a2.goto(U); await login(a2, email); await a2.waitForSelector('body.in'); await a2.goto(U + '#questions'); await a2.waitForFunction(n => document.querySelector('main').innerText.replaceAll(',', '').includes(n), String(all)); console.log('ok  and they show on another device');

const c = await person(); await start(c); await answer(c, 2); await login(c, email); await c.waitForFunction(() => /weren't added/.test(document.querySelector('#toast').textContent)); await c.waitForTimeout(1200);
assert.equal((await c.evaluate(async () => (await (await fetch('/api/docs?since=0', { headers: { 'X-Study-Account': encodeURIComponent(JSON.parse(localStorage.getItem('study-me')).email) } })).json()).docs)).filter(d => d[0] === 'sessions' && d[2]).length, 1); assert.ok((await dbs(c)).includes('study:guest')); console.log('ok  an account already in use is left alone, and the guest answers stay');

// The page closes at the worst moments: while the answers are being written, and after that but before the guest copy is gone.
for (const cut of ['writing', 'tidying']) {
  const p = await person(), mail = `cut${cut}${t}@example.com`; await start(p); await answer(p, 2); const other = await p.context().newPage(); await other.goto(U + '#home'); await other.waitForSelector('body.in.guest');
  await p.addInitScript(cut => {
    if (sessionStorage.getItem('cut-done')) return;
    const dead = () => { sessionStorage.setItem('cut-done', '1'); };
    if (cut === 'tidying') { const real = indexedDB.deleteDatabase.bind(indexedDB); IDBFactory.prototype.deleteDatabase = function (n) { if (n !== 'study:guest') return real(n); dead(); return {}; }; }
    else { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { if (this.transaction.db.name.includes('@') && String(k).startsWith('sessions\n')) { dead(); this.transaction.abort(); throw new Error('page closed'); } return put.call(this, v, k); }; }
  }, cut);
  await login(p, mail); await p.waitForFunction(() => sessionStorage.getItem('cut-done')); await p.waitForTimeout(500);
  await p.reload(); await p.waitForFunction(() => /are in your account now/.test(document.querySelector('#toast').textContent)); await p.waitForTimeout(1200);
  const l = (await p.evaluate(async () => (await (await fetch('/api/docs?since=0', { headers: { 'X-Study-Account': encodeURIComponent(JSON.parse(localStorage.getItem('study-me')).email) } })).json()).docs)).filter(d => d[2]);
  assert.deepEqual(l.filter(d => d[0] === 'sessions').map(d => d[2].items.length), [2], cut); assert.ok(!(await dbs(p)).includes('study:guest'), cut);
  await other.waitForFunction(() => document.body.classList.contains('in') && !document.body.classList.contains('guest')); await p.context().close();
}
console.log('ok  closing the page partway through the move loses nothing, and another open tab follows');

const d = await person(); await start(d); await d.route('**/api/**', r => r.abort()); await d.reload(); await d.waitForSelector('.choice'); while (!(await d.$('.keep'))) await answer(d, 1); await d.waitForSelector('.keep'); assert.match(await main(d), /of 20 right/); await shot(d, 'results');
await d.evaluate(() => { location.hash = 'profile'; }); await d.waitForSelector('#wipe'); await d.click('#wipe'); await d.click('#wipe'); await d.waitForSelector('.hero').catch(async () => { await d.unroute('**/api/**'); await d.reload(); await d.waitForSelector('.hero'); }); assert.ok(!(await dbs(d)).includes('study:guest')); console.log('ok  works with no server, and can be erased');

for (const [w, h, s] of [[390, 844, 'light'], [390, 844, 'dark'], [320, 568, 'light'], [820, 1180, 'dark'], [844, 390, 'light']]) {
  const p = await person(w, h, s), at = `${w}-${s}`; await p.goto(U); await p.waitForSelector('.hero .try'); await shot(p, 'front-' + at);
  assert.ok(await p.evaluate(() => { const r = document.querySelector('.hero .try a').getBoundingClientRect(); return r.height > 30 && r.bottom <= innerHeight && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.try'); }), at + ': link hidden');
  await p.click('.hero .try a'); await p.waitForSelector('.choice'); await answer(p, 1); await p.evaluate(() => { location.hash = '#home'; }); await p.waitForSelector('body.in.guest'); await shot(p, 'home-' + at);
  assert.ok(await p.isVisible('nav .gi') || await p.isVisible('#menu'), at); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, at); await p.context().close();
}
console.log('ok  fits phones and iPads');
await b.close(); assert.deepEqual(errors, []); console.log('All good');
