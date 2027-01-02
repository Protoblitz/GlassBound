// Plays through Learning mode in a real browser. Needs the dev-google server: BASE=http://localhost:3457/ OUT=folder node tests/learning.browser.js
import { localSite } from './local-site.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = localSite(), OUT = process.env.OUT, me = `learn${Date.now()}@example.com`, errors = [];
const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' }), p = await c.newPage(); await c.route('**/api/bank', r => r.fulfill({ json: { questions: [{ id: 'none', fp: 'none', familyId: 'none', stem: 'Not for practice', choices: [], answerStatus: 'missing', occurrences: [] }], sources: [{ id: 'none', name: 'None' }] } })); await c.addInitScript(() => { try { localStorage.setItem('study-tour', 'off'); } catch { /* a blank page has no storage */ } });
p.on('pageerror', e => { errors.push(e.message); console.log('page error', e.stack); }); p.setDefaultTimeout(8000);
const shot = async n => { if (OUT) await p.screenshot({ path: `${OUT}/${n}.png` }); };
const docs = () => p.evaluate(async () => (await (await fetch('/api/docs?since=0', { headers: { 'X-Study-Account': encodeURIComponent(JSON.parse(localStorage.getItem('study-me')).email) } })).json()).docs);
const saved = async () => { await p.waitForTimeout(700); await p.waitForFunction(() => document.querySelector('#store-kind').textContent === 'Saved', null, { timeout: 30000 }); };
await p.goto(U);
await p.evaluate(async email => {
  const { nonce } = await (await fetch('/api/signin')).json(), credential = await (await fetch(`/fake-google?email=${email}&nonce=${nonce}`)).text();
  const loginResponse = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential, remember: true }) });
  if (loginResponse.ok) {
    const { me, session, remember } = await loginResponse.clone().json();
    (await import('/js/device.js')).startDevice({ ...me, session, remember });
  }
  const r = loginResponse; if (!r.ok) throw new Error(await r.text());
}, me);
// 60 made-up questions, and an old set saved before this version: no confidence, an old-style guess and a miss.
await p.evaluate(async email => {
  const T = ['Pricing', 'Promotion', 'Selling'], day = 864e5, at = Date.now() - 3 * day;
  const puts = Array.from({ length: 60 }, (_, i) => ['questions', { id: 'q' + i, fp: 'f' + i, familyId: 'q' + i, stem: `Made-up question number ${i}: which of these choices is the right one?`, choices: ['A', 'B', 'C', 'D'].map(k => ({ key: k, text: `Option ${k} of ${i}` })), answer: 'A', answerStatus: 'source', occurrences: [], ia: T[i % 3] }]);
  puts.push(['sessions', { id: 's_old', mode: 'mixed', ia: null, n: 3, queue: ['q0', 'q1', 'q2'], idx: 3, startedAt: at, endedAt: at + 9, items: [['q0', 'A', null], ['q1', 'A', 'guess'], ['q2', 'B', null]].map(([qid, choice, confidence], i) => ({ qid, familyId: qid, choice, correct: choice === 'A', confidence, ms: 9, at: at + i })) }]);
  const r = await fetch('/api/docs', { method: 'POST', headers: { 'X-Study-Account': encodeURIComponent(email), 'Content-Type': 'application/json' }, body: JSON.stringify({ puts, dels: [] }) }); if (!r.ok) throw new Error(await r.text());
}, me);
const before = JSON.stringify((await docs()).find(d => d[1] === 's_old')[2]);
await p.reload(); await p.waitForSelector('body.in');
assert.equal(await p.locator('#due').count(), 0); assert.match(await p.innerText('.fill'), /1 of 60 learned/); console.log('ok  old answers read: 1 learned, the guess is not');
await p.goto(U + '#practice'); await p.waitForSelector('#mixer');
await p.click('.chip[data-v="adaptive"]'); await p.fill('#howmany', '10'); await shot('setup'); await p.click('#go');
const stem = () => p.innerText('.stem'), ans = async (k, how) => { await p.click(`.choice[data-k=${k}]`); await p.click(`[data-sure=${how}]`); await p.waitForSelector('#next'); };
assert.ok(await p.isDisabled('[data-sure=sure]')); await shot('question');
await p.click('.choice[data-k=B]'); await shot('picked'); const first = await stem(); await p.click('[data-sure=sure]'); await p.waitForSelector('#next');
assert.match(await p.innerText('.why'), /comes back later in this set, and again tomorrow/); assert.match(await p.innerText('.why'), /front of your reviews/); await shot('sure-but-wrong');
assert.equal(await p.locator('.line i').count(), 11); await p.click('#next');
// Looking back at an answered question changes nothing, and the open one waits.
const live = await stem(); await p.click('.choice[data-k=C]'); await p.click('#count'); assert.equal(await p.locator('.grid button').count(), 2);
await p.click('[data-look="0"]'); assert.equal(await stem(), first); assert.equal(await p.locator('[data-sure]').count(), 0); await shot('look-back');
await p.click('#next'); assert.equal(await stem(), live); assert.equal(await p.locator('.choice.picked').count(), 1); console.log('ok  looked back at an answered question and returned');
for (let i = 0; i < 5; i++) { assert.notEqual(await stem(), first); await ans('A', ['sure', 'unsure', 'guess'][i % 3]); await p.click('#next'); }
assert.equal(await stem(), first); assert.match(await p.innerText('.mix'), /You missed this one earlier/); await shot('back-again'); console.log('ok  missed question came back after 5 others');
await saved(); await p.reload(); await p.waitForSelector('body.in'); await p.goto(U + '#practice'); await p.waitForSelector('.stem');
assert.equal(await stem(), first); console.log('ok  reload lands on the second try, not past it');
await p.click('.choice[data-k=A]'); await p.keyboard.press('Enter'); await p.waitForSelector('#next'); await p.click('#next');
while (await p.locator('.choice').count()) { await ans('A', 'unsure'); await p.click('#next'); }
assert.match(await p.innerText('h1'), /9 of 10 right/); assert.match(await p.innerText('main'), /1 you missed came back later in the set, and you got it right/); await shot('results'); console.log('ok  score counts first tries');
await saved(); const all = await docs(), set = all.filter(d => d[0] === 'sessions' && d[1] !== 's_old')[0][2];
assert.equal(JSON.stringify(all.find(d => d[1] === 's_old')[2]), before); assert.equal(set.items.length, 11); assert.deepEqual(set.items.filter(i => i.retry).map(i => i.confidence), ['sure']); console.log('ok  old set untouched, new set saved');
for (const [w, h, n] of [[320, 568, 'small'], [820, 1180, 'ipad'], [1440, 900, 'pc']]) { await p.setViewportSize({ width: w, height: h }); await p.goto(U + '#practice'); if (await p.locator('#new').count()) await p.click('#new'); await p.waitForSelector('#mixer, .stem'); if (await p.locator('#go').count()) await p.click('#go'); await p.click('.choice >> nth=1'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n); await shot(n); await p.click('[data-sure=guess]'); await p.waitForSelector('#next'); await p.click('#next'); }
// Crossing out: strikes a choice, takes the pick back, survives a reload, and tapping it brings it back.
await p.goto(U + '#practice'); await p.waitForSelector('.stem'); const on = await stem();
await p.click('.choice[data-k=B]'); await p.click('[data-out=B]'); assert.equal(await p.locator('.choice.picked').count(), 0); assert.equal(await p.locator('.choice.off').count(), 1);
await saved(); await p.reload(); await p.waitForSelector('.stem'); assert.equal(await stem(), on); assert.equal(await p.locator('.choice.off[data-k=B]').count(), 1);
await p.click('.choice[data-k=B]'); assert.equal(await p.locator('.choice.off').count(), 0); assert.equal(await p.locator('.choice.picked').count(), 1); console.log('ok  crossed out and brought back');
// Leaving keeps the set, a second one can be done meanwhile, and the first picks up at the same question.
const doneSoFar = async () => (await docs()).filter(d => d[0] === 'sessions' && !d[2].endedAt).map(d => d[2].items.length);
await p.click('#quit'); await p.waitForSelector('#stop'); assert.match(await p.innerText('#go'), /Resume/); await shot('left');
await p.reload(); await p.waitForSelector('#stop'); await p.goto(U + '#practice'); await p.waitForSelector('#mixer [data-resume]'); await shot('waiting');
await p.click('#mixer #go'); await p.waitForSelector('.stem'); await ans('A', 'sure'); await p.click('#quit'); await p.waitForSelector('#stop'); await saved(); assert.equal((await doneSoFar()).length, 2);
await p.goto(U + '#practice'); await p.waitForSelector('#mixer [data-resume]'); assert.equal(await p.locator('#mixer [data-resume]').count(), 2); await p.locator('#mixer [data-resume]').nth(1).click(); await p.waitForSelector('.stem'); assert.equal(await stem(), on);
if (!await p.isVisible('#done')) await p.click('#count'); await p.click('#done'); await p.waitForSelector('#setdone'); assert.match(await p.innerText('h1'), /right/); await p.click('#setdone'); console.log('ok  left a set, did another, came back to the same question, ended it');
await p.goto(U + '#bank'); await p.waitForSelector('[data-stand=mastered]'); await shot('questions');
assert.deepEqual(errors, []); console.log('All good'); await b.close();
