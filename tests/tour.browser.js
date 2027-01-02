// Onboarding: a setup card, a sample question on the practice screen, then a tour of the site. Once.
// Needs the dev-google server: BASE=http://localhost:3457/ OUT=folder node tests/tour.browser.js
import { localSite } from './local-site.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const misses = [], U = localSite(), OUT = process.env.OUT, errors = [], b = await chromium.launch();
const person = async (width, height, colorScheme = 'light') => {
  const c = await b.newContext({ viewport: { width, height }, colorScheme, deviceScaleFactor: OUT ? 2 : 1 }), p = await c.newPage();
  p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.stack));
  await p.goto(U + '#try'); await p.waitForSelector('#tour .tcard');
  return p;
};
// The card is wholly on screen and nothing spills out of it.
const fits = p => p.evaluate(() => ['.tcard', '.next'].every(s => { const r = document.querySelector('#tour ' + s).getBoundingClientRect(); return r.width > 20 && r.height > 10 && r.left >= -8 && r.top >= -8 && r.right <= innerWidth + 8 && r.bottom <= innerHeight + 8; }) && (() => { const c = document.querySelector('#tour .tcard'); return c.scrollWidth <= c.clientWidth + 1; })());
// The highlight sits around its target: the same gap on every side, except where the screen edge cuts it off.
const off = p => p.evaluate(() => {
  const t = document.querySelector('[data-spot]'), h = document.querySelector('#tour .thole'); if (!t) return '';
  const a = t.getBoundingClientRect(), b = h.getBoundingClientRect(), W = innerWidth, H = innerHeight;
  const want = [Math.max(2, a.left - 6), Math.max(2, a.top - 6), Math.min(W - 2, a.right + 6), Math.min(H - 2, a.bottom + 6)], got = [b.left, b.top, b.right, b.bottom];
  if (want.some((v, i) => Math.abs(v - got[i]) > 1)) return `box ${got.map(Math.round)} but target wants ${want.map(Math.round)}`;
  return a.right <= 0 || a.bottom <= 0 || a.left >= W || a.top >= H ? 'target is off screen' : '';
});
// Goes through whatever tour is open and returns its titles.
const walk = async (p, at, name) => {
  const titles = [];
  await p.waitForSelector('#tour .tcard');
  while (await p.$('#tour')) {
    titles.push(await p.innerText('#tour h2'));
    assert.ok(await fits(p), `${at}: ${titles.at(-1)} off screen`);
    await p.waitForTimeout(450); // anything still sliding into place has arrived
    const wrong = await off(p); if (wrong) misses.push(`${name} ${at} "${titles.at(-1)}": ${wrong}`);
    if (OUT) await p.screenshot({ path: `${OUT}/${name}-${at}-${titles.length}.png` });
    const end = ['Got It', 'Done'].includes(await p.innerText('#tour .next'));
    await p.click('#tour .next');
    if (end) break;
    assert.ok(titles.length < 20, 'the tour ends');
  }
  return titles;
};
const solve = async p => { await p.click('.sampleq .choice[data-k="A"]'); await p.click('.sampleq [data-sure="sure"]'); };

for (const [w, h, scheme] of [[1920, 875, 'dark'], [1280, 800, 'light'], [1280, 800, 'dark'], [1024, 600, 'light'], [820, 1180, 'light'], [700, 500, 'dark'], [390, 700, 'light'], [320, 568, 'dark']]) {
  const p = await person(w, h, scheme), at = `${w}-${scheme}`;
  assert.equal(await p.innerText('#tour h2'), 'Welcome to GetGlass', at);
  assert.equal(await p.$('#tuser'), null, `${at}: guests have no username`);
  await p.fill('#tname', 'Sam'); await p.selectOption('#tevent', 'Professional Selling');
  await p.click('#tour .next'); await p.waitForSelector('.sampleq');
  const asking = await walk(p, at, 'question');
  assert.ok(asking.includes('Pick an answer') && asking.includes('Then say how sure you are') && asking.includes('Leave any time'), `${at}: ${asking}`);
  assert.deepEqual(await p.$$eval('.sampleq .choice span:not(.letter)', l => l.map(e => e.textContent).filter(t => /rrect/.test(t))), ['Correct', 'Incorrect', 'Incorrect', 'Incorrect'], at);
  await solve(p);
  assert.deepEqual(await walk(p, at, 'answer'), ['Learn the why', 'Keep going'], at);
  await p.click('#next');
  const site = await walk(p, at, 'tour');
  assert.equal(site.length, 11, at);
  await p.waitForTimeout(600);
  assert.equal(await p.$('#tour'), null, `${at}: shown twice`);
  assert.equal(await p.evaluate(() => location.hash), '#home', `${at}: lands on Home`);
  assert.equal(await p.$('.study'), null, `${at}: no set started by itself`);
  await p.reload(); await p.waitForSelector('.now'); await p.waitForTimeout(400);
  assert.equal(await p.$('.study'), null, `${at}: still Home after a reload`);
  assert.equal(await p.$('.sampleq'), null, `${at}: still on the sample`);
  await p.goto(U + '#profile'); await p.reload(); await p.waitForSelector('#pevent');
  assert.equal(await p.inputValue('#pevent'), 'Professional Selling', at);
  assert.match(await p.innerText('main'), /Sam/, at);
  await p.click('#replay'); await p.waitForSelector('#tour');
  assert.equal(await p.inputValue('#tname'), 'Sam', `${at}: replay keeps what you typed`);
  await p.click('#tour .tskip'); await p.waitForSelector('#tour', { state: 'detached' }); // a replay can be left
  await p.context().close();
}
assert.deepEqual(misses, []);
{
  const p = await person(1280, 800); await p.click('#tour .next'); await p.waitForSelector('.sampleq'); await p.waitForSelector('#tour');
  for (const [w, h] of [[900, 600], [390, 700], [1440, 900]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(500);
    assert.equal(await off(p), '', `resized to ${w}`);
  }
  await p.evaluate(() => { document.querySelector('[data-spot]').style.marginTop = '40px'; }); await p.waitForTimeout(100);
  assert.equal(await off(p), '', 'the target moved');
  await p.context().close();
}
console.log('ok  the highlight follows its target through resizes and moves');
console.log('ok  setup, site tour and first question fit on screen, once, and can be replayed');

// The first run can't be skipped: no Skip, Escape does nothing, other pages lead back, and the sample must be solved.
{
  const p = await person(1280, 800), stuck = async () => {
    assert.equal(await p.isVisible('#tour .tskip'), false);
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    assert.ok(await p.isVisible('#tour .tcard'), 'Escape left it');
  };
  await stuck(); await p.click('#tour .next');
  await p.waitForSelector('.sampleq'); await stuck(); await walk(p, 'stuck', 'q');
  await p.click('#sections a[href="#progress"]'); await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => location.hash), '#sample');
  await p.click('.sampleq .choice[data-k="B"]'); await p.click('.sampleq [data-sure="sure"]');
  assert.match(await p.innerText('.sampleq [role=alert]'), /Try again/); assert.equal(await p.$('#next'), null);
  await p.reload(); await p.waitForSelector('#tour #tname'); await p.click('#tour .next'); // a reload starts the first run over
  await walk(p, 'stuck', 'q'); await solve(p); await walk(p, 'stuck', 'a'); await p.click('#next');
  await p.waitForSelector('#tour'); await stuck(); await walk(p, 'stuck', 's');
  await p.waitForTimeout(400); assert.equal(await p.evaluate(() => location.hash), '#home');
  assert.equal(await p.evaluate(() => JSON.stringify(localStorage)).then(s => s.includes('Sample Question 1')), false);
  await p.context().close();
}
console.log('ok  first run: nothing leaves it, and the sample question must be solved');

// "Start the 20 Questions" goes straight in as a guest: walkthrough, then 20 ICDC questions.
{
  const c = await b.newContext({ viewport: { width: 1280, height: 800 } }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.stack));
  await p.goto(U); await p.click('a:has-text("Start the 20 Questions")');
  await p.waitForSelector('#tour #tname'); await p.click('#tour .next');
  await walk(p, 'start20', 'q'); await solve(p); await walk(p, 'start20', 'a'); await p.click('#next');
  await p.reload(); await p.waitForSelector('#tour #tname'); await p.click('#tour .next'); // a reload keeps the promise of 20
  await walk(p, 'start20', 'q'); await solve(p); await walk(p, 'start20', 'a'); await p.click('#next');
  await walk(p, 'start20', 's');
  await p.waitForSelector('.study:not(.sampleq) .choice');
  assert.match(await p.innerText('.qhead'), /Question 1 of 20/);
  assert.match(await p.innerText('.mix'), /20 ICDC questions/);
  assert.equal(await p.evaluate(() => localStorage.getItem('study-start')), null);
  await p.reload(); await p.waitForSelector('body.in'); await p.waitForTimeout(500);
  assert.equal(await p.$('#tour'), null);
  await c.close();
}
console.log('ok  Start the 20 Questions: walkthrough, then 20 ICDC questions');

// A new account also picks a username, and a taken one keeps the card open.
for (const [who, user, taken] of [['first', 'onboard_one', false], ['second', 'onboard_one', true]]) {
  const c = await b.newContext({ viewport: { width: 1280, height: 800 } }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.stack));
  await p.goto(U);
  assert.equal(await p.evaluate(async email => {
    const { nonce } = await (await fetch('/api/signin')).json(), credential = await (await fetch(`/fake-google?email=${email}&nonce=${nonce}`)).text();
    const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential, remember: true }) });
    if (res.ok) { const { me, session, remember } = await res.clone().json(); (await import('/js/device.js')).startDevice({ ...me, session, remember }); }
    return res.status;
  }, `tour-${who}-${Date.now()}@example.com`), 200);
  await p.goto(U + '#home'); await p.reload();
  await p.waitForSelector('#tuser');
  const name = user + '_' + (process.env.RUN ||= String(Date.now() % 100000));
  await p.fill('#tuser', name); await p.click('#tour .next');
  if (taken) { await p.waitForSelector('#tour [role=alert]'); assert.equal(await p.innerText('#tour h2'), 'Welcome to GetGlass'); }
  else await p.waitForSelector('.sampleq');
  await c.close();
}
console.log('ok  a new account picks a username, and a taken one is refused');
await b.close(); assert.deepEqual(errors, []); console.log('All good');
