// UI layer. Renders views into <main> from the in-memory state, saves through store.js.
import {
  piLabel,
  COMPETITION, BLUEPRINTS, ACTIVE_BLUEPRINT, IAS, scorable, mergeRecords, iaStats, recommend, pickQuestions,
  annotateAttempts, allAttempts, scoreSession, localISO, daysBetween, linkFamily, unlinkFamily, matchIA, iaFromPI,
  predictAreas, sortQuestions, nearIdentical, reviewPlan, reviewCounts, homeStats, resumeAt, shownChoices, showing, soundSession, openIA,
  DIFFICULTIES, difficulty, examLevels, fits, repeated, DUPLICATES, applyTopicHints, adjustRatings, poolFor, NO_TOPIC, standings, slots, placeRetry, weakSkills, pickReason, countsIn, unsureKey, officialKey, setGoal,
} from './model.js';
import { STUDY } from './study-config.js';
import { currentSession, offlineAccount, startDevice, pendingLogout, finishLogout, clearDevice, lockDevice, watchDevice, expired } from './device.js';
import { openStore, putMany, forgetDevice, api } from './store.js';
import { askSignIn, viewPeople } from './account.js';
import { glass, pour, graphs, testScores, drawGraphs } from './home.js';
import { makeTests } from './tests.js';
import { isTest, mergeTests, regrade } from './tests-model.js';
import { ALL_DAYS, joinGlasses, pickOf, planned, progress, toSave, TARGETS } from './plan-model.js';
import { makePlan } from './plan.js';
import { makeMistakes, warmup, WARM } from './mistakes.js';
import { makeTopics } from './topics.js';
import { makeGoal } from './goal.js';
import { streak } from './streak.js';
import { makeProfile, applyLook } from './profile.js';
import { makeHistory } from './history.js';
import { makeBoard } from './board.js';
import { flame, tier, burst } from './flair.js';
import { measure, award, badge, TIERED, ONCE, SECRET } from './awards.js';
import { predicted, recap, quickSize, whyCounts, piRows, WHY } from './insights.js';
import { makePairs } from './pairs.js';
import { makeSocial, whoCode } from './social.js';
import { startTour, HOME_STOPS, QUESTION_STOPS, ANSWER_STOPS } from './tour.js';
import { EVENTS } from './events.js';
import { openReport, REPORT_BTN, FEEDBACK, bindFeedback } from './report.js';
import { makeDaily, dailyStreak, answeredToday } from './daily.js';
import { shareScore } from './scorecard.js';
import { makeReadiness } from './readiness.js';
import { makeSpeed } from './speed.js';
import { makeSkills } from './skills.js';
import { joinCode, makeChapter } from './chapter.js';
import { makeRoleplay } from './roleplay.js';
import { makeCards } from './cards.js';
import { makeChallenge, linkCode } from './challenge.js';
import { GUEST, isGuest, setGuest, moveGuest, followTabs, makeGuest } from './guest.js';
import { loadLibrary, withLibrary } from './library.js';

// Difficulty and topic estimates, fetched with the questions. Without them everything shows as not rated.
let BASE = new Map(), RATINGS = BASE, MOVED = new Map(), TOPICS = new Map(); // BASE is Claude's estimate; RATINGS has your answers applied
const loadRatings = () => import('./ratings.js').then(m => { BASE = RATINGS = m.RATINGS; TOPICS = m.TOPICS; }).catch(() => {});

const $ = s => document.querySelector(s);
const main = $('#main');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (k, n) => n ? Math.round(k / n * 100) + '%' : '–';
const fmtDate = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

const S = { me: null, store: null, questions: new Map(), sessions: new Map(), sources: new Map(), meta: { settings: { id: 'settings', level: 'Association' }, review: { id: 'review', dismissed: [] } }, loaded: false, practice: null, hideNums: localStorage.getItem('study-nums') === 'hidden' };

const PROV = {
  verified: ['Verified by you', 'ok'], source: ['Exam answer key', 'ok'], user: ['Answer entered by you (unverified)', 'warn'],
  claude: ['Unofficial answer', 'warn'],
  'original-demo': ['Original practice question', 'demo'], missing: ['No answer key: not scored', 'bad'], conflict: ['Sources disagree: not scored', 'bad'],
};
const provOf = q => q.answerStatus === 'claude' && q.answerYours ? ['Unofficial answer, picked by you', 'warn'] : q.answerStatus === 'claude' && q.answerUnsure ? ['Unofficial answer, uncertain', 'warn'] : PROV[q.answerStatus] || ['', ''];
const ICON = {
  day: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v14H4zM4 10.5h16M8.5 3.5v4M15.5 3.5v4"/></svg>',
  cup: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l8 3 8-3-3 9-5 2-5-2zM12 15v5M7.5 20h9"/></svg>',
  today: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M8.5 12l2.5 2.5 4.5-5"/></svg>',
  check: '<svg class="i" viewBox="0 0 22 22" aria-hidden="true"><path d="M4 11.5l5 5L18.5 6"/></svg>',
  cross: '<svg class="i" viewBox="0 0 22 22" aria-hidden="true"><path d="M5.5 5.5l11 11M16.5 5.5l-11 11"/></svg>',
  grid: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/></svg>',
  out: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M8 12h8"/></svg>',
  down: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  flag: '<svg class="i" viewBox="0 0 18 20" aria-hidden="true"><path d="M3 19V2h12l-3 4.5 3 4.5H3"/></svg>',
};
const EXPL_PROV = { source: 'Explanation from exam', user: 'Your note', 'original-demo': 'Written for this site', unofficial: 'Unofficial explanation' };
const IA_PROV = { source: 'from file', 'pi-code': 'from its PI code', predicted: 'estimate', user: 'set by you' };
const DIFF = { easy: 'Easy', medium: 'Medium', hard: 'Hard', none: 'Not Rated' };
const LEVEL_NAME = { State: 'Association' }; // the exams in the bank say State
const rerate = () => { ({ ratings: RATINGS, moved: MOVED } = adjustRatings(questions(), sessions(), BASE)); };
const ratedBy = q => { const m = MOVED.get(q.fp); return q.difficulty ? 'set by you' : m ? `the unofficial rating was ${DIFF[m.from].toLowerCase()}, but you got ${m.k} of ${m.n} like it right on the first try` : 'unofficial rating'; };

// The exam levels in your saved questions, in competition order, then Duplicates if any question is on more than one exam.
function levelsHere() {
  const order = ['District', 'State', 'Association', 'ICDC'], at = l => (order.indexOf(l) + 1 || 9);
  const qs = questions(), found = [...new Set(qs.flatMap(examLevels))].filter(l => l !== DUPLICATES).sort((a, b) => at(a) - at(b) || a.localeCompare(b));
  return repeated(qs).size ? [...found, DUPLICATES] : found;
}
const diffOptions = (list, cur) => { const n = {}; for (const q of list) { const d = difficulty(q, RATINGS) || 'none'; n[d] = (n[d] || 0) + 1; }
  return `<option value="">Any difficulty</option>${[...DIFFICULTIES, 'none'].filter(d => n[d]).map(d => `<option value="${d}" ${cur === d ? 'selected' : ''}>${DIFF[d]} (${n[d]})</option>`).join('')}`; };
const levelOptions = cur => `<option value="">Any exam level</option>${levelsHere().map(l => `<option value="${esc(l)}" ${cur === l ? 'selected' : ''}>${esc(LEVEL_NAME[l] || l)}</option>`).join('')}`;
const MODES = {
  adaptive: ['Smart Pick', 'Reviews that are due, plus new ones on your weak topics that count most on your exam. Exams at your level come first.'],
  mixed: ['Random', "Any question, shuffled. New ones come first, starting with exams at your level."],
  new: ['New to Me', "Only ones you've never seen, starting with exams at your level."],
  missed: ['Missed', 'Ones you got wrong last time.'],
  unsure: ['Not Sure', "Ones you guessed or weren't sure about last time."],
  due: ['Due for Review', "Ones you missed, guessed on or haven't seen for a while."],
  flagged: ['Flagged', 'Ones you flagged to come back to.'],
};
// A choice of questions in a few words, such as "Random · Pricing · Hard". Older sets saved one topic as plain text.
const listOf = v => [v ?? []].flat().filter(Boolean);
function mixName(s) {
  const some = (v, name, word) => { const l = listOf(v); return l.length > 2 ? `${l.length} ${word}` : l.map(name).join(', '); };
  return [s.label || MODES[s.mode]?.[0] || s.mode, some(s.ia, x => x === NO_TOPIC ? NO_AREA : x, 'topics'), some(s.diff, d => DIFF[d], 'difficulties'), some(s.exam, l => LEVEL_NAME[l] || l, 'exam levels')].filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
const PILL = { saved: ['Saved', 'ok'], saving: ['Saving…', ''], offline: ['Offline: will sync', 'warn'], signedout: ['Sign in to sync', 'bad'], slow: ['Still saving', 'warn'], error: ['Not synced yet', 'bad'] };
// Says nothing while saving works. A problem stays up until something is saved, and so does a save that takes too long.
let slowSave = 0;
function showStatus(kind, msg) {
  if (leaving) return;
  if (S.me && !S.me.guest && !S.me.remember) {
    if (kind === 'saving') unsaved = true;
    if (kind === 'saved') unsaved = false;
  }
  const el = $('#store-kind'), fine = kind === 'saved' || kind === 'saving';
  if (kind !== 'saving') { clearTimeout(slowSave); slowSave = 0; } else { slowSave ||= setTimeout(() => showStatus('slow'), 1e4); if (!el.hidden) return; }
  const [t, c] = PILL[kind];
  el.className = `pill ${c}`; el.title = msg || t; el.textContent = t; el.hidden = fine;
  if (kind === 'signedout' && S.loaded && !S.me.remember && !S.me.guest) return leaveAccount();
  if (kind === 'offline' && S.me && !S.me.remember && !S.me.guest) el.textContent = 'Offline · Keep this tab open until saved';
  if (kind === 'signedout' && S.loaded) toast('Sign in again to sync your saved answers.', true);
}

const guestHere = () => isGuest() && location.hash !== '#signin' && !linkCode() && !joinCode();
async function getMe() {
  const last = offlineAccount(), initial = currentSession();
  try {
    const { me, session, remember, legacy } = await api('GET', '/me', null, 4000);
    if (pendingLogout() || currentSession() !== initial) { location.reload(); return null; }
    if (me) {
      if (legacy) location.hash = '#signin';
      else if (session === initial && (remember || !expired())) return { ...me, session, remember };
      else {
        lockDevice(session);
        if (!await finishLogout()) { lockedPage(); return null; }
      }
    }
  } catch (e) {
    if (e.status === 0 && last && last.session === currentSession() && !pendingLogout()) return { ...last, away: true };
    if (!last && guestHere()) return GUEST;
    renderLoading('Connect to the internet to sign in. Reload to try again.'); return null;
  }
  clearDevice();
  if (guestHere()) return GUEST;
  const me = await askSignIn();
  if (!me.guest) startDevice(me);
  return me;
}

function lockedPage() {
  document.body.replaceChildren();
  const p = document.createElement('p'), retry = document.createElement('button');
  p.textContent = 'Your work is hidden. Connect to the internet to finish signing out.';
  retry.textContent = 'Try Again';
  retry.onclick = () => location.reload();
  document.body.append(p, retry);
  addEventListener('online', () => location.reload(), { once: true });
}

// The site used to come with its own questions. Copies of those can still be in someone's account
// (saved with a note or flag) or in a backup, so they are left out here.
const RETIRED = new Set(['src_shared', 'src_demo_v1']);
// Early imports saved these 13 under different origins. Match only the removed bank IDs.
const REMOVED_IDS = new Set([
  'q_14cpyjf2mxf', 'q_1whfdajl5kb', 'q_23l5eq75l37', 'q_264jivxjsex', 'q_26hfzfactxq',
  'q_287xg2t0tc', 'q_2cea1fmy2nq', 'q_2cmpfht4zyw', 'q_4u3rfeydkb', 'q_9eewiwrr6j',
  'q_asc99sn8ec', 'q_my30x2c5u8', 'q_x18d7yyutt',
]);
const removedQuestion = q => REMOVED_IDS.has(q.id) && !included.questions.has(q.id);
function keepQuestion(q) {
  if (removedQuestion(q)) return false;
  const occ = q.occurrences || [], mine = occ.filter(o => !RETIRED.has(o.sourceId));
  if (occ.length && !mine.length) return false;
  if (mine.length < occ.length) q.occurrences = mine;
  return true;
}

const included = { questions: new Map(), sources: new Map() };
const fromLibrary = q => withLibrary(q, included.questions.get(q.id));

// The cookie is shared across tabs, but each tab has its own in-memory study data.
let leaving = false, unsaved = false;
addEventListener('beforeunload', e => {
  if (!leaving && unsaved) { e.preventDefault(); e.returnValue = true; }
});
function leaveAccount() {
  if (leaving) return;
  leaving = true;
  S.store?.close();
  document.body.replaceChildren();
  location.reload();
}
addEventListener('study-account-changed', leaveAccount);

async function boot() {
  if (pendingLogout() && !await finishLogout()) return lockedPage();
  const pending = localStorage.getItem('study-cleanup');
  if (pending) return clearCopy(pending);
  renderLoading('Loading…');
  S.me = await getMe();
  if (!S.me) return;
  const guest = !!S.me.guest; let was = null;
  if (!guest && !watchDevice(S.me, leaveAccount, () => forgetHere(true), () => toast('Still studying? Tap or press a key to stay signed in. One minute left.', true))) return;
  document.body.classList.toggle('guest', guest); if (guest) followTabs();
  try {
    S.store = await openStore(S.me.email, { onStatus: showStatus, onRemote: applyRemote, onWait: renderLoading, patience: S.me.away ? 0 : 4000, local: guest, temporary: !guest && !S.me.remember });
    if (!guest && isGuest()) was = await moveGuest(S.store);
    const [qs, ss, src, meta, library] = await Promise.all([
      ...['questions', 'sessions', 'sources', 'meta'].map(c => S.store.all(c)),
      loadLibrary(S.store, api).catch(e => { if (!guest) throw e; return null; }),
      loadRatings(),
    ]);
    if (library) {
      for (const exam of library.sources) {
        included.sources.set(exam.id, exam);
        S.sources.set(exam.id, exam);
      }
      for (const q of library.questions) {
        included.questions.set(q.id, q);
        S.questions.set(q.id, structuredClone(q));
      }
    }
    const obsolete = qs.filter(removedQuestion).map(q => q.id);
    if (obsolete.length) await S.store.delMany('questions', obsolete);
    qs.filter(keepQuestion).forEach(q => S.questions.set(q.id, fromLibrary(q)));
    applyTopicHints(questions(), TOPICS);
    ss.filter(soundSession).forEach(x => S.sessions.set(x.id, x));
    for (const x of sessions()) if (regrade(x, questions())) saveSession(x);
    src.filter(x => !RETIRED.has(x.id)).forEach(x => S.sources.set(x.id, x));
    meta.forEach(m => { S.meta[m.id] = { ...S.meta[m.id], ...m }; });
  } catch (e) {
    // Never show an empty account when the saved one just couldn't be read.
    renderLoading('Could not open your study data: ' + (e.message || e) + ' Reload to try again.');
    return;
  }
  if (linkCode()) { CHALLENGE.open(linkCode()); history.replaceState(null, '', '/#challenge'); }
  if (whoCode()) { history.replaceState(null, '', '/#people/' + whoCode()); }
  if (joinCode()) { CHAPTER.open(joinCode()); history.replaceState(null, '', '/#chapter'); }
  S.loaded = true; nameTheme(); applyRemote(early.splice(0));
  document.body.classList.add('in');
  for (const x of S.sessions.values()) if (!x.endedAt && x.queue) x.idx = resumeAt(x);
  const open = [...S.sessions.values()].filter(x => !x.endedAt && x.queue && x.queue.slice(x.idx).some(id => S.questions.has(id))).sort((a, b) => b.startedAt - a.startedAt)[0];
  if (open && !open.paused && !S.practice && (!isTest(open) || location.hash === '#practice')) S.practice = { session: open, revealed: false, picked: null, conf: null, t0: Date.now() };
  // Someone brand new is shown around first, once. An invite or a link to a page goes straight there.
  const tour = !sessions().length && !S.meta.settings.toured && ['', '#home', '#sample'].includes(location.hash) && localStorage.getItem('study-tour') !== 'off';
  const asked = guest && !sessions().length && localStorage.getItem('study-start') === '1'; // came by "Start the 20 Questions"
  if (!asked) localStorage.removeItem('study-start');
  if (!tour && asked) { await startTwenty(); if (S.practice) return; }
  else if (guest && !sessions().length && !tour && !S.meta.settings.toured) { await GUESTS.start(); if (S.practice) return; } // without a tour, a guest opens on a question
  if (location.hash === '#sample') history.replaceState(null, '', '#home');
  route();
  if (tour) beginTour(() => { if (asked) startTwenty(); else main.focus({ preventScroll: true }); });
  if (was) toast(was === 'moved' ? 'Your guest answers are in your account now.' : "Your guest answers weren't added, because this account already has its own.");
}

// Twenty ICDC questions. A bank that doesn't say which those are gives a mixed twenty.
async function startTwenty() {
  localStorage.removeItem('study-start');
  if (!questions().some(q => scorable(q) && examLevels(q).includes('ICDC'))) return GUESTS.start();
  startSession({ mode: 'mixed', exam: ['ICDC'], n: 20, label: '20 ICDC questions' });
}

// ---- Onboarding: who you are, then the site, then your first question ----
const tourOff = () => localStorage.getItem('study-tour') === 'off';
const keepSettings = fields => { Object.assign(S.meta.settings, fields); editMeta('settings', fields); };
// Name and event for everyone; a username only for an account, because the server keeps those unique.
function setupCard() {
  const set = S.meta.settings, guest = S.me.guest, opt = e => `<option ${e === set.event ? 'selected' : ''}>${esc(e)}</option>`;
  return {
    title: 'Welcome to GetGlass', text: guest ? 'First, who are you? Sign in later to pick a username.' : 'First, who are you? You can change these later.',
    html: `<label class="lbl">Your Name <input type="text" id="tname" maxlength="40" autocomplete="name" value="${esc(set.nick || '')}"></label>
      ${guest ? '' : '<label class="lbl">Username <input type="text" id="tuser" maxlength="21" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="3 to 20 letters, numbers, . or _"></label>'}
      <label class="lbl">DECA Event <select id="tevent"><option value="">Not Sure Yet</option>${EVENTS.map(([group, list]) => `<optgroup label="${group}">${list.map(opt).join('')}</optgroup>`).join('')}</select></label>`,
    async save(form) {
      const user = form.querySelector('#tuser')?.value.trim();
      if (user) try { await api('POST', '/me/username', { username: user }); } catch (e) { if (e.status) return e.message; }
      const nick = form.querySelector('#tname').value.replace(/\s+/g, ' ').trim(), event = form.querySelector('#tevent').value;
      keepSettings({ ...(nick && { nick }), ...(event && { event }) });
    },
  };
}
// The first run goes: who you are, a sample question on the practice screen, then the rest of the site.
// INTRO holds where someone is in that. A first run can't be left; a replay from Profile can.
let INTRO = null;
function beginTour(then, required = true) {
  INTRO = null;
  startTour({ stops: [], cards: [setupCard()], required, last: 'Next', onEnd: skipped => {
    if (skipped) return then();
    INTRO = { required, then, stage: 'sample', pick: null, out: [], tried: null, solved: false, shown: {} };
    location.hash = '#sample';
  } });
  // A username they already have shows up once the server answers.
  if (!S.me.guest) api('GET', '/me/username').then(r => { const el = $('#tuser'); if (el && !el.value) el.value = r.username; }).catch(() => {});
}
function endIntro() {
  const { then } = INTRO; INTRO = null;
  keepSettings({ toured: true });
  then();
}
// Shows one part of the walkthrough over the page just drawn, once.
function introTour(name, stops, last, after) {
  setTimeout(() => {
    const I = INTRO;
    if (!I || I.shown[name] || $('#tour')) return;
    I.shown[name] = true;
    startTour({ stops, required: I.required, menu: name === 'site', last, onEnd: skipped => skipped ? endIntro() : after?.() });
  }, 0);
}
const SAMPLE = ['Correct', 'Incorrect', 'Incorrect', 'Incorrect'];
// Looks and works like a practice question, but is made up: nothing is saved or scored.
function viewSample() {
  const I = INTRO;
  if (!I) { history.replaceState(null, '', '#home'); return route(); }
  document.body.classList.add('studying');
  const choice = (text, i) => {
    const k = 'ABCD'[i], kind = I.solved ? (i ? 'rest' : 'right') : k === I.tried ? 'wrong' : k === I.pick ? 'picked' : '', off = !I.solved && I.out.includes(k);
    const label = I.solved && !i ? 'Correct' : kind === 'wrong' ? 'Your answer' : '';
    return `<div class="opt1"><button class="choice ${kind}${off ? ' off' : ''}" data-k="${k}" ${I.solved ? 'disabled' : ''} aria-pressed="${k === I.pick}">${letter(i)}<span>${text}${label ? `<small>${label}</small>` : ''}</span>${kind === 'right' ? ICON.check : kind === 'wrong' ? ICON.cross : ''}</button>${I.solved ? '' : outBtn({ key: k, text }, off)}</div>`;
  };
  main.innerHTML = `
  <section class="study sampleq ${S.hideNums ? 'shut' : ''}">
    ${numsPanel(`<li class="${I.solved ? 'g ' : ''}c"><button aria-current="true" aria-label="Question 1" title="The question you are on">1</button></li>`, 'Questions in this set', '')}
    <div class="q ${I.solved ? 'done' : ''}">
      <div class="qhead"><button id="quit">Exit</button>${countBtn('Question 1 of 1')}<span class="qacts">${REPORT_BTN}<button class="flag" id="flag">${ICON.flag}Flag</button></span></div>
      <div class="line" role="img" aria-label="Sample question"><i class="${I.solved ? 'g' : 'c'}"></i></div>
      <p class="mix"><span>Sample question</span></p>
      <h1 class="stem" tabindex="-1">Sample Question 1 (Selling): which choice is marked correct?</h1>
      <div class="choices">${SAMPLE.map(choice).join('')}</div>
      ${I.solved ? `
      <div class="why" id="why" tabindex="-1"><p><b>Why it's right:</b> it is the choice marked correct. Real questions explain themselves here.</p></div>
      <div class="act"><button class="btn primary" id="next">Next</button></div>` : `
      <p role="alert">${I.tried ? 'Not that one. Try again.' : ''}</p>
      <div class="act how"><p id="howsure"><span>How sure are you?</span></p><div class="sure3" role="group" aria-labelledby="howsure">${['Guess', 'Unsure', 'Sure'].map(l => `<button class="btn" data-sure="${l.toLowerCase()}">${l}</button>`).join('')}</div></div>`}
    </div>
  </section>`;
  const redraw = focus => { viewSample(); if (focus) $(focus)?.focus({ preventScroll: true }); };
  document.querySelectorAll('.choice').forEach(b => b.onclick = () => { I.pick = b.dataset.k; I.tried = null; I.out = I.out.filter(k => k !== I.pick); redraw(`.choice[data-k="${I.pick}"]`); });
  document.querySelectorAll('[data-out]').forEach(b => b.onclick = () => { const k = b.dataset.out; I.out = I.out.includes(k) ? I.out.filter(x => x !== k) : [...I.out, k]; if (I.pick === k) I.pick = null; redraw(`[data-out="${k}"]`); });
  document.querySelectorAll('[data-sure]').forEach(b => b.onclick = () => {
    if (!I.pick) return toast('Pick a choice first.');
    if (I.pick === 'A') I.solved = true; else { I.tried = I.pick; I.pick = null; }
    redraw(I.solved ? '#next' : null);
  });
  for (const id of ['quit', 'flag', 'report']) { const b = $('#' + id); if (b) b.onclick = () => toast('This works on real questions. Answer the sample first.'); }
  bindNums();
  if (I.solved) { $('#next').onclick = () => { I.stage = 'site'; location.hash = '#home'; }; introTour('answer', ANSWER_STOPS, 'Got It'); }
  else introTour('question', QUESTION_STOPS, 'Got It');
}

// Changes made on another device while this page is open.
const early = []; // arrived while the page was still opening
function applyRemote(list) {
  if (!S.loaded) { early.push(...list); return; }
  let moved = false; // the set on this page went on somewhere else
  for (const [coll, id, value] of list) {
    const base = included[coll]?.get(id);
    const doc = value ?? (base ? structuredClone(base) : null);
    if (doc && coll === 'questions') {
      if (removedQuestion(doc)) { S.store.del(coll, id).catch(e => showStatus('error', e.message)); continue; }
      fromLibrary(doc);
    }
    if (coll === 'meta') { if (doc) S.meta[id] = id === 'glasses' ? joinGlasses(S.meta[id], doc) : { ...S.meta[id], ...doc }; else if (/^(test|rps?)_/.test(id)) delete S.meta[id]; continue; }
    const map = S[coll]; if (!map || doc && (coll === 'sessions' && !soundSession(doc) || coll === 'questions' && !keepQuestion(doc) || coll === 'sources' && RETIRED.has(id))) continue;
    const P = S.practice, cur = coll === 'sessions' && map.get(id);
    if (cur && cur.marks && doc?.marks) { // one test on two devices
      const m = mergeTests(cur, doc), idx = cur.idx, was = cur.endedAt; Object.assign(cur, m.doc);
      if (regrade(cur, questions()) || m.news) saveSession(cur);
      if (P?.session === cur) {
        if (!cur.endedAt) cur.idx = idx; else if (!was) P.showSummary = true;
        if (location.hash === '#practice' && (!P.check || P.showSummary)) route();
      }
      continue;
    }
    if (coll === 'sessions' && doc && P && P.session.id === id) {
      if (P.showSummary) { P.session = doc; map.set(id, doc); continue; }
      const mine = new Set(P.session.items.map(i => i.qid + ' ' + i.at));
      if (!doc.endedAt && (doc.items || []).every(i => mine.has(i.qid + ' ' + i.at))) continue;
      if (!doc.endedAt) doc.idx = resumeAt(doc);
      const open = S.questions.get(P.session.queue[P.look ?? P.session.idx]); if (open && location.hash === '#practice') keepNote(open);
      S.practice = doc.endedAt || doc.idx >= doc.queue.length ? null : { session: doc, revealed: false, picked: null, conf: null, t0: Date.now() };
      moved = true;
    }
    if (doc && coll === 'questions' && map.has(id)) { become(map.get(id), doc); continue; }
    if (doc && coll === 'questions') applyTopicHints([doc], TOPICS);
    if (doc) map.set(id, doc);
    else map.delete(id);
  }
  // Redraw only pages where nobody is typing or halfway through a question.
  if (['', '#home', '#progress'].includes(location.hash) || moved && location.hash === '#practice' && !S.mixing) route();
  else if (location.hash === '#questions' && list.some(([coll]) => coll === 'questions') && !editing() && !main.contains(document.activeElement?.closest('input,select,textarea'))) { const y = scrollY; rerate(); viewBank(); scrollTo(0, y); }
}

async function signOut() {
  const button = $('#signout');
  button.disabled = true;
  let failed = true;
  try {
    const save = async () => {
      await sessionChain;
      if (await S.store.waiting()) return S.store.settle();
      return false;
    };
    failed = await Promise.race([save(), new Promise(resolve => setTimeout(resolve, 2500, true))]);
  } catch { /* unable to confirm save */ }
  button.disabled = false;
  if (failed && !confirmInline(button, 'Some answers are unsaved. Click again to clear this device and lose them')) return;
  await forgetHere(true);
}
async function forgetHere(logout = false) {
  if (leaving) return;
  if (!S.me.guest && S.me.session !== currentSession()) return leaveAccount();
  leaving = true;
  S.store?.close();
  document.body.replaceChildren();
  if (S.me.guest) setGuest(false);
  if (logout) lockDevice(S.me.session);
  else clearDevice();
  if (S.me.guest || S.me.remember) localStorage.setItem('study-cleanup', S.me.email);
  if (logout && !await finishLogout()) {
    if (S.me.remember) {
      try { await forgetDevice(S.me.email); localStorage.removeItem('study-cleanup'); }
      catch { /* retry cleanup before the next login */ }
    }
    return lockedPage();
  }
  if (S.me.guest || S.me.remember) return clearCopy(S.me.email);
  location.hash = '';
  location.reload();
}

async function clearCopy(email) {
  document.body.replaceChildren();
  try {
    await forgetDevice(email);
    localStorage.removeItem('study-cleanup');
    location.hash = '';
    location.reload();
  } catch (e) {
    const message = document.createElement('p'), retry = document.createElement('button');
    message.textContent = 'Saved work may still be on this device. ' + e.message;
    retry.textContent = 'Try Clearing Again';
    retry.onclick = () => clearCopy(email);
    document.body.append(message, retry);
  }
}
// True once a whole copy of the site is on this device.
const offlineReady = async () => { try { return !!(await navigator.serviceWorker.getRegistration())?.active && (await caches.keys()).some(k => k.startsWith('site-')); } catch (e) { return false; } };
function renderLoading(msg) { main.innerHTML = `<section class="band"><p class="muted" role="status">${esc(msg)}</p><div class="skel" aria-hidden="true"><i></i><i></i><i></i></div></section>`; }

// Changes some fields of a question and saves only those, so an edit made in another tab or on another device stays.
function editQ(q, change) {
  const fields = { ...change, updatedAt: Date.now() };
  for (const [k, v] of Object.entries(fields)) if (v === undefined) delete q[k]; else q[k] = v;
  return S.store.patch('questions', q.id, fields, included.questions.get(q.id)).then(doc => {
    if (doc) become(q, fromLibrary(doc));
    return !!doc;
  }).catch(e => { toast('Not saved: ' + (e.message || e.code), true); return false; });
}
// The open page holds on to its question, so new contents go into the same object.
function become(q, doc) { applyTopicHints([doc], TOPICS); for (const k of Object.keys(q)) if (!(k in doc)) delete q[k]; Object.assign(q, doc); }
let sessionChain = Promise.resolve();
const saveSession = s => { s.updatedAt = Date.now(); cheerSoon(); const copy = JSON.parse(JSON.stringify(s)); sessionChain = sessionChain.then(() => S.store.put('sessions', copy)).catch(e => toast('Progress not saved: ' + (e.message || e.code), true)); return sessionChain; };
const saveMeta = m => S.store.put('meta', m).catch(e => toast('Not saved: ' + (e.message || e.code), true));

// Saves only some fields of a meta item, so another tab or device can change the others at the same time.
const editMeta = (id, fields) => S.store.patch('meta', id, fields).then(doc => doc || S.store.put('meta', { ...S.meta[id], id })).catch(e => toast('Not saved: ' + (e.message || e.code), true));

// Says so the moment an achievement is earned, wherever that happens.
let cheering = 0;
const cheerSoon = () => { clearTimeout(cheering); cheering = setTimeout(cheer, 300); };
function cheer() {
  if (!S.loaded || leaving) return;
  const had = S.meta.settings.earned || {}, got = award(awardStats().stats, had);
  const fresh = [...TIERED, ...ONCE, ...SECRET].filter(([id]) => got[id] && (!had[id] || got[id].tier > had[id].tier));
  if (!fresh.length) return;
  S.meta.settings.earned = got; editMeta('settings', { earned: got });
  unlocked(fresh, got);
}
// One card for whatever was just earned: its badge, name and what it took. Several at once share it.
function unlocked(fresh, got) {
  const [id, name, glyph, light, dark, ...rest] = fresh[0], tier = got[id].tier, many = fresh.length > 1;
  const what = tier ? `${rest[1][tier - 1]}${rest[2].startsWith('%') ? '' : ' '}${rest[2]}` : rest[0];
  const frame = tier || (SECRET.some(x => x[0] === id) ? 'secret' : 'once'), title = tier ? `${name} ${'I'.repeat(tier)}` : name;
  const box = $('#unlock');
  box.innerHTML = `${badge(glyph, light, dark, frame)}<div><small>${many ? `${fresh.length} achievements unlocked` : 'Achievement unlocked'}</small><b>${title}</b><span>${many ? 'See them all on your profile.' : what}</span></div>`;
  box.classList.add('show');
  clearTimeout(unlocked.t); unlocked.t = setTimeout(() => box.classList.remove('show'), 5000);
}

function toast(msg, bad) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.className = 'toast', bad ? 6000 : 2800);
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
const ROUTES = { sample: viewSample, speed: () => SPEED.view(), readiness: () => READY.view(), home: viewToday, daily: () => DAILY.view(), history: () => HISTORY.view(), pairs: () => PAIRS_PAGE.view(), people: () => SOCIAL.view(), reports: () => SOCIAL.reports(), plan: () => PLANNER.view(), practice: viewPractice, 'mock-tests': () => TESTS.view(), questions: viewBank, progress: viewProgress, mistakes: () => MISTAKES.view(), topics: () => TOPIC_MAP.view(), flashcards: () => SKILLS.view(), roleplay: () => ROLEPLAY.view(), chapter: () => CHAPTER.view(), tutoring: viewTutoring, cards: () => CARDS.view(), challenge: () => CHALLENGE.view(), profile: viewData, members: () => S.me.admin ? viewPeople(toast) : viewToday() };
// Names the pages had before. Old bookmarks and shared links still open the right one.
const RENAMED = { today: 'home', test: 'mock-tests', skills: 'flashcards', bank: 'questions', who: 'people', data: 'profile' };
function route() {
  if (!S.loaded || leaving) return;
  applyLook(S.meta.settings);
  let name = (location.hash || '#home').slice(1);
  const [head, ...rest] = name.split('/');
  if (RENAMED[head]) { name = [RENAMED[head], ...rest].join('/'); history.replaceState(null, '', '#' + name); }
  if (name.startsWith('people/')) { SOCIAL.open(name.slice(7)); name = 'people'; } else if (name === 'people') SOCIAL.open('');
  if (name !== 'home') BOARD.stop();
  if (S.me.guest && name === 'signin') return location.reload(); // signing in starts from a fresh page
  const fn = S.me.guest && NEEDS_ACCOUNT.includes(name) ? GUESTS.wall : ROUTES[name] || viewToday;
  const tab = { reports: 'profile', pairs: 'flashcards', members: 'profile', tutoring: 'profile', topics: 'questions', cards: 'flashcards', challenge: 'mock-tests', speed: 'home', readiness: 'progress' }[name] || (ROUTES[name] ? name : 'home');
  document.querySelectorAll('#sections a, #gear').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === '#' + tab ? 'page' : 'false'));
  placeInShell(name, tab);
  document.body.classList.remove('studying');
  const P = name === 'practice' && S.practice;
  setGoal(S.meta.settings); rerate();
  cheer(); // before the page draws, so opening Profile doesn't record one silently
  // During a first run every page leads back to where they are in it. Signing in is always open.
  if (INTRO?.required && name !== 'signin' && name !== (INTRO.stage === 'site' ? 'home' : 'sample')) { history.replaceState(null, '', INTRO.stage === 'site' ? '#home' : '#sample'); return route(); }
  if (INTRO && !INTRO.required && name !== 'sample' && INTRO.stage === 'sample') INTRO = null;
  fn(); CHAPTER.send();
  if (INTRO?.stage === 'site' && name === 'home') introTour('site', HOME_STOPS, 'Done', endIntro);
  main.focus({ preventScroll: true });
}
// The phone bar names the section, and pages inside a section say where they sit.
const CRUMBS = { speed: ['home', 'Home', 'Speed Round'], readiness: ['progress', 'Progress', 'Ready for ICDC?'], sample: ['practice', 'Practice', 'Sample Question'], reports: ['profile', 'Profile', 'Reports'], daily: ['home', 'Home', 'Daily Question'], pairs: ['flashcards', 'Flashcards', 'Confusing Pairs'], cards: ['flashcards', 'Flashcards', 'Key Terms'], challenge: ['mock-tests', 'Mock Tests', 'Challenge a friend'], topics: ['questions', 'Questions', 'Topic Map'], members: ['profile', 'Profile', 'Members'], tutoring: ['profile', 'Profile', 'Tutoring'] };
function placeInShell(name, tab) {
  $('#where').textContent = tab === 'profile' ? 'Profile' : $(`#sections a[href="#${tab}"]`)?.textContent.trim() || 'GetGlass';
  const c = CRUMBS[name], el = $('#crumbs');
  el.hidden = !c; el.innerHTML = c ? `<a href="#${c[0]}">${c[1]}</a><span aria-hidden="true">/</span><span aria-current="page">${c[2]}</span>` : '';
}
// The phone's drawer of sections. While it's open the page behind is out of reach, and closing it puts focus back.
function drawer(open) {
  if (open === document.body.classList.contains('nav-open')) return;
  document.body.classList.toggle('nav-open', open);
  $('#menu').setAttribute('aria-expanded', open); $('#menu').setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  $('.col').inert = open;
  if (open) ($('#sections a[aria-current=page]') || $('#sections a')).focus(); else $('#menu').focus({ preventScroll: true });
}
$('#menu').onclick = () => drawer(!document.body.classList.contains('nav-open'));
$('.scrim').onclick = () => drawer(false);
$('#sections').addEventListener('click', e => { if (e.target.closest('a')) drawer(false); });
addEventListener('keydown', e => {
  if (!document.body.classList.contains('nav-open')) return;
  if (e.key === 'Escape') { e.preventDefault(); return drawer(false); }
  e.stopImmediatePropagation(); // study hotkeys stay off behind the drawer
  if (e.key !== 'Tab') return;
  const all = [$('#menu'), ...[...document.querySelectorAll('#sections a')].filter(a => a.offsetParent)], i = all.indexOf(document.activeElement);
  e.preventDefault(); all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
}, true);
matchMedia('(min-width: 700px)').addEventListener('change', () => drawer(false));
addEventListener('popstate', () => drawer(false));
// Works out today, saves finished days, and says when one is done.
function note() {
  const p = progress(questions(), sessions(), S.meta.plan, S.meta.glasses, Date.now(), RATINGS), was = S.meta.glasses, doc = toSave(was, p);
  if (doc) { const t = localISO(); S.meta.glasses = doc; saveMeta(doc); if (doc.log[t]?.done && !was?.log?.[t]?.done) toast("That's today done."); burst(); }
  return { p };
}
addEventListener('hashchange', () => { S.mixing = false; window.scrollTo(0, 0); if (location.hash !== '#plan') PLANNER.discard(); route(); if (!matchMedia('(prefers-reduced-motion:reduce)').matches) main.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' }); });

const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
// The plan sets each day's goal. A streak only asks that you show up: ten answers, or a finished plan day. A day off asks nothing.
const ANY_DAY = 10;
const goalFor = p => d => p.log[d]?.done ? 1 : p.days[d]?.off ? 0 : Math.min(ANY_DAY, p.days[d]?.goal || ANY_DAY);
const metGoal = p => (d, n) => !!p.log[d]?.done || n >= (p.days[d]?.goal || ANY_DAY);
// What Home counts: the questions the plan asks for, or all of them without a plan.
function planStats(p) {
  const on = p.choice || p.coming, h = homeStats(on ? planned(scored(), S.meta.plan, RATINGS) : scored(), sessions());
  if (!on) return h;
  const want = Math.ceil(h.total * TARGETS[on.target]);
  return { ...h, total: want, learned: Math.min(h.learned, want), projected: h.projected === null ? null : Math.min(h.projected, want) };
}
const questions = () => [...S.questions.values()];
const sessions = () => [...S.sessions.values()];
// Scores leave out answers Claude wasn't sure of, and with the choice on Progress everything without an official key.
const officialOnly = () => !!S.meta.settings.official;
const scored = () => questions().filter(q => countsIn(q, officialOnly()));
const counts = id => { const q = S.questions.get(id); return !q || countsIn(q, officialOnly()); };
const leftOut = n => officialOnly() ? `${many(n, 'question')} without an official key ${n === 1 ? "isn't" : "aren't"} counted.` : `${many(n, 'question')} ${n === 1 ? "isn't" : "aren't"} counted, because the unofficial answer is uncertain.`;
// Said before answering, so a miss against an answer that isn't DECA's own is no surprise.
const keyNote = q => q.answerStatus === 'claude' ? `<p class="nokey"><span class="pill warn">${q.answerYours ? 'Unofficial answer, picked by you' : q.answerUnsure ? "Unofficial answer, uncertain: doesn't count" : 'Unofficial answer'}</span></p>` : '';
const level = () => S.meta.settings.level || 'Association';

function bankCounts() {
  const qs = questions();
  const sc = qs.filter(scorable);
  return {
    unique: qs.length, scorable: sc.length,
    appearances: qs.reduce((s, q) => s + (q.occurrences || []).length, 0),
    families: new Set(qs.map(q => q.familyId)).size,
    missing: qs.filter(q => q.answerStatus === 'missing').length,
    conflict: qs.filter(q => q.answerStatus === 'conflict').length,
    review: qs.filter(q => q.issues && q.issues.length).length,
    unclassified: sc.filter(q => !q.ia).length,
  };
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------
// The glass that fills as questions are learned is the page's icon. Under it: today, the numbers, one button, then the graphs.
function viewToday() {
  const c = bankCounts();
  if (!c.scorable) {
    main.innerHTML = `<section class="band today"><div class="wrap dash"><div class="now">${glass(0)}
      <h1>Try a Practice Set</h1>
      <p class="lead">Connect to the internet to load the full question bank.</p>
      <button class="btn primary" id="trysample">Try 20 Sample Questions</button></div></div></section>`;
    if ($('#trysample')) $('#trysample').onclick = () => trySamples(20);
    return;
  }
  const { p } = note(), h = planStats(p), t = p.today, days = COMPETITION.noDate ? h.daysLeft = 0 : h.daysLeft, share = h.total ? h.learned / h.total : 0;
  // A set from today carries on with the main button. Older ones wait in a row, so they can't hold up today.
  const sets = waitingSets(), set = sets.find(s => localISO(new Date(lastAt(s))) === localISO()) || null;
  const flagged = questions().filter(q => q.flagged && scorable(q)).length;
  const exam = recommend(iaStats(scored(), sessions(), level())).ranked.sort((a, b) => b.items - a.items).slice(0, 5);
  const until = COMPETITION.noDate ? '<a href="#plan">Add your date</a>' : days > 0 ? `in ${many(days, 'day')}` : days === 0 ? 'starts today' : 'is over';

  const pick = !p.choice && !p.coming && days > 0 && !set;
  let title, line = '', go = 'Practice', bar = null;
  const daily = t?.goal || ANY_DAY, run = streak(sessions(), goalFor(p), new Date());
  const level1 = share;
  if (pick) title = 'Pick Your Plan';
  else if (p.coming && days > 0) { title = `Starts ${PLANNER.dayName(p.coming.day)}`; line = p.coming.goal ? `${p.coming.goal} questions that day` : ''; go = 'Practice Anyway'; }
  else if (!p.choice || days <= 0) title = 'Practice';
  else if (t.off) { title = 'Day Off'; line = t.done ? `${t.done} done anyway` : ''; go = 'Practice Anyway'; }
  else if (!t.goal) { title = 'All Caught Up'; line = 'Nothing is due today'; go = 'Practice Anyway'; }
  else {
    title = `Today: ${Math.min(t.done, t.goal)} of ${t.goal}`; bar = Math.min(1, t.done / t.goal);
    line = t.left ? [t.reviewLeft && many(t.reviewLeft, 'review'), t.freshLeft && `${t.freshLeft} new`].filter(Boolean).join(' and ') + ' to go' : 'Done for today';
    go = !t.left ? 'Do a Few More' : t.done ? 'Keep Going' : 'Start Today';
  }
  if (set) { go = 'Resume'; line = `You're on question ${set.idx + 1}${set.endless ? '' : ` of ${set.queue.length}`}`; }

  // The last week before the exam: one short set a day on the weakest topics, the same ones the graph below shows.
  const weak = days > 0 && days <= WARM.days ? h.topics.slice(0, WARM.topics).map(t => t.ia) : [];
  const warm = weak.length && !sessions().some(s => s.label === WARMUP && s.items?.length && localISO(new Date(lastAt(s))) === localISO()) ? warmup(questions(), sessions(), weak) : [];
  const row = (attrs, what, more) => `<li><button ${attrs}><b>${what}</b><span>${more}</span></button></li>`;
  const list = [
    warm.length && row('id="warm"', 'Warm-Up', `${warm.length} on ${weak.length > 1 ? 'weak topics' : esc(weak[0])}`),
    set && row('id="stop"', 'End This Set', 'See your results'),
    ...sets.filter(s => s !== set).slice(0, 2).map(s => row(`data-resume="${esc(s.id)}"`, 'Unfinished Set', answered(s))),
    ...TESTS.waiting().slice(0, 2).map(s => row(`data-resume="${esc(s.id)}"`, 'Unfinished Test', `${Object.values(s.marks).filter(m => m.choice).length} of ${s.queue.length} answered`)),
    flagged && row(`data-start="flagged" data-n="${Math.min(50, flagged)}"`, 'Flagged Questions', `${flagged} saved`),
    PLANNER.firstDay(p) && !t.done && row('id="later"', 'Start Tomorrow Instead', ''),
  ].filter(Boolean).join('');
  const setup = !S.meta.settings.setup && !sessions().some(s => s.items?.length);
  const facts = `<dl class="props">
        <div><dt>${ICON.day}${COMPETITION.level}</dt><dd>${until} <a class="quiet" href="#plan">Change Level</a></dd></div>
        <div><dt>${ICON.cup}Progress</dt><dd class="fill">${h.learned.toLocaleString()} of ${h.total.toLocaleString()} learned</dd></div>
        ${bar === null ? `<div><dt>${ICON.today}Today</dt><dd>${run.today} answered</dd></div>` : ''}
        ${run.days ? `<div><dt>${ICON.today}Streak</dt><dd class="with">${flame(run.days)}${many(run.days, 'day')}</dd></div>` : ''}
        ${bar === null ? '' : `<div><dt>${ICON.today}Today</dt><dd class="with"><span class="goal" role="progressbar" aria-label="Today" aria-valuemin="0" aria-valuemax="${t.goal}" aria-valuenow="${Math.min(t.done, t.goal)}"><i style="width:${bar * 100}%"></i></span>${Math.round(bar * 100)}%</dd></div>`}
      </dl>`;
  const today = `<div class="now"><h1>${title}</h1>${facts}
      ${pick ? `<p class="skip"><button class="btn primary" id="go">Just Practice</button></p><p class="sub">Or make a plan: how much do you want to cover before ${COMPETITION.level}? You can change it any time.</p><div class="opts">${PLANNER.options(p, ALL_DAYS)}</div>`
        : `<div class="step1"><button class="btn primary" id="go">${go}</button>${line ? `<span>${line}</span>` : ''}</div>${PLANNER.missedLine(p)}`}</div>`;
  const big = (title, figure, note) => `<h2>${title}</h2><p><b class="big">${figure}</b></p><p class="muted small">${note}</p>`;
  const parts = {
    ...(setup && { setup: setupHTML() }),
    today,
    glass: glass(level1),
    sets: !pick && list ? `<h2>Pick Up Where You Left Off</h2><ul class="list">${list}</ul>` : '',
    ...homeCards(),
    streak: streaks(run.days, t, run.freezes),
    countdown: COMPETITION.noDate || days <= 0 ? '' : big('Countdown', many(days, 'day'), `until ${COMPETITION.level}`),
    ...graphs(h, exam),
  };
  main.innerHTML = `<section class="band today"><div class="wrap dash">${BOARD.html(parts)}</div></section>`;
  pour(level1); drawGraphs(h);
  BOARD.bind();
  bindCards();
  PLANNER.bindOptions(() => { route(); scrollTo(0, 0); });
  $('#go').onclick = () => { if (set) resumeSet(set.id); else startToday(); };
  document.querySelectorAll('[data-resume]').forEach(b => b.onclick = () => resumeSet(b.dataset.resume));
  if ($('#later')) $('#later').onclick = () => { PLANNER.startTomorrow(); route(); scrollTo(0, 0); };
  if ($('#warm')) $('#warm').onclick = () => startSession({ mode: 'mixed', n: warm.length, only: new Set(warm), label: WARMUP });
  const stop = $('#stop'); if (stop) stop.onclick = () => endSet(set.id);
  bindStart();
}
// Both streaks in one card: showing up to study, and the daily ICDC question, which counts on its own.
function streaks(days, t, freezes) {
  const held = freezes ? ` · ${many(freezes, 'freeze')}` : '';
  const log = S.meta.settings.daily, done = answeredToday(log);
  const row = (n, name, note) => `<div class="streakw f-${tier(n).key}">${flame(n, 'huge')}<p><b>${name}</b><small>${note}</small></p><b class="big" aria-label="${many(n, 'day')}">${n}</b></div>`;
  return `<h2 class="two">Streaks</h2>${row(days, 'Study', (t?.goal ? `${Math.min(t.done, t.goal)} of ${t.goal}` : many(days, 'day')) + held)}${row(dailyStreak(log), 'Daily ICDC', `<a href="#daily">${done ? 'Done. See it' : 'Answer today\'s'}</a>`)}`;
}
// The cards under today, in the order and choice made on the profile.
const weakTopics = () => iaStats(scored(), sessions(), level()).rows.filter(r => r.items && r.bankScorable).sort((a, b) => (a.firstN ? a.firstK / a.firstN : 1) - (b.firstN ? b.firstK / b.firstN : 1) || b.items - a.items).slice(0, 3).map(r => r.ia);
function homeCards() {
  const w = recap(sessions()), why = whyCounts(sessions()), p = predicted(iaStats(scored(), sessions(), level()).rows);
  return {
    quick: '<h2>Quick Study</h2><p class="row"><button class="btn small" id="drill">Drill My Weak Topics</button><button class="btn small" id="quick">I Have 5 Minutes</button><a class="btn small" href="#pairs">Confusing Pairs</a><a class="btn small" href="#speed">Speed Round</a><a class="btn small" href="#readiness">Ready for ICDC?</a></p>',
    week: w.now.n || w.before.n ? `<h2>This Week</h2><p>${many(w.now.n, 'answer')}${w.now.right === null ? '' : `, ${w.now.right}% right`}. <span class="muted">The week before: ${w.before.n}${w.before.right === null ? '' : `, ${w.before.right}% right`}.</span></p>${why.length ? `<p class="muted small">Why you miss: ${why.map(([k, n]) => `${WHY[k]} ${n}`).join(', ')}.</p>` : ''}` : '',
    score: p ? `<h2>Predicted Score</h2><p><b class="big">${p.score}</b> out of 100</p><p class="muted small">Likely ${p.low} to ${p.high}. An estimate, not an official score.</p>` : '<h2>Predicted Score</h2><p class="muted">Shows after 30 first tries.</p>',
  };
}
const setupHTML = () => `<h2>Set Up in Two Steps</h2><p class="muted">1. What you're getting ready for</p>${GOAL.pick()}
  <label class="lbl">2. Your Name <input type="text" id="sname" maxlength="40" autocomplete="name" value="${esc(S.meta.settings.nick || '')}"></label><p class="muted small">Your <a href="#plan">plan</a> sets how much to do each day.</p><p><button class="btn small primary" id="setupdone">Done</button></p>`;
function bindCards() {
  const keep = fields => { Object.assign(S.meta.settings, fields); editMeta('settings', fields); };
  GOAL.bind(() => route());
  if ($('#sname')) $('#sname').onchange = e => keep({ nick: e.target.value.replace(/\s+/g, ' ').trim() });
  if ($('#setupdone')) $('#setupdone').onclick = () => { keep({ setup: true }); route(); };
  if ($('#drill')) $('#drill').onclick = () => startSession({ mode: 'adaptive', n: 10, ia: weakTopics() });
  if ($('#quick')) $('#quick').onclick = () => startSession({ mode: 'adaptive', n: quickSize(sessions()) });
}
async function trySamples(n) {
  if ($('#trysample')) $('#trysample').disabled = true;
  const { OWN, SAMPLES, SAMPLE_NAME } = await import('./samples.js');
  const records = OWN.slice(0, SAMPLES).map((q, i) => ({ ...q, number: i + 1 }));
  const id = [...S.sources.values()].find(s => s.origin === 'demo' && s.name === SAMPLE_NAME)?.id || 'src_samples';
  const source = { id, name: SAMPLE_NAME, exam: SAMPLE_NAME, origin: 'demo' };
  const { changed } = mergeRecords(questions(), records, source);
  const items = [...changed.values()];
  await S.store.putTogether([['sources', source], ...items.map(q => ['questions', q])]);
  S.sources.set(id, source);
  for (const q of items) S.questions.set(q.id, q);
  startSession({ mode: 'mixed', n, label: SAMPLE_NAME });
}
const TODAY = "Today's plan", WARMUP = 'Warm-up';
// The next piece of today: its share of new ones and reviews, up to `set` at a time. With nothing left, a short smart pick.
function startToday() {
  const open = waitingSets().find(s => s.label === TODAY && localISO(new Date(lastAt(s))) === localISO()); if (open) return resumeSet(open.id);
  const t = progress(questions(), sessions(), S.meta.plan, S.meta.glasses, Date.now(), RATINGS).today, size = STUDY.plan.set;
  // A plan that leaves things out asks only from what it holds.
  const { exams, diff } = pickOf(S.meta.plan), only = exams.length || diff.all?.length ? new Set(planned(questions(), S.meta.plan, RATINGS).map(q => q.id)) : null;
  if (!t?.left) return startSession({ mode: 'adaptive', n: t ? 10 : size, only });
  const n = t.left <= size * 1.25 ? t.left : size;
  startSession({ mode: 'adaptive', n, fresh: Math.round(n * t.freshLeft / (t.freshLeft + t.reviewLeft)), label: TODAY, only });
}

// ---------------------------------------------------------------------------
// Side bar: light or dark in one tap, and a narrow version that is remembered on this device
// ---------------------------------------------------------------------------
const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
function setTheme(v) {
  if (v) { localStorage.setItem('study-theme', v); document.documentElement.dataset.theme = v; }
  else { localStorage.removeItem('study-theme'); delete document.documentElement.dataset.theme; }
  document.querySelectorAll('[data-theme-set]').forEach(x => x.setAttribute('aria-pressed', x.dataset.themeSet === v));
  nameTheme();
}
// The phone's status bar follows a light or dark choice made here, not only the device's own.
const bars = [...document.querySelectorAll('meta[name=theme-color]')], barWas = bars.map(m => m.content);
function nameTheme() { const pick = document.documentElement.dataset.theme; if (S.loaded) bars.forEach((m, i) => { m.content = pick ? barWas[pick === 'dark' ? 1 : 0] : barWas[i]; }); const b = $('#theme'), to = `Switch to ${isDark() ? 'light' : 'dark'} mode`; b.title = to; b.setAttribute('aria-label', to); b.classList.toggle('to-light', isDark()); }
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', nameTheme);
$('#theme').onclick = () => setTheme(isDark() ? 'light' : 'dark');
function setSlim(on) { document.body.classList.toggle('slim', on); const b = $('#slim'); b.title = on ? 'Expand sidebar' : 'Collapse sidebar'; b.setAttribute('aria-label', b.title); }
$('#slim').onclick = () => { const on = !document.body.classList.contains('slim'); setSlim(on); localStorage.setItem('study-slim', on ? '1' : ''); };
setSlim(localStorage.getItem('study-slim') === '1'); nameTheme();
document.querySelectorAll('#sections a').forEach(x => x.title = x.textContent.trim()); // the narrow bar shows only icons

function bindStart() {
  document.querySelectorAll('[data-start]').forEach(b => b.onclick = () => startSession({ mode: b.dataset.start, ia: b.dataset.ia || null, n: +b.dataset.n || 20 }));
}

// ---------------------------------------------------------------------------
// Practice
// ---------------------------------------------------------------------------
// n of 0 means no limit: questions arrive BATCH at a time until you end the set.
const BATCH = 20;
const pickMore = (mix, except, n) => pickQuestions(questions(), sessions(), { perDay: Math.max(STUDY.newPerDay, progress(questions(), sessions(), S.meta.plan, S.meta.glasses, Date.now(), RATINGS).today?.fresh || 0), ...mix, ratings: RATINGS, level: level(), except, n });
const mixOf = s => ({ mode: s.mode, ia: s.ia, diff: s.diff, exam: s.exam });
// Practice sets left halfway, newest first. They wait on Home and on the Practice page until resumed or ended.
const lastAt = s => s.items[s.items.length - 1]?.at || s.startedAt;
const waitingSets = () => sessions().filter(s => !s.marks && !s.endedAt && s.queue && s.items?.length && s.queue.slice(resumeAt(s)).some(id => S.questions.has(id))).sort((a, b) => lastAt(b) - lastAt(a));
const answered = s => `${s.items.filter(i => !i.retry).length}${s.endless ? '' : ` of ${new Set(s.queue).size}`} answered`;
const KEEP = 3; // older ones than this end by themselves, with their answers kept
// Takes a set off this device and the server, after any save of it that is still on its way.
function discard(s) { S.sessions.delete(s.id); sessionChain = sessionChain.then(() => S.store.del('sessions', s.id)).catch(e => toast('Not saved: ' + (e.message || e.code), true)); }
// Leaves whatever is open. A practice set with answers waits; one without is deleted. A test waits on the Test page.
function leaveSet() {
  const P = S.practice, s = P?.session; S.practice = null;
  if (!s || s.endedAt) return;
  if (isTest(s)) return void saveSession(s);
  const end = x => { x.endedAt = Date.now(); x.abandoned = true; delete x.paused; saveSession(x); };
  if (!s.items.length) return discard(s);
  if (resumeAt(s) >= s.queue.length) return end(s);
  s.paused = true; saveSession(s); waitingSets().slice(KEEP).forEach(end);
}
// Goes to a set or test that was left, or back to the open one.
function resumeSet(id) { if (S.practice?.session.id === id) location.hash = '#practice'; else TESTS.resume(id); }
function endSet(id) {
  if (S.practice?.session.id !== id) { leaveSet(); S.practice = { session: S.sessions.get(id) }; }
  if (location.hash !== '#practice') location.hash = '#practice';
  finish();
}
// Answers crossed out as ruled out. Kept on this device only, for the last few sets.
const outs = (() => { try { return JSON.parse(localStorage.getItem('study-out')) || {}; } catch (e) { return {}; } })();
const crossed = (s, id) => outs[s.id]?.[id] || [];
function cross(s, id, key, on) {
  const had = crossed(s, id); if (had.includes(key) === on) return;
  (outs[s.id] ||= {})[id] = on ? [...had, key] : had.filter(k => k !== key);
  for (const old of Object.keys(outs).slice(0, -5)) if (old !== s.id) delete outs[old];
  if (S.me?.remember || S.me?.guest) localStorage.setItem('study-out', JSON.stringify(outs));
}
const letter = i => `<b class="let">${String.fromCharCode(65 + i)}</b>`; // by place on the screen, not the saved key
const outBtn = (c, off) => `<button class="cross-out" data-out="${esc(c.key)}" aria-pressed="${off}" aria-label="${off ? 'Bring back' : 'Cross out'}: ${esc(c.text)}" title="${off ? 'Bring back' : 'Cross out'}">${ICON.out}</button>`;
function startSession({ mode, ia, diff, exam, n, only, label, fresh }) {
  const mix = { mode, ia, diff, exam }, qs = pickMore({ ...mix, only, fresh }, null, n || BATCH);
  if (!qs.length) { toast(mode === 'new' ? 'No unfamiliar questions left for that choice.' : mode === 'due' ? 'Nothing is due for review right now.' : 'No questions match that choice yet.', true); return; }
  leaveSet();
  const s = { id: 's_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...mix, ...(label && { label }), n, ...(!n && !only && { endless: true }), queue: qs.map(q => q.id), idx: 0, items: [], startedAt: Date.now(), endedAt: null };
  S.sessions.set(s.id, s);
  S.practice = { session: s, revealed: false, picked: null, conf: null, t0: Date.now() };
  S.mixing = false;
  saveSession(s);
  if (location.hash !== '#practice') location.hash = '#practice'; else { route(); scrollTo(0, 0); }
}
// Change what comes next in the open set. Everything answered so far stays, and so does the score.
function changeMix({ n, ...mix }) {
  const P = S.practice, s = P.session, done = s.queue.slice(0, resumeAt(s));
  const qs = pickMore(mix, done, n || BATCH);
  if (!qs.length) { toast('Nothing new matches that choice.', true); return; }
  delete s.label; delete s.endless;
  Object.assign(s, mix, { n, queue: [...done, ...qs.map(q => q.id)], idx: done.length }, !n && { endless: true });
  S.practice = { session: s, revealed: false, picked: null, conf: null, t0: Date.now() }; S.mixing = false;
  saveSession(s); viewPractice(); scrollTo(0, 0);
}
// With no limit, line up more as the last one is reached.
function topUp(s, spare = 0) { if (s.endless && s.idx + 1 + spare >= s.queue.length) s.queue.push(...pickMore(mixOf(s), s.queue, BATCH).map(q => q.id)); }
function skip() {
  const P = S.practice, s = P.session; if (P.revealed) return;
  topUp(s);
  if (s.idx + 1 >= s.queue.length) { toast('This is the last one in the set.'); return; }
  s.queue.push(...s.queue.splice(s.idx, 1));
  P.picked = null; P.t0 = Date.now();
  saveSession(s); viewPractice(); toStem();
}
// Takes the keyboard and screen readers to the question that just came up, instead of the top of the page.
function toStem() { document.querySelector('.stem, .check')?.focus({ preventScroll: true }); scrollTo(0, 0); }

function viewPractice() {
  const P = S.practice;
  if (!P || (P.session.endedAt && !P.showSummary)) return viewPracticeSetup();
  if (P.showSummary) return P.session.recipe ? TESTS.results(P.session) : viewSummary(P.session);
  if (isTest(P.session)) return TESTS.take();
  if (S.mixing) return viewPracticeSetup();
  const s = P.session, given = slots(s);
  // Looking back at an answered one (P.look). The open question waits, with anything picked on it.
  if (P.look != null && !(given[P.look] && S.questions.has(s.queue[P.look]))) P.look = null;
  const past = P.look != null ? given[P.look] : null, shown = !!past || P.revealed, picked = past ? past.choice : P.picked, on = past ? P.look : s.idx;
  const q = S.questions.get(s.queue[on]);
  if (!q) { s.idx++; if (s.idx >= s.queue.length) return finish(); return viewPractice(); }
  const famSeenBefore = annotateAttempts(allAttempts(sessions(), true), S.questions).some(a => a.familyId === q.familyId);
  document.body.classList.add('studying');
  const right = shown && picked === q.answer;
  const choice = (c, i) => {
    const kind = !shown ? (c.key === picked ? 'picked' : '') : c.key === q.answer ? 'right' : c.key === picked ? 'wrong' : 'rest';
    const icon = { right: ICON.check, wrong: ICON.cross }[kind] || '';
    const label = { right: q.answerStatus === 'claude' ? (q.answerYours ? 'Unofficial answer, picked by you' : 'Unofficial answer') : right ? 'Correct' : 'Correct answer', wrong: 'Your answer' }[kind];
    const off = !shown && crossed(s, q.id).includes(c.key);
    return `<div class="opt1"><button class="choice ${kind}${off ? ' off' : ''}" data-k="${esc(c.key)}" ${shown ? 'disabled' : ''} aria-pressed="${c.key === picked}">${letter(i)}<span>${esc(c.text)}${label ? `<small>${label}</small>` : ''}</span>${icon}</button>${shown ? '' : outBtn(c, off)}</div>`;
  };
  const dis = q.distractors || {};
  const yours = shown && !right && dis[picked];
  const others = shown ? q.choices.filter(c => c.key !== q.answer && c.key !== picked && dis[c.key]) : [];
  const occ = q.occurrences || [];
  const d = difficulty(q, RATINGS);
  const about = [q.ia || 'Topic not set', d ? `${DIFF[d]} (${ratedBy(q)})` : 'Difficulty not rated', famSeenBefore && !shown ? 'Seen before' : '', q.concept, provOf(q)[0], q.pi ? 'PI ' + q.pi + (q.piText ? ': ' + q.piText : '') : '', q.explanation ? EXPL_PROV[q.explanationProvenance] || 'Explanation source unknown' : '', occ.length > 1 ? `Appeared ${occ.length} times in your sources` : ''].filter(Boolean);
  const again = s.items.some(i => i.qid === q.id && i !== given[on]);
  // One thin line for the whole set: a piece per question, green or red once answered. An endless set shows the latest 20.
  const from = s.endless ? Math.max(0, s.idx - 19) : 0, line = (s.endless ? s.queue.slice(from, s.idx + 1) : s.queue).map((id, i) => {
    const d = given[from + i]?.correct; return `<i class="${d === true ? 'g' : d === false ? 'b' : from + i === s.idx ? 'c' : ''}"></i>`;
  }).join('');
  const got = given.filter(Boolean), good = got.filter(x => x.correct).length;
  const nums = (s.endless ? s.queue.slice(0, s.idx + 1) : s.queue).map((id, i) => {
    const g = given[i], open = i === s.idx, k = `${g ? g.correct ? 'g' : 'b' : ''} ${i === on ? 'c' : open ? 'o' : ''}`, say = `Question ${i + 1}${g ? g.correct ? ', right' : ', wrong' : ''}`;
    return `<li class="${k}">${g || open ? `<button data-look="${i}" ${i === on ? 'aria-current="true"' : ''} aria-label="${say}" title="${open ? 'The question you are on' : 'See this one again'}">${i + 1}</button>` : `<span>${i + 1}</span>`}</li>`;
  }).join('');
  const why = s.mode === 'adaptive' && !s.idx && !s.items.length && !shown && !listOf(s.ia).length ? pickReason(questions(), sessions(), s.queue, level(), LEVEL_NAME[level()] || level()) : '';
  const at = `Question ${on + 1}${s.endless ? '' : ` of ${s.queue.length}`}`;
  main.innerHTML = `
  <section class="study ${S.hideNums ? 'shut' : ''}">
    ${numsPanel(nums, 'Questions in this set', s.items.length ? '<button class="btn small" id="done">End Set</button>' : '')}
    <div class="q ${shown ? 'done' : ''}">
      <div class="qhead"><button id="quit">Exit</button>${countBtn(at)}${TESTS.clockHTML(s)}<span class="qacts">${REPORT_BTN}<button class="flag" id="flag" aria-pressed="${!!q.flagged}">${ICON.flag}${q.flagged ? 'Flagged' : 'Flag'}</button></span></div>
      <div class="line${s.queue.length > 40 && !s.endless ? ' many' : ''}" role="img" aria-label="${good} right and ${got.length - good} wrong so far">${line}</div>
      <p class="mix"><span>${past ? 'Looking back' : again ? 'You missed this one earlier' : esc(mixName(s))}</span>${s.recipe || past ? '' : '<button class="link" id="mix">Change</button>'}</p>
      ${why ? `<p class="muted small">${esc(why)}</p>` : ''}
      ${S.me.guest && !s.items.length ? '<p class="muted small">Your answers are saved only in this browser. Sign in later to keep them.</p>' : ''}
      ${shown ? '' : keyNote(q)}<h1 class="stem" tabindex="-1">${esc(q.stem)}</h1>
      <div class="choices">${shownChoices(q, s.id, showing(s.queue, on)).map(choice).join('')}</div>
      ${shown ? `
      <div class="why" id="why" tabindex="-1">
        ${q.answerStatus === 'claude' ? `<p class="note">This exam came without an answer key, so ${q.answerYours ? 'this is the answer you picked' : q.answerUnsure ? 'this answer is unofficial, and another choice may be right' : 'this answer is unofficial'}.${unsureKey(q) ? " It doesn't count in your scores." : ''}</p>` : ''}
        ${q.explanation ? `<p><b>${q.explanationProvenance === 'unofficial' ? 'Unofficial explanation:' : "Why it's right:"}</b> ${esc(q.explanation)}</p>` : '<p class="muted">No explanation for this one yet. Try writing your own in the note below.</p>'}
        ${yours ? `<p><b>Why Yours Is Wrong:</b> ${esc(yours)}</p>` : ''}
        ${past ? '' : nextReview(q)}
        ${past || right || S.me.guest ? '' : `<div class="chips" role="group" aria-label="Why did you miss it?">${Object.entries(WHY).map(([k, l]) => `<button type="button" class="chip" data-why="${k}" aria-pressed="${s.items[s.items.length - 1]?.why === k}">${l}</button>`).join('')}</div>`}
        ${others.length ? `<details class="more"><summary>Why the Other${others.length > 1 ? 's are' : ' is'} Wrong</summary><ul>${others.map(c => `<li><b>${esc(c.text)}:</b> ${esc(dis[c.key])}</li>`).join('')}</ul></details>` : ''}
        <details class="more" ${q.notes ? 'open' : ''}><summary>${q.notes ? 'Your note' : 'Add a note'}</summary><textarea id="note" rows="2" aria-label="Your note on this question" placeholder="In your own words: why is the answer right?">${esc(q.notes)}</textarea><p></p></details>
        <details class="more"><summary>About This Question</summary><p class="muted small">${about.map(esc).join('<br>')}</p></details>
      </div>
      <div class="act"><button class="btn primary" id="next">${past ? `Back to question ${s.idx + 1}` : s.idx + 1 < s.queue.length ? 'Next Question' : 'See Results'}</button></div>` : `
      <div class="act how"><p id="howsure"><span>How sure are you?</span>${s.endless || s.idx + 1 < s.queue.length ? '<button class="guess" id="skip" title="Come back to this one later">Skip</button>' : ''}</p><div class="sure3" role="group" aria-labelledby="howsure">${[['guess', 'Guess'], ['unsure', 'Unsure'], ['sure', 'Sure']].map(([v, l]) => `<button class="btn${picked && v === 'sure' ? ' primary' : ''}" data-sure="${v}" ${picked ? '' : 'disabled'}>${l}</button>`).join('')}</div></div>`}
    </div>
  </section>`;
  document.querySelectorAll('.choice').forEach(b => b.onclick = () => pick(b.dataset.k));
  document.querySelectorAll('[data-sure]').forEach(b => b.onclick = () => reveal(q, b.dataset.sure));
  const nx = $('#next'); if (nx) nx.onclick = () => past ? lookAt(s.idx) : advance(q);
  const lookAt = i => { keepNote(q); const now = Date.now(); if (P.look == null) P.left = now; else if (i === s.idx) P.t0 += now - P.left; P.look = i === s.idx ? null : i; S.showNums = false; viewPractice(); toStem(); };
  document.querySelectorAll('[data-look]').forEach(b => b.onclick = () => lookAt(+b.dataset.look));
  const sk = $('#skip'); if (sk) sk.onclick = skip;
  if ($('#mix')) $('#mix').onclick = () => { keepNote(q); S.mixing = true; viewPractice(); scrollTo(0, 0); };
  document.querySelectorAll('[data-out]').forEach(b => b.onclick = () => {
    const k = b.dataset.out, on = !crossed(s, q.id).includes(k);
    cross(s, q.id, k, on); if (on && P.picked === k) P.picked = null;
    viewPractice(); [...document.querySelectorAll('[data-out]')].find(x => x.dataset.out === k)?.focus({ preventScroll: true });
  });
  // Leaving keeps the set. Home and the Practice page have it, to resume or to end.
  $('#quit').onclick = () => { keepNote(q); if (P.revealed) s.idx = resumeAt(s); if (s.idx >= s.queue.length) return finish(); leaveSet(); location.hash = '#home'; };
  if ($('#done')) $('#done').onclick = () => { keepNote(q); S.showNums = false; finish(); scrollTo(0, 0); };
  bindNums();
  $('#flag').onclick = () => { keepNote(q); editQ(q, { flagged: !q.flagged }); viewPractice(); $('#flag').focus({ preventScroll: true }); };
  if ($('#report')) $('#report').onclick = () => openReport({ api, toast, qid: q.id, stem: q.stem });
  document.querySelectorAll('[data-why]').forEach(b => b.onclick = () => { keepNote(q); const item = s.items[s.items.length - 1]; item.why = b.dataset.why; saveSession(s); viewPractice(); $(`[data-why="${item.why}"]`).focus({ preventScroll: true }); });
}

// The numbered boxes, in both modes. Beside the question on wide screens, where Hide leaves a Show button in their
// place (and the choice is remembered); a sheet opened from "Question 3 of 20" on narrow ones.
const numsPanel = (items, label, more = '') => `<button class="show" id="show" aria-label="Show question numbers">${ICON.grid}Show</button>
    <aside class="nums ${S.showNums ? 'open' : ''}" id="nums" aria-label="${label}"><div class="hd">Questions<button class="link" id="hide">Hide</button></div><ol class="grid">${items}</ol>${more}</aside>`;
const countBtn = at => `<button class="count" id="count" aria-expanded="${!!S.showNums}" aria-controls="nums" title="All Questions">${at}${ICON.down}</button><span>${at}</span>`;
function bindNums() {
  const box = $('#nums'), here = box.querySelector('.c');
  const centre = () => { if (here && box.scrollHeight > box.clientHeight) box.scrollTop = here.offsetTop - box.clientHeight / 2; };
  const sheet = on => { S.showNums = on; box.classList.toggle('open', on); $('#count').setAttribute('aria-expanded', on); centre(); };
  const shut = on => { S.hideNums = on; localStorage.setItem('study-nums', on ? 'hidden' : ''); $('.study').classList.toggle('shut', on); $(on ? '#show' : '#hide').focus(); centre(); };
  $('#count').onclick = () => sheet(!S.showNums);
  $('#show').onclick = () => shut(false);
  $('#hide').onclick = () => { if (matchMedia('(max-width:999px)').matches) { sheet(false); $('#count').focus(); } else shut(true); };
  centre();
}

function pick(key) {
  const P = S.practice; if (P.revealed || P.look != null) return;
  if (isTest(P.session)) return TESTS.pick(key);
  cross(P.session, P.session.queue[P.session.idx], key, false);
  P.picked = key; viewPractice();
  document.querySelector('.choice.picked')?.focus({ preventScroll: true });
}
function keepNote(q) {
  const note = $('#note');
  if (note && note.value !== note.defaultValue) { note.defaultValue = note.value; return editQ(q, { notes: note.value }); } // only if typed in here: another tab may have saved one since
}

function nextReview(q) {
    const r = reviewPlan(questions(), sessions()).get(q.familyId); if (!r) return '';
  const s = S.practice.session, last = s.items[s.items.length - 1], soon = s.queue.indexOf(q.id, s.idx + 1) > 0;
  const d = daysBetween(localISO(), localISO(new Date(r.due))), when = d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`;
  const again = soon ? `It comes back later in this set, and again ${when}.` : `Next review: ${when}.`;
  return `<p class="muted small">${!last.correct && last.confidence === 'sure' ? `You were sure about this one, so it goes to the front of your reviews. ${again}` : again}${r.mastered ? ` Mastered: right on ${STUDY.masteredDays} different days.` : ''}</p>`;
}

function reveal(q, sure) {
  const P = S.practice, s = P.session; if (!P.picked || P.revealed) return;
  P.revealed = true; P.conf = sure;
  crossed(s, q.id).forEach(k => cross(s, q.id, k, false)); // a fresh start if it comes back
  const correct = P.picked === q.answer, now = Date.now();
  // Right after seeing the answer, a second try is practice only. Picked up on another day, it counts like any other.
  const retry = s.items.some(i => i.qid === q.id && localISO(new Date(i.at)) === localISO(new Date(now)));
  s.items.push({ qid: q.id, familyId: q.familyId, choice: P.picked, correct, confidence: P.conf, ms: now - P.t0, at: now, ...(retry && { retry }) });
  topUp(s, correct ? 0 : STUDY.retryAfter);
  if (!correct && !s.recipe) placeRetry(s); // a test keeps the questions it was made with
  saveSession(P.session);
  if (S.meta.settings.later) return advance(q);
  viewPractice();
  const why = $('#why'); why.focus({ preventScroll: true });
  // Bring the explanation up if it landed low on the screen or below it.
  const low = why.getBoundingClientRect().top - innerHeight * .55;
  if (low > 0) scrollBy({ top: low, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}
function advance(q) {
  const P = S.practice;
  keepNote(q);
  P.session.idx++;
  P.revealed = false; P.picked = null; P.conf = null; P.t0 = Date.now();
  if (P.session.idx >= P.session.queue.length) return finish();
  saveSession(P.session);
  viewPractice(); toStem();
}
function finish() {
  document.body.classList.remove('studying');
  const P = S.practice; P.session.endedAt = Date.now(); delete P.session.paused; P.showSummary = true;
  saveSession(P.session); viewPractice(); main.focus({ preventScroll: true });
}

addEventListener('keydown', e => {
  const tg = e.target && e.target.closest ? e.target : null;
  if (location.hash !== '#practice' || !S.practice || S.practice.showSummary || S.mixing || (tg && tg.closest('input,textarea,select'))) return;
  const P = S.practice;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const pressed = e.key.length === 1 ? e.key.toLowerCase() : e.key, action = keysOn() && Object.keys(keys()).find(a => keys()[a] === pressed);
  const at = ['a', 'b', 'c', 'd'].indexOf(action); // the place on the screen, whatever that choice's saved key is
  if (action === 'flag') $('#flag')?.click();
  else if ((action === 'guess' || action === 'unsure') && !P.revealed && P.picked) $(`[data-sure="${action}"]`)?.click();
  else if (action === 'skip') $('#skip')?.click();
  else if (at >= 0 && !P.revealed && P.look == null && !P.check) { const s = P.session, q = S.questions.get(s.queue[s.idx]), c = q && shownChoices(q, s.id, showing(s.queue, s.idx))[at]; if (c) pick(c.key); }
  else if (e.key === 'Enter' && !(tg && tg.closest('button:not(.choice.picked),a,summary'))) { const b = $('[data-sure="sure"]') || $('#next') || $('#hand'); if (b && !b.disabled) { e.preventDefault(); b.click(); } }
});

function viewSummary(s) {
  const sc = scoreSession(s, counts);
  const firsts = s.items.filter(i => !i.retry && counts(i.qid));
  const byIA = new Map();
  for (const it of firsts) { const q = S.questions.get(it.qid); const k = q?.ia || 'No topic'; const r = byIA.get(k) || [0, 0]; r[1]++; if (it.correct) r[0]++; byIA.set(k, r); }
  const guessed = firsts.filter(i => i.correct && i.confidence === 'guess').length, sureWrong = firsts.filter(i => !i.correct && i.confidence === 'sure').length;
  const early = s.queue.length > s.items.length && resumeAt(s) < s.queue.length;
  const seen = new Set(s.items.map(i => i.qid)), unanswered = new Set(s.queue.filter(id => !seen.has(id))).size;
  const later = new Map(s.items.filter(i => i.retry).map(i => [i.qid, i.correct])), fixed = [...later.values()].filter(Boolean).length;
  const times = s.items.map(i => i.ms).filter(Boolean).sort((a, b) => a - b), each = Math.round((times[times.length >> 1] || 0) / 1000);
  const again = !early && !s.label && poolFor(questions(), sessions(), { ...mixOf(s), ratings: RATINGS }).length;
  const missed = s.items.filter(i => !i.retry && !i.correct).map(i => S.questions.get(i.qid)).filter(Boolean);
  // The topic that cost the most in this set, worth ten more. One miss in a short set isn't a pattern.
  const weak = [...byIA].filter(([k, [c, n]]) => k !== 'No topic' && n - c > 1).sort((a, b) => (b[1][1] - b[1][0]) - (a[1][1] - a[1][0]) || a[1][0] / a[1][1] - b[1][0] / b[1][1])[0];
  const best = [...byIA].filter(([k, [c]]) => k !== 'No topic' && c).sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1])[0]?.[0] || '';
  const { p } = note(), t = p.today;
  const go = t?.left && !(early && unanswered), first = go ? '' : ' primary'; // with more to do today, that is the next step
  main.innerHTML = `
  <section class="band"><div class="wrap narrow">
    <h1>${sc.answered ? `${sc.correct} of ${sc.answered} right` : sc.out ? 'Set finished' : 'No answers recorded'}</h1>
    ${sc.out ? `<p class="muted">${leftOut(sc.out)}</p>` : ''}
    ${early && !s.endless && unanswered ? `<p class="muted">You ended early, so ${many(unanswered, 'question')} went unanswered.</p>` : ''}
    ${later.size ? `<p class="muted">${later.size} you missed came back later in the set, and you got ${later.size === 1 ? (fixed ? 'it right' : 'it wrong again') : fixed ? `${fixed} of them right` : 'none of them right yet'}. The score counts first tries.</p>` : ''}
    ${times.length > 4 && each > 1 ? `<p class="muted">You usually took about ${many(each, 'second')} a question.</p>` : ''}
    ${t?.goal ? `<p class="lead">${t.left ? `Today: ${t.done} of ${t.goal}` : `Today's ${t.goal} are done.`}</p>` : ''}
    <p class="row">${go ? '<button class="btn primary" id="nextset">Keep Going</button>' : ''}${missed.length ? `<button class="btn${first}" data-start="missed" data-n="20">Retry Missed Questions</button>` : ''}${early ? `<button class="btn${missed.length ? '' : first}" id="more">${go ? 'Reopen this set' : 'Keep Going'}</button>` : ''}${again ? `<button class="btn${missed.length ? '' : first}" id="again">Same Mix Again</button>` : ''}<button class="btn" id="new">New Mix</button><a class="btn ${missed.length || early || again || go ? '' : 'primary'}" href="#home" id="setdone">Done</a></p>
    ${sc.answered >= 5 ? '<p><button class="link" id="share">Share Score</button></p>' : ''}
    ${weak ? `<div class="panel focus"><h2>Work on This Next</h2><p><b>${esc(weak[0])}</b>: you missed ${weak[1][1] - weak[1][0]} of ${weak[1][1]}.</p><p><button class="btn" id="drillweak">Drill ${esc(weak[0])}</button></p></div>` : ''}
    ${answeredToday(S.meta.settings.daily) ? '' : '<p>Today\'s ICDC question is waiting. <a href="#daily" id="todaily">Answer it</a></p>'}
    ${guessed ? `<p class="muted">You guessed ${guessed} of the ones you got right, so ${guessed === 1 ? 'it comes' : 'they come'} back sooner.</p>` : ''}
    ${sureWrong ? `<p class="muted">You were sure about ${sureWrong} you missed. ${sureWrong === 1 ? 'It comes' : 'They come'} first in your next review.</p>` : ''}
    ${missed.length ? `<h2>What You Missed</h2><ul class="missed">${missed.map(q => `<li>${esc(q.stem)}<br><span class="muted small">Answer: ${esc((q.choices.find(c => c.key === q.answer) || {}).text)}${q.answerStatus === 'claude' ? ' (unofficial answer)' : ''}</span>${q.explanation ? `<details><summary>Why</summary><p>${esc(q.explanation)}</p></details>` : ''}</li>`).join('')}</ul>` : ''}
    ${byIA.size > 1 ? `<h2>By Topic</h2><div class="bars">${[...byIA].map(([k, [c, n]]) => `<div class="brow"><span>${esc(k)}</span><span class="track"><i style="width:${c / n * 100}%"></i></span><b>${c}/${n}</b></div>`).join('')}</div>` : ''}
    ${S.me.guest ? GUESTS.keep() : ''}
  </div></section>`;
  if (go) $('#nextset').onclick = startToday;
  $('#setdone').onclick = () => { S.practice = null; };
  if ($('#drillweak')) $('#drillweak').onclick = () => startSession({ mode: 'adaptive', n: 10, ia: [weak[0]] });
  if ($('#share')) $('#share').onclick = () => shareScore({ right: sc.correct, of: sc.answered, name: s.label || 'Practice Set', best, site: location.host }, toast);
  if ($('#todaily')) $('#todaily').onclick = () => { S.practice = null; };
  $('#new').onclick = () => { viewPracticeSetup(); scrollTo(0, 0); };
  if (again) $('#again').onclick = () => startSession({ ...mixOf(s), n: s.endless ? 0 : s.n });
  // Ended by accident, or have more time after all: pick the same set back up.
  if (early) $('#more').onclick = () => { s.endedAt = null; delete s.abandoned; s.idx = resumeAt(s); saveSession(s); S.practice = { session: s, revealed: false, picked: null, conf: null, t0: Date.now() }; viewPractice(); scrollTo(0, 0); };
  bindStart();
}

// On the results page the address is already #practice, so tapping the tab wouldn't open anything by itself.
$('nav a[href="#practice"]').onclick = () => { if (location.hash === '#practice' && S.practice?.showSummary) { S.practice = null; viewPracticeSetup(); scrollTo(0, 0); } };
// The Practice page: tap what the questions should come from, and they arrive shuffled, one at a time.
// Nothing has to be chosen. Opened from inside a set, it changes what comes next there.
const MOST = 500; // typed set lengths stop here; no limit goes on past it
// Random used to be what the page started on, so a Random remembered from then (no v) was not a choice: Smart pick takes over.
function lastMix() { try { const m = JSON.parse(localStorage.getItem('study-set')) || {}; return m.v || m.mode !== 'mixed' ? m : { ...m, mode: 'adaptive' }; } catch (e) { return {}; } }
const keepMix = m => (S.me.remember || S.me.guest) && localStorage.setItem('study-set', JSON.stringify({ ...m, v: 2 }));
const lastN = () => { const n = S.meta.settings.setLen || lastMix().n; return Number.isInteger(n) && n >= 0 && n <= MOST ? n : 20; };
function viewPracticeSetup() {
  const open = S.mixing ? S.practice.session : null;
  if (!open) S.practice = null;
  if (!questions().some(scorable)) {
    main.innerHTML = '<section class="band"><div class="wrap narrow"><h1>Practice</h1><p class="lead">You need questions with answers first.</p><p><a class="btn primary" href="#home">Back to Home</a></p></div></section>';
    return;
  }
  const qs = questions(), ss = sessions(), from = open || lastMix(), levels = levelsHere();
  const areas = iaStats(qs, ss, level()).rows.filter(r => r.bankScorable).sort((a, b) => b.items - a.items || b.bankScorable - a.bankScorable).map(r => r.ia);
  if (qs.some(q => !q.ia && scorable(q))) areas.push(NO_TOPIC);
  const keep = (v, all) => listOf(v).filter(x => all.includes(x));
  const diffs = [...DIFFICULTIES, ...(qs.some(q => scorable(q) && !difficulty(q, RATINGS)) ? ['none'] : [])];
  const m = { mode: MODES[from.mode] ? from.mode : 'adaptive', ia: keep(from.ia, areas), diff: keep(from.diff, diffs), exam: keep(from.exam, levels), n: open ? (open.endless ? 0 : lastN()) : lastN() };
  let typed = m.n || 20; // what No limit goes back to when it is tapped off
  const except = open ? open.queue.slice(0, resumeAt(open)) : null;
  const pool = o => poolFor(qs, ss, { ...m, ratings: RATINGS, except, ...o });
  const has = Object.keys(MODES).filter(k => k === 'mixed' || k === 'adaptive' || k === m.mode || poolFor(qs, ss, { mode: k }).length);
  const chip = (f, v, label, on, n) => `<button type="button" class="chip" data-f="${f}" data-v="${esc(v)}" aria-pressed="${!!on}">${esc(label)}${n === undefined ? '' : `<small>${n}</small>`}</button>`;
  const group = (f, title, all, items) => `<fieldset><legend>${title}</legend><div class="chips">${all ? chip(f, '', all, !m[f].length) : ''}${items}</div></fieldset>`;
  main.innerHTML = '<section class="band"><div class="wrap narrow" id="mixer"></div></section>';
  const draw = () => {
    const total = pool().length, due = pool({ mode: 'due' }).length, byArea = new Map();
    for (const q of pool({ ia: null })) byArea.set(q.ia || NO_TOPIC, (byArea.get(q.ia || NO_TOPIC) || 0) + 1);
    $('#mixer').innerHTML = `
    ${open ? '<h1>Change Your Mix</h1>' : TESTS.tabs('practice') + waitingSets().map(s => `<div class="test now"><div><b>${esc(mixName(s))}</b><span>${answered(s)}</span></div><p><button class="btn small primary" data-resume="${esc(s.id)}">Resume</button><button class="link" data-end="${esc(s.id)}">End</button></p></div>`).join('')}
    <fieldset><legend>Pick From</legend><div class="chips">${has.map(k => chip('mode', k, MODES[k][0], m.mode === k, k === 'adaptive' && due ? `${due} due` : undefined)).join('')}</div><p class="muted small">${MODES[m.mode][1]}</p></fieldset>
    ${group('diff', 'Difficulty <span class="muted small">(estimated)</span>', 'Any', diffs.map(d => chip('diff', d, DIFF[d], m.diff.includes(d))).join(''))}
    ${levels.length > 1 ? group('exam', 'Exam Level', 'Any', levels.map(l => chip('exam', l, LEVEL_NAME[l] || l, m.exam.includes(l))).join('')) : ''}
    <fieldset><legend>${open ? 'How many more' : 'How many'}</legend><div class="chips"><span class="step"><button type="button" data-by="-5" aria-label="Fewer">−</button><input id="howmany" type="number" inputmode="numeric" min="1" max="${MOST}" value="${m.n || ''}" aria-label="How many questions"><button type="button" data-by="5" aria-label="More">+</button></span>${chip('n', 0, 'No limit', !m.n)}</div></fieldset>
    ${group('ia', 'Topics', 'All', areas.map(a => chip('ia', a, a === NO_TOPIC ? NO_AREA : a, m.ia.includes(a), byArea.get(a) || 0)).join(''))}
    <div class="gobar"><span aria-live="polite">${total ? `${total} match${total === 1 ? "es" : ""}` : 'Nothing matches'}</span>${open ? '<button class="btn" id="back">Back</button>' : ''}<button class="btn primary" id="go" ${total ? '' : 'disabled'}>${open ? 'Shuffle in' : 'Shuffle and start'}</button></div>`;
    document.querySelectorAll('.chip').forEach(b => b.onclick = () => {
      const { f, v } = b.dataset;
      if (f === 'mode') m.mode = v; else if (f === 'n') m.n = m.n ? 0 : typed;
      else m[f] = !v ? [] : m[f].includes(v) ? m[f].filter(x => x !== v) : [...m[f], v];
      draw();
      [...document.querySelectorAll('.chip')].find(x => x.dataset.f === f && x.dataset.v === v)?.focus({ preventScroll: true });
    });
    document.querySelectorAll('#mixer [data-resume]').forEach(b => b.onclick = () => { resumeSet(b.dataset.resume); });
    document.querySelectorAll('#mixer [data-end]').forEach(b => b.onclick = () => { endSet(b.dataset.end); scrollTo(0, 0); });
    const way = $('[data-way="mock-tests"]'); if (way) way.onclick = () => TESTS.adopt(m);
    // Typing changes the number in place, so the box keeps its cursor. An emptied box gets its number back.
    const box = $('#howmany'), show = () => $('.chip[data-f="n"]').setAttribute('aria-pressed', !m.n);
    const set = v => { if (v >= 1) { m.n = typed = Math.min(MOST, Math.round(v)); show(); } };
    box.onfocus = () => box.select();
    box.oninput = () => set(+box.value);
    box.onblur = () => { box.value = m.n || ''; };
    document.querySelectorAll('#mixer [data-by]').forEach(b => b.onclick = () => { set(m.n ? Math.max(1, m.n === 1 && +b.dataset.by > 0 ? 5 : m.n + +b.dataset.by) : typed); box.value = m.n; });
    $('#go').onclick = () => { keepMix(m); (open ? changeMix : startSession)({ ...m }); };
    const back = $('#back'); if (back) back.onclick = () => { S.mixing = false; viewPractice(); scrollTo(0, 0); };
  };
  document.body.classList.remove('studying');
  draw();
}

// ---------------------------------------------------------------------------
// Question bank
// ---------------------------------------------------------------------------
const BANK = { q: '', ia: '', diff: '', exam: '', status: '', src: '', stand: '', by: 'topic', sort: 'area', page: 0, open: null };
const STAND = { new: 'Not Tried', missed: 'Missed', shaky: 'Shaky', solid: 'Solid', mastered: 'Mastered' };
let STANDS = new Map(), PLAN = new Map(); // where each question stands and when it comes back, worked out when Questions opens
const NO_AREA = 'No topic';
function viewBank() {
  const c = bankCounts();
  if (!c.unique) {
    main.innerHTML = '<section class="band"><div class="wrap"><h1>Questions</h1><p class="lead">Connect to the internet to load the full question bank.</p><p><a class="btn primary" href="#home">Back to Home</a></p></div></section>';
    return;
  }
  if (BANK.status === 'missing' && !c.missing) BANK.status = '';
  if (!S.sources.has(BANK.src)) BANK.src = '';
  STANDS = standings(questions(), sessions()); PLAN = reviewPlan(questions(), sessions());
  const set = [BANK.ia, BANK.diff, BANK.exam, BANK.status].filter(Boolean).length;
  const suggestions = pendingSuggestions();
  const sure = suggestions.filter(x => nearIdentical(S.questions.get(x.a), S.questions.get(x.b)));
  main.innerHTML = `
  <section class="band"><div class="wrap">
    <div class="row between headrow"><h1>Questions</h1><a class="btn small" href="#topics">Topic Map</a></div>
    <input id="bq" type="search" placeholder="Search ${many(c.unique, 'question')}" value="${esc(BANK.q)}" aria-label="Search">
    ${levelsHere().length > 1 ? `<div class="chips lvls" role="group" aria-label="Exam Level">${[['', 'All Levels'], ...levelsHere().filter(l => l !== DUPLICATES).map(l => [l, LEVEL_NAME[l] || l]), ...(levelsHere().includes(DUPLICATES) ? [[DUPLICATES, 'On more than one exam']] : [])].map(([v, l]) => `<button type="button" class="chip" data-lvl="${esc(v)}" aria-pressed="${BANK.exam === v}">${esc(l)}</button>`).join('')}</div>` : ''}
    <div id="stand"></div>
    <details class="fold" id="bfold" ${BANK.fold ? 'open' : ''}><summary>Filter and sort${set ? `<small>${set} on</small>` : ''}</summary><div class="filters">
      <select id="bia" aria-label="Topic"><option value="">All topics</option>${S.sources.size ? `<option value="__none" ${BANK.ia === '__none' ? 'selected' : ''}>No topic</option>` : ''}${IAS.map(a => `<option ${BANK.ia === a.name ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
      <select id="bdi" aria-label="Difficulty">${diffOptions(questions(), BANK.diff)}</select>
      ${levelsHere().length ? `<select id="bex" aria-label="Exam Level">${levelOptions(BANK.exam)}</select>` : ''}
      <select id="bst" aria-label="Show">
        ${[['', 'All Questions'], ['flagged', 'Flagged'], ['notes', 'With My Notes'], ...(S.sources.size ? [['included', 'Built-In Questions'], ['scorable', 'Ready to Practice'], ...(questions().some(q => q.answerStatus === 'missing') ? [['missing', 'No answer key']] : []), ['claude', 'Unofficial answer'], ['conflict', 'Conflicting keys'], ['review', 'Needs review'], ['repeat', 'Appeared 2+ times'], ['family', 'Linked to another question'], ['estimated', 'Topic estimated']] : [])].map(([v, l]) => `<option value="${v}" ${BANK.status === v ? 'selected' : ''}>${l}</option>`).join('')}
      </select>
      <select id="bso" aria-label="Sort by">${[['area', 'Sort by Topic'], ...(S.sources.size ? [['repeat', 'Sort by Most Repeated']] : []), ['weak', 'Sort by Weakest First'], ['az', 'Sort A to Z']].map(([v, l]) => `<option value="${v}" ${BANK.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div></details>
    <div id="board"></div>
    ${suggestions.length ? `<details class="panel sugg"><summary>${suggestions.length} Possible Matches to Review</summary><p class="muted small">These were flagged as possibly the same question or concept. Nothing is merged unless you link them. Linked questions count as one family, so the second one is never treated as unfamiliar.</p>${sure.length ? `<p class="row"><button class="btn small primary" id="link-sure">Link the ${sure.length} Near-Identical Pairs</button><span class="muted small">Same answer, almost the same wording. You can unlink any of them later.</span></p>` : ''}<div id="sugg-list"></div></details>` : ''}
    <div id="blist"></div>
  </div></section>`;
  const draw = () => {
    const all = filterBank(), list = BANK.stand ? all.filter(q => standOf(q) === BANK.stand) : all;
    drawStand(all); board();
    const per = 40, pages = Math.max(1, Math.ceil(list.length / per));
    BANK.page = Math.min(BANK.page, pages - 1);
    const slice = list.slice(BANK.page * per, BANK.page * per + per);
    $('#blist').innerHTML = `<p class="muted small">${many(list.length, 'question')}</p>` + (slice.length ? `<div class="qhd" aria-hidden="true"><span>Question</span><span>Topic</span><span>Where you stand</span></div><ul class="qlist">${groupedRows(slice)}</ul>` : '<p class="empty">No questions match. Try clearing the search or filters.</p>') +
      (pages > 1 ? `<p class="row"><button class="btn small" id="pv" ${BANK.page ? '' : 'disabled'}>Previous</button><span class="muted">Page ${BANK.page + 1} of ${pages}</span><button class="btn small" id="nx" ${BANK.page < pages - 1 ? '' : 'disabled'}>Next</button></p>` : '');
    const pv = $('#pv'), nx = $('#nx');
    if (pv) pv.onclick = () => { BANK.page--; draw(); };
    if (nx) nx.onclick = () => { BANK.page++; draw(); };
    document.querySelectorAll('.qrow > button.qsum').forEach(b => b.onclick = () => { BANK.open = BANK.open === b.dataset.id ? null : b.dataset.id; draw(); });
    bindEditor();
  };
  let t;
  $('#bq').oninput = e => { clearTimeout(t); t = setTimeout(() => { BANK.q = e.target.value; BANK.page = 0; draw(); }, 150); };
  $('#bia').onchange = e => { BANK.ia = e.target.value; BANK.page = 0; draw(); };
  $('#bdi').onchange = e => { BANK.diff = e.target.value; BANK.page = 0; draw(); };
  if ($('#bex')) $('#bex').onchange = e => { BANK.exam = e.target.value; BANK.page = 0; draw(); };
  $('#bso').onchange = e => { BANK.sort = e.target.value; BANK.page = 0; draw(); };
  $('#bfold').ontoggle = e => { BANK.fold = e.target.open; };
  // How the questions the filters leave stand; each part is also a filter.
  const drawStand = all => {
    const n = tally(all);
    $('#stand').innerHTML = `${standBar(n)}<div class="chips">${['new', 'missed', 'shaky', 'solid', 'mastered'].map(k => `<button class="chip" data-stand="${k}" aria-pressed="${BANK.stand === k}"><i class="dotk ${k}"></i>${STAND[k]}<small>${n[k]}</small></button>`).join('')}</div>${BANK.stand === 'shaky' ? '<p class="muted small">Right last time, but you guessed or had missed it the time before.</p>' : BANK.stand === 'mastered' ? `<p class="muted small">Right on ${STUDY.masteredDays} different days without guessing.</p>` : ''}`;
    document.querySelectorAll('[data-stand]').forEach(b => b.onclick = () => { const k = b.dataset.stand; BANK.stand = BANK.stand === k ? '' : k; BANK.page = 0; draw(); $(`[data-stand="${k}"]`).focus({ preventScroll: true }); });
  };
  const bindBoard = () => {
    document.querySelectorAll('[data-by]').forEach(b => b.onclick = () => { BANK.by = b.dataset.by; board(); $(`[data-by="${BANK.by}"]`).focus({ preventScroll: true }); });
    document.querySelectorAll('[data-src]').forEach(b => b.onclick = () => { BANK.src = BANK.src === b.dataset.src ? '' : b.dataset.src; BANK.page = 0; viewBank(); });
    const nk = $('#nokey'); if (nk) nk.onclick = () => { BANK.status = 'missing'; BANK.page = 0; viewBank(); };
    document.querySelectorAll('[data-area]').forEach(b => b.onclick = () => { BANK.ia = BANK.ia === b.dataset.area ? '' : b.dataset.area; BANK.page = 0; viewBank(); });
    const re = $('#resort'); if (re) re.onclick = async () => { re.disabled = true; await sortNewAreas(true); viewBank(); };
  };
  const board = () => { $('#board').innerHTML = areaBoard(); bindBoard(); }; // counts follow the difficulty and exam level filters
  document.querySelectorAll('[data-lvl]').forEach(b => b.onclick = () => { BANK.exam = b.dataset.lvl; BANK.page = 0; const v = b.dataset.lvl; viewBank(); [...document.querySelectorAll('[data-lvl]')].find(x => x.dataset.lvl === v)?.focus({ preventScroll: true }); });
  const ls = $('#link-sure'); if (ls) ls.onclick = async () => {
    ls.disabled = true;
    const ch = new Map(); for (const p of sure) for (const q of linkFamily(questions(), p.a, p.b)) ch.set(q.id, q);
    const errs = await putMany(S.store, 'questions', [...ch.values()]);
    toast(errs.length ? `${errs.length} links failed to save` : `Linked ${sure.length} pairs`, !!errs.length); viewBank();
  };
  $('#bst').onchange = e => { BANK.status = e.target.value; BANK.page = 0; draw(); };
  draw();
  if (suggestions.length) drawSuggestions(suggestions);
}

const standOf = q => STANDS.get(q.id)?.s || 'new';
const tally = qs => { const n = { new: 0, missed: 0, shaky: 0, solid: 0, mastered: 0 }; for (const q of qs) n[standOf(q)]++; return n; };
const standBar = n => { const all = Object.values(n).reduce((a, b) => a + b, 0); return `<span class="sbar" aria-hidden="true">${['mastered', 'solid', 'shaky', 'missed'].map(k => n[k] ? `<i class="${k}" style="width:${n[k] / all * 100}%"></i>` : '').join('')}</span>`; };

// Every topic or exam and how far through it you are; tap one to see just its questions. Once you are looking for
// something in particular, it folds down to what is chosen, so the list is right there.
function areaBoard() {
  const card = (attr, key, name, qs, on) => { const n = tally(qs), tried = qs.length - n.new; return `<button class="area" ${attr}="${esc(key)}" aria-pressed="${on}"><b>${esc(name)}</b>${standBar(n)}<span>${tried ? `${tried} of ${qs.length} tried` : many(qs.length, 'question')}</span></button>`; };
  const examName = s => s.exam || s.name || 'Exam';
  const off = [BANK.ia && ['data-area', BANK.ia, BANK.ia === NO_TOPIC ? NO_AREA : BANK.ia], BANK.src && ['data-src', BANK.src, examName(S.sources.get(BANK.src))]].filter(Boolean);
  if (off.length) return `<div class="chips picked">${off.map(([a, k, l]) => `<button class="chip" ${a}="${esc(k)}" aria-pressed="true" aria-label="${esc(l)}, tap to clear">${esc(l)}${ICON.cross}</button>`).join('')}</div>`;
  if (BANK.q.trim() || BANK.stand || BANK.status) return '';
  const repeats = repeated(questions()), qs = questions().filter(q => fits(q, { diff: BANK.diff, exam: BANK.exam }, RATINGS, repeats));
  const group = keys => { const m = new Map(); for (const q of qs) for (const k of new Set(keys(q))) { if (!m.has(k)) m.set(k, []); m.get(k).push(q); } return m; };
  const exams = group(q => (q.occurrences || []).map(o => o.sourceId).filter(id => S.sources.has(id)));
  const by = exams.size ? BANK.by : 'topic';
  const head = exams.size ? `<div class="seg small">${[['topic', 'By Topic'], ['exam', 'By Exam']].map(([k, l]) => `<button class="btn small" data-by="${k}" aria-pressed="${by === k}">${l}</button>`).join('')}</div>` : '';
  if (by === 'exam') {
    // Two exams can carry the same name, so those also show the file they came from.
    const names = new Map(); for (const id of exams.keys()) { const n = examName(S.sources.get(id)); names.set(n, (names.get(n) || 0) + 1); }
    const label = id => { const s = S.sources.get(id), n = examName(s); return names.get(n) > 1 && s.name !== n ? `${n} (${s.name})` : n; };
    return `${head}<div class="areas">${[...exams].map(([id, l]) => [label(id), id, l]).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(([n, id, l]) => card('data-src', id, n, l, false)).join('')}</div>`;
  }
  const topics = group(q => [q.ia || NO_TOPIC]), none = (topics.get(NO_TOPIC) || []).length;
  const est = qs.filter(q => q.iaProvenance === 'predicted').length, noKey = qs.filter(q => q.answerStatus === 'missing').length;
  const w = BLUEPRINTS[ACTIVE_BLUEPRINT].levels[level()] || {};
  const rows = [...topics].filter(([k]) => k !== NO_TOPIC).sort((a, b) => (w[b[0]] || 0) - (w[a[0]] || 0) || b[1].length - a[1].length);
  const notes = [
    noKey ? `${many(noKey, 'question')} ${noKey === 1 ? 'needs' : 'need'} an answer key before you can practice ${noKey === 1 ? 'it' : 'them'}. <button class="link" id="nokey">Show ${noKey === 1 ? 'it' : 'them'}</button>` : '',
    est ? `${many(est, 'topic')} ${est === 1 ? 'is an estimate' : 'are estimates'}, for questions whose file didn't name one.` : '',
    none ? `${many(none, 'question')} ${none === 1 ? 'has' : 'have'} no topic. <button class="link" id="resort">Estimate Topics From My Other Questions</button>` : '',
  ].filter(Boolean);
  return `${head}<div class="areas">${rows.map(([k, l]) => card('data-area', k, k, l, false)).join('')}${none ? card('data-area', NO_TOPIC, NO_AREA, topics.get(NO_TOPIC), false) : ''}</div>${notes.map(n => `<p class="muted small">${n}</p>`).join('')}`;
}

// Fill in areas for questions whose file gave none, and save the ones that changed.
async function sortNewAreas(say) {
  const { changed, report } = predictAreas(questions(), Date.now(), { topics: TOPICS });
  const errs = changed.length ? await putMany(S.store, 'questions', changed) : [];
  if (errs.length) toast(`${errs.length} topic estimates failed to save`, true);
  else if (say) toast(report.predicted ? `Estimated topics for ${report.predicted} questions. ${report.unsure} were too unclear.` : report.labelled < 200 ? 'There are too few questions with topic codes to estimate more topics.' : 'None could be estimated with enough confidence.');
  return report;
}

// Rows under area and PI headings when sorted by area.
function groupedRows(list) {
  let last = null;
  return list.map(q => {
    const key = (q.ia || NO_AREA) + '|' + (q.pi || '');
    const head = BANK.sort === 'area' && key !== last ? `<li class="ghead"><b>${esc(q.ia || NO_AREA)}</b>${q.pi ? ` <span>${esc(q.pi)}${q.piText ? ' ' + esc(q.piText) : ''}</span>` : ''}</li>` : '';
    last = key;
    return head + rowHTML(q);
  }).join('');
}

function filterBank() {
  const words = BANK.q.toLowerCase().split(/\s+/).filter(Boolean);
  const pool = questions();
  const famSize = new Map(); for (const q of pool) famSize.set(q.familyId, (famSize.get(q.familyId) || 0) + 1);
  const repeats = repeated(questions());
  const list = sortQuestions(pool.filter(q => {
    if (BANK.src && !(q.occurrences || []).some(o => o.sourceId === BANK.src)) return false;
    if (BANK.ia === '__none' ? q.ia : BANK.ia && q.ia !== BANK.ia) return false;
    if (!fits(q, { diff: BANK.diff, exam: BANK.exam }, RATINGS, repeats)) return false;
    switch (BANK.status) {
      case 'scorable': if (!scorable(q)) return false; break;
      case 'missing': if (q.answerStatus !== 'missing') return false; break;
      case 'claude': if (q.answerStatus !== 'claude') return false; break;
      case 'conflict': if (q.answerStatus !== 'conflict') return false; break;
      case 'review': if (!(q.issues && q.issues.length)) return false; break;
      case 'repeat': if ((q.occurrences || []).length < 2) return false; break;
      case 'family': if (famSize.get(q.familyId) < 2) return false; break;
      case 'notes': if (!q.notes) return false; break;
      case 'flagged': if (!q.flagged) return false; break;
      case 'estimated': if (q.iaProvenance !== 'predicted') return false; break;
      case 'included': if (!included.questions.has(q.id)) return false; break;
    }
    if (words.length) {
      const hay = (q.stem + ' ' + q.choices.map(c => c.text).join(' ') + ' ' + (q.explanation || '') + ' ' + (q.pi || '') + ' ' + (q.notes || '')).toLowerCase();
      if (!words.every(w => hay.includes(w))) return false;
    }
    return true;
  }), BANK.sort === 'weak' ? 'area' : BANK.sort, level());
  if (BANK.sort !== 'weak') return list;
  const wrong = q => STANDS.get(q.id)?.tries.filter(x => !x).length || 0, rank = q => ['missed', 'shaky', 'new', 'solid', 'mastered'].indexOf(standOf(q));
  return list.sort((a, b) => rank(a) - rank(b) || wrong(b) - wrong(a));
}

function rowHTML(q) {
  const [pl, pc] = provOf(q);
  const occ = q.occurrences || [];
  const open = BANK.open === q.id;
  const tries = STANDS.get(q.id)?.tries || [], due = PLAN.get(q.familyId)?.due;
  const days = due ? daysBetween(localISO(), localISO(new Date(due))) : null, back = !scorable(q) || days === null ? '' : days <= 0 ? 'Due for Review' : days === 1 ? 'Back tomorrow' : `Back in ${days} days`;
  const attempts = allAttempts(sessions(), true).filter(a => a.qid === q.id);
  return `<li class="qrow ${open ? 'open' : ''}">
    <button class="qsum" data-id="${esc(q.id)}" aria-expanded="${open}">
      <span class="qt">${esc(q.stem || '(no question text)')}</span>
      <span class="qia">${esc(q.ia || 'No topic')}</span>
      <span class="qm"><span class="tag"><i class="dotk ${standOf(q)}"></i>${STAND[standOf(q)]}</span>${tries.length ? `<span class="tries" role="img" aria-label="Your last tries: ${tries.slice(-6).map(x => x ? 'right' : 'wrong').join(', ')}">${tries.slice(-6).map(x => x ? ICON.check : ICON.cross).join('')}</span>` : ''}${back ? `<span class="tag">${back}</span>` : ''}${pc === 'warn' || pc === 'bad' ? `<span class="pill ${pc}">${esc(pl)}</span>` : ''}${q.ia && BANK.sort !== 'area' ? `<span class="tag">${esc(q.ia)}</span>` : ''}${difficulty(q, RATINGS) ? `<span class="tag">${DIFF[difficulty(q, RATINGS)]}</span>` : ''}${q.flagged ? '<span class="pill warn">Flagged</span>' : ''}${examLevels(q).map(l => `<span class="tag lv">${esc(LEVEL_NAME[l] || l)}</span>`).join('')}${occ.length > 1 ? `<span class="tag">On ${occ.length} exams</span>` : ''}</span>
    </button>
    ${open ? editorHTML(q, occ, attempts) : ''}
  </li>`;
}

function editorHTML(q, occ, attempts) {
  const fam = questions().filter(x => x.familyId === q.familyId && x.id !== q.id);
  const srcName = id => (S.sources.get(id) || {}).name || 'Removed source';
  return `<div class="qedit" data-id="${esc(q.id)}">
    <ol class="clist" type="A">${q.choices.map(c => `<li class="${c.key === q.answer ? 'right' : ''}">${esc(c.text)}${c.key === q.answer ? ' ✓' : ''}</li>`).join('')}</ol>
    ${q.issues && q.issues.length ? `<p class="note bad">Needs review: ${esc(q.issues.join('; '))}. Not used in practice until fixed.</p>` : ''}
    ${q.answerStatus === 'conflict' ? `<p class="note bad">Your sources give different answers: ${esc((q.answerCandidates || []).join(' or '))}. Pick the right one below to use it.</p>` : ''}
    ${q.explanation ? `<p>${esc(q.explanation)}</p><p class="prov">${esc(EXPL_PROV[q.explanationProvenance] || '')}</p>` : ''}
    <div class="row wrapr">
      <label class="lbl">Answer<select class="e-ans"><option value="">Not Set</option>${q.choices.map(c => `<option ${c.key === q.answer ? 'selected' : ''}>${esc(c.key)}</option>`).join('')}</select></label>
      <label class="lbl">Topic<select class="e-ia"><option value="">Not Set</option>${IAS.map(a => `<option ${q.ia === a.name ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
      ${q.iaProvenance === 'predicted' ? '<label class="chk"><input type="checkbox" class="e-iaok"> The estimated topic is right</label>' : ''}
      <label class="lbl">Difficulty<select class="e-dif"><option value="">${RATINGS.has(q.fp) ? `${DIFF[RATINGS.get(q.fp)]} (${MOVED.has(q.fp) ? 'adjusted from your answers' : 'unofficial rating'})` : 'Not Rated'}</option>${DIFFICULTIES.map(d => `<option value="${d}" ${q.difficulty === d ? 'selected' : ''}>${DIFF[d]}</option>`).join('')}</select></label>
      <label class="lbl">PI Code<input class="e-pi" value="${esc(q.pi || '')}" placeholder="e.g. PR:001"></label>
      <label class="chk"><input type="checkbox" class="e-ver" ${q.answerStatus === 'verified' ? 'checked' : ''}> I checked this key against an official source</label>
    </div>
    <p class="muted small">Topic: ${q.ia ? esc(q.ia) + ' (' + esc(IA_PROV[q.iaProvenance] || 'source unknown') + ')' : 'not set'}. Answer: ${esc(provOf(q)[0])}.</p>
    <label class="lbl">My Note<textarea class="e-note" rows="2">${esc(q.notes || '')}</textarea></label>
    <p class="row"><button class="btn small primary e-save">Save Changes</button>${included.questions.has(q.id) ? '' : '<button class="btn small ghost e-del">Delete Question</button>'}</p>
    <h4>Appearances (${occ.length})</h4>
    <ul class="occ">${occ.map(o => `<li>${esc(o.exam || srcName(o.sourceId))}${o.year ? ' · ' + esc(o.year) : ''}${o.level ? ' · ' + esc(o.level) : ''}${o.number != null ? ' · #' + esc(o.number) : ''}${o.answer ? ' · key ' + esc(o.answer) : ''}</li>`).join('')}</ul>
    ${fam.length ? `<h4>Same Family (${fam.length})</h4><ul class="occ">${fam.map(f => `<li>${esc(f.stem.slice(0, 120))} <button class="link e-unlink" data-id="${esc(f.id)}">Unlink</button></li>`).join('')}</ul>` : ''}
    ${attempts.length ? `<h4>Your Attempts</h4><p class="small">${attempts.map(a => `${fmtDate(a.at)}: ${a.blank ? 'left blank on a test' : a.correct ? 'right' : `wrong, picked "${esc((q.choices.find(c => c.key === a.choice) || {}).text || a.choice)}"`}${a.confidence ? ', ' + esc(a.confidence) : ''}`).join(' · ')}</p>` : ''}
  </div>`;
}

// What the editor's boxes hold. Compared with what they held when it opened, so saving touches only what was changed in it.
const inEditor = box => ({ ans: box.querySelector('.e-ans').value || null, ver: box.querySelector('.e-ver').checked, ia: box.querySelector('.e-ia').value || null, iaok: !!box.querySelector('.e-iaok')?.checked, pi: box.querySelector('.e-pi').value.trim().toUpperCase() || null, dif: box.querySelector('.e-dif').value, note: box.querySelector('.e-note').value });
const editing = () => { const box = document.querySelector('.qedit'); return !!box && JSON.stringify(inEditor(box)) !== box.dataset.was; };
function bindEditor() {
  const box = document.querySelector('.qedit'); if (!box) return;
  const q = S.questions.get(box.dataset.id); box.dataset.was = JSON.stringify(inEditor(box));
  box.querySelector('.e-save').onclick = () => {
    const was = JSON.parse(box.dataset.was), now = inEditor(box), did = k => now[k] !== was[k], ch = {};
    if (did('ans') || did('ver') || q.answerStatus === 'conflict' && now.ans) {
      ch.answer = did('ans') || q.answerStatus === 'conflict' ? now.ans : q.answer;
      const other = ch.answer !== q.answer;
      if (!ch.answer) ch.answerStatus = 'missing';
      else if (now.ver) ch.answerStatus = 'verified';
      else if (other || ['conflict', 'missing', 'verified'].includes(q.answerStatus)) ch.answerStatus = q.origin === 'demo' && !other ? 'original-demo' : 'user';
    }
    if (did('ia') || now.ia && now.iaok) { ch.ia = now.ia; ch.iaProvenance = now.ia ? 'user' : null; }
    if (did('pi')) { ch.pi = now.pi; if (openIA({ ...q, ...ch }) && iaFromPI(now.pi)) { ch.ia = iaFromPI(now.pi); ch.iaProvenance = 'pi-code'; } }
    if (did('dif')) ch.difficulty = now.dif || undefined;
    if (did('note')) ch.notes = now.note;
    editQ(q, ch).then(ok => toast(ok ? 'Saved' : 'Not saved. This question may have been deleted in another tab.', !ok));
    rerate(); viewBank();
  };
  const delb = box.querySelector('.e-del'); if (delb) delb.onclick = async () => {
    if (!confirmInline(box.querySelector('.e-del'), 'Click again to delete')) return;
    S.questions.delete(q.id); await S.store.del('questions', q.id); toast('Deleted'); BANK.open = null; viewBank();
  };
  box.querySelectorAll('.e-unlink').forEach(b => b.onclick = () => { const f = S.questions.get(b.dataset.id); unlinkFamily(f); editQ(f, { familyId: f.familyId }); toast('Unlinked'); viewBank(); });
}

function confirmInline(btn, msg) {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1'; const old = btn.textContent; btn.textContent = msg; btn.classList.add('danger');
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = old; btn.classList.remove('danger'); } }, 4000);
  return false;
}

function pendingSuggestions() {
  const dismissed = new Set(S.meta.review.dismissed || []);
  const out = [], seen = new Set();
  for (const src of S.sources.values()) for (const s of (src.report && src.report.similar) || []) {
    const key = [s.a, s.b].sort().join('~');
    if (seen.has(key) || dismissed.has(key)) continue; seen.add(key);
    const a = S.questions.get(s.a), b = S.questions.get(s.b);
    if (!a || !b || a.familyId === b.familyId) continue;
    out.push({ ...s, key });
  }
  return out;
}
function drawSuggestions(list) {
  const KIND = { 'same-stem': 'Same wording, different choices', reworded: 'Likely reworded', related: 'Same choices, different wording (same concept?)' };
  $('#sugg-list').innerHTML = list.slice(0, 30).map(s => {
    const a = S.questions.get(s.a), b = S.questions.get(s.b);
    return `<div class="pair" data-key="${esc(s.key)}"><p class="small"><b>${esc(KIND[s.kind] || s.kind)}</b> · similarity ${Math.round(s.score * 100)}%</p>
      <div class="two"><p>${esc(a.stem)}</p><p>${esc(b.stem)}</p></div>
      <p class="row"><button class="btn small" data-link="${esc(s.a)}|${esc(s.b)}">Same Family</button><button class="btn small ghost" data-dismiss="${esc(s.key)}">Different</button></p></div>`;
  }).join('');
  document.querySelectorAll('[data-link]').forEach(b => b.onclick = async () => {
    const [x, y] = b.dataset.link.split('|');
    const ch = linkFamily(questions(), x, y);
    await putMany(S.store, 'questions', ch); toast('Linked as one family'); viewBank();
  });
  document.querySelectorAll('[data-dismiss]').forEach(b => b.onclick = () => {
    S.meta.review.dismissed = [...(S.meta.review.dismissed || []), b.dataset.dismiss];
    saveMeta(S.meta.review); viewBank();
  });
}

// ---------------------------------------------------------------------------
// Restore only a backup made by this site, from the Account page.
const noteHTML = () => `<p class="note" role="status" data-file-note ${S.fileNote ? '' : 'hidden'}>${esc(S.fileNote || '')}</p>`;
function fileNote(text) { S.fileNote = text; document.querySelectorAll('[data-file-note]').forEach(n => { n.textContent = text; n.hidden = !text; }); }
async function restoreFile(file) {
  if (!file || S.restoring) return;
  S.restoring = true;
  try {
    const backup = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
    if (backup?.app !== 'deca-rms-prep' || !Array.isArray(backup.data?.questions) ||
        !Array.isArray(backup.data.sessions) || !Array.isArray(backup.data.sources) || !Array.isArray(backup.data.meta)) {
      fileNote('Choose a backup downloaded from this page.');
      return;
    }
    await restoreBackup(backup.data);
  } catch (e) {
    fileNote(e instanceof SyntaxError ? 'This file is not a readable backup.' : 'Could not restore the backup: ' + e.message);
  } finally { S.restoring = false; }
}

async function restoreBackup(d) {
  const had = questions().length; let n = 0;
  for (const [coll, map] of [['questions', S.questions], ['sessions', S.sessions], ['sources', S.sources]]) {
    const list = (Array.isArray(d[coll]) ? d[coll] : []).filter(x => x && typeof x.id === 'string' && x.id && (coll !== 'sessions' || soundSession(x)) && (coll !== 'questions' || typeof x.stem === 'string' && Array.isArray(x.choices) && keepQuestion(x)) && (coll !== 'sources' || !RETIRED.has(x.id)));
    if (coll === 'questions') applyTopicHints(list, TOPICS);
    fileNote(`Restoring ${coll}…`);
    const errs = await putMany(S.store, coll, list); if (errs.length) throw new Error(errs[0].error);
    list.forEach(x => map.set(x.id, coll === 'questions' ? fromLibrary(x) : x)); n += list.length;
  }
  for (const m of d.meta || []) if (m && m.id) { S.meta[m.id] = m.id === 'glasses' ? joinGlasses(S.meta.glasses, m) : m; await saveMeta(S.meta[m.id]); }
  const err = await S.store.settle((k, t) => fileNote(`Saving to your account: ${k} of ${t}. Keep this tab open.`));
  fileNote(err ? `Restored ${n} items on this device, but not saved to your account yet: ${err.message} Keep this tab open.`
    : `Restored. ${many(questions().length - had, 'question')} added, so you now have ${many(questions().length, 'question')}.`);
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------
// Two columns on a wide screen: days, tests and sets on the left, topics and how sure on the right.
function viewProgress() {
  const st = iaStats(scored(), sessions(), level()), att = st.attempts, side = l => l.filter(Boolean).map(([h, sub, body]) => `<section><div class="row between"><h2>${h}</h2>${sub.startsWith('<label') ? sub : ''}</div>${sub && !sub.startsWith('<label') ? `<p class="s">${sub}</p>` : ''}${body}</section>`).join('');
  if (!allAttempts(sessions()).some(a => S.questions.has(a.qid))) { main.innerHTML = '<section class="band"><div class="wrap narrow"><h1>Progress</h1><p class="lead">Answer a few questions and your scores show up here.</p><p><a class="btn primary" href="#practice">Practice</a></p></div></section>'; return; }
  const first = att.filter(a => a.firstForFamily), repeat = att.filter(a => !a.firstForFamily), right = l => l.filter(a => a.correct).length;
  const conf = ['sure', 'unsure', 'guess'].map(c => { const x = att.filter(a => a.confidence === c); return [c, right(x), x.length]; }).filter(c => c[2]);
  const done = sessions().filter(s => s.items?.some(i => i.choice)).sort((a, b) => b.startedAt - a.startedAt).slice(0, 5), tests = TESTS.scores(), { p } = note(), skill = weakSkills(scored(), sessions());
  const row = (name, k, n, attrs) => `<li><${attrs ? `button ${attrs}` : 'div'}><b>${name}</b><i class="bar"><i style="width:${n ? k / n * 100 : 0}%"></i></i><span>${n ? `${k} of ${n}` : 'Not Tried'}</span></${attrs ? 'button' : 'div'}></li>`;
  const topics = st.rows.filter(r => r.items && (r.bankScorable || r.firstN)).sort((a, b) => b.items - a.items);
  const gaps = recommend(iaStats(questions(), sessions(), level())).blocked; // on the exam, but no question here covers it
  const lvl = `<label class="lbl inline"><span class="vh">Exam</span><select id="lvl" aria-label="Exam">${Object.keys(BLUEPRINTS[ACTIVE_BLUEPRINT].levels).map(l => `<option value="${l}" ${l === level() ? 'selected' : ''}>${LEVEL_NAME[l] || l}</option>`).join('')}</select></label>`;
  main.innerHTML = `
  <section class="band"><div class="wrap dash">
    <h1>Progress</h1>
    <div class="figs">
      <div><b>${pct(right(first), first.length)}</b><span>right on the first try</span></div>
      ${repeat.length ? `<div><b>${pct(right(repeat), repeat.length)}</b><span>right when it came back</span></div>` : ''}
    </div>
    ${questions().some(q => scorable(q) && !officialKey(q)) ? `<label class="chk"><input type="checkbox" id="official" ${officialOnly() ? 'checked' : ''}> Count only questions with an official answer key, here and on Home</label>` : ''}
    ${(l => l && `<ul class="list go1">${l}</ul>`)('<li><a href="#readiness"><b>Ready for ICDC?</b><span>Score by topic</span></a></li>' + TOPIC_MAP.link() + SKILLS.link() + MISTAKES.link() + CARDS.link())}
    <div class="ev cols"><div>${side([
    ['Study Days', '', '<div id="cal"></div>'],
    tests.length && testScores(tests),
    TESTS.switched(),
    ['Recent Sets', '', `<ul class="sess">${done.map(s => { const sc = scoreSession(s, counts); return `<li><span>${fmtDate(s.startedAt)}, ${esc(mixName(s))}</span><b>${sc.correct} of ${s.marks ? sc.total : sc.answered}</b></li>`; }).join('')}</ul>`],
  ])}</div><div>${side([
    topics.length && ['Topics', lvl, `<p class="s">Right on the first try. Pick one to practice</p><ul class="tp">${topics.map(r => row(esc(r.ia), r.firstK, r.firstN, `data-start="adaptive" data-n="10" data-ia="${esc(r.ia)}"`)).join('')}</ul>${gaps.length ? `<p class="s" id="gaps">Not in your exams: ${gaps.map(r => `${esc(r.ia)} (${r.items} of 100)`).join(', ')}</p>` : ''}`],
    skill.length && ['Skills to Work On', 'The ones you miss most inside your topics. Pick one to practice', `<ul class="tp">${skill.map((x, i) => row(esc(x.name), x.right, x.n, `data-skill="${i}"`)).join('')}</ul>`],
    (l => l.length && ['Performance Indicators', 'Every one you have tried, weakest first', `<details class="fold"><summary>${many(l.length, 'indicator')}</summary><ul class="tp">${l.slice(0, 100).map(r => row(esc(r.name), r.right, r.n)).join('')}</ul></details>`])(piRows(scored(), sessions(), piLabel)),
    conf.length > 1 && ['How Often You Were Right', 'By how sure you said you were', `<ul class="tp">${conf.map(([c, k, n]) => row(c[0].toUpperCase() + c.slice(1), k, n)).join('')}</ul>`],
  ])}</div></div>
  </div></section>`;
  document.querySelectorAll('[data-skill]').forEach(b => b.onclick = () => { const x = skill[+b.dataset.skill]; startSession({ mode: 'mixed', n: Math.min(20, x.ids.length), only: new Set(x.ids), label: x.name }); });
  $('#official')?.addEventListener('change', e => { S.meta.settings.official = e.target.checked; saveMeta(S.meta.settings); const y = scrollY; viewProgress(); scrollTo(0, y); $('#official')?.focus({ preventScroll: true }); });
  $('#lvl')?.addEventListener('change', e => { S.meta.settings.level = e.target.value; setGoal(S.meta.settings); saveMeta(S.meta.settings); const y = scrollY; viewProgress(); scrollTo(0, y); });
  PLANNER.showCalendar(p); drawGraphs({ tests }); bindStart();
}

// ---------------------------------------------------------------------------
// Data: backup, restore, status
// ---------------------------------------------------------------------------
// Each person picks their own keys. None are set until they do.
const KEY_ACTIONS = [['a', 'Pick A'], ['b', 'Pick B'], ['c', 'Pick C'], ['d', 'Pick D'], ['unsure', 'Check as Unsure'], ['guess', 'Check as a Guess'], ['skip', 'Skip'], ['flag', 'Flag']];
const keys = () => S.meta.settings.keys || {};
const keysOn = () => S.meta.settings.hotkeys ?? Object.keys(keys()).length > 0;
const keyName = k => k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k;
function bindKeys() {
  $('#hkon').onchange = e => { S.meta.settings.hotkeys = e.target.checked; saveMeta(S.meta.settings); $('#hkset').hidden = !e.target.checked; };
  const set = (action, key) => {
    const next = Object.fromEntries(Object.entries(keys()).filter(([a, k]) => a !== action && k !== key)); // a key does one thing
    if (key) next[action] = key;
    S.meta.settings.keys = next; saveMeta(S.meta.settings);
    const y = scrollY; viewData(); scrollTo(0, y); $(`[data-key="${action}"]`).focus({ preventScroll: true });
  };
  document.querySelectorAll('[data-key]').forEach(b => {
    let was = null;
    const stop = () => { if (was !== null) { b.innerHTML = was; was = null; b.classList.remove('primary'); } };
    b.onclick = () => { if (was === null) { was = b.innerHTML; b.textContent = 'Press a Key'; b.classList.add('primary'); } };
    b.onblur = stop;
    b.onkeydown = e => {
      if (was === null || ['Shift', 'Control', 'Alt', 'Meta', 'Tab', 'Enter'].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') return stop();
      set(b.dataset.key, ['Backspace', 'Delete'].includes(e.key) ? '' : e.key.length === 1 ? e.key.toLowerCase() : e.key);
    };
  });
}
function viewData() {
  main.innerHTML = `
  <section class="band"><div class="wrap settings">
    <h1>Your Profile</h1>
    ${PROFILE.html()}
    <div class="panel keys">
      <h2>Hotkeys</h2>
      <label class="switch"><span><b>Use Hotkeys</b><small>Answer with your own keys</small></span><input type="checkbox" role="switch" id="hkon" ${keysOn() ? 'checked' : ''}></label>
      <div id="hkset" ${keysOn() ? '' : 'hidden'}><p>Click a box, then press the key you want for it. Escape cancels and Backspace clears. Enter always checks your answer as Sure and moves on.</p>
      <ul class="keylist">${KEY_ACTIONS.map(([a, label]) => `<li><span>${label}</span><button type="button" class="btn small" data-key="${a}" aria-label="Key for ${label}: ${keys()[a] ? keyName(keys()[a]) : 'not set'}">${keys()[a] ? keyName(keys()[a]) : '<em>Set Key</em>'}</button></li>`).join('')}</ul></div>
    </div>
    <div class="panel">
      <h2 id="sec-account">Where It's Saved</h2>
      ${S.me.guest ? `<p>Only in this browser. <a href="#signin">Sign in</a> to sync it across devices.</p><p class="row"><button class="btn" id="wipe">Erase My Answers and Leave</button></p>` : `<p>Signed in as <b>${esc(S.me.email)}</b>. This account saves your answers, notes and questions and show up on any device you sign in on. Other people on the site can't open them. The site's owner can see your email, when you were last here and how many practice sets you've done, but not your answers. If you join a chapter, its advisor sees a summary of your practice, never your answers.</p>
      <p class="row"><button class="btn" id="signout">Sign Out</button></p>`}
    </div>
    ${S.me.admin ? `<div class="panel" id="sec-owner"><h2>Owner</h2><p class="muted small">Only the site's owners see this.</p><p class="row"><a class="btn" href="#chapter">Your Chapter</a><a class="btn" href="#tutoring">Tutoring</a><a class="btn" href="#reports">Reports and Feedback</a><a class="btn" href="#members">See Who Has Signed In</a></p></div>` : ''}
    ${FEEDBACK}
    <div class="panel"><h2>Tour</h2><p class="muted">See how everything works again.</p><p class="row"><button class="btn" id="replay">Replay the Tour</button></p></div>
    <div class="panel">
      <h2>Use It Without Internet</h2>
      <p id="offline-state" role="status">Checking this device…</p>
      <p>On a phone, add GetGlass to your home screen: open it in your browser, tap Share (iPhone) or the menu (Android), then <b>Add to Home Screen</b>. Open it from there once with internet and sign in. After that you can practice and see your progress anywhere.</p>
      <p>Answers you give offline are saved on that device and go to your account the next time you open GetGlass with internet. Sign out to clear the saved copy.</p>
    </div>
    <div class="panel">
      <h2>Back Up</h2>
      <p>A backup holds your saved questions, edits, attempts and notes. The built-in questions load automatically when you sign in. Keep it private: it contains your study materials.</p>
      <p class="row"><button class="btn primary" id="export">Download Backup</button><button class="btn" id="copy">Copy Backup</button></p>
      <textarea id="exp-out" rows="4" hidden readonly aria-label="Backup data"></textarea>
    </div>
    <div class="panel">
      <h2>Restore</h2>
      <p>Restoring adds everything from a backup file and replaces items with the same id. Nothing else is deleted.</p>
      <label for="restore">Choose a Backup (.json)</label><input type="file" id="restore" accept=".json,application/json">
      ${noteHTML()}
    </div>
    ${S.me.admin || S.me.guest ? '' : `<div class="panel danger">
      <h2>Delete Your Account</h2>
      <p>This removes your email, saved questions, answers, notes and challenges from the site for good. Download a backup first if you may want them back. Another device you use keeps its copy until you sign out there.</p>
      <p class="row"><button class="btn" id="erase">Delete My Account</button></p>
    </div>`}
    <div class="panel"><p class="muted small">A free study site, not made or endorsed by DECA. For practice before competition, not for use during a DECA event.</p></div>
  </div></section>`;
  document.querySelectorAll('[data-theme-set]').forEach(b => b.onclick = () => {
    setTheme(b.dataset.themeSet);
  });
  bindKeys();
  bindFeedback({ api, toast });
  $('#replay').onclick = () => { location.hash = '#home'; setTimeout(() => beginTour(() => main.focus({ preventScroll: true }), false), 50); };
  if ($('#signout')) $('#signout').onclick = signOut;
  if ($('#wipe')) $('#wipe').onclick = e => { if (confirmInline(e.target, 'Click again. This can\'t be undone')) forgetHere(); };
  PROFILE.bind(focus => { const y = scrollY; viewData(); scrollTo(0, y); $(focus)?.focus({ preventScroll: true }); });
  if ($('#erase')) $('#erase').onclick = async e => {
    if (!confirmInline(e.target, 'Click again. This can\'t be undone')) return;
    e.target.disabled = true;
    try { await api('POST', '/me/delete', { email: S.me.email }); } catch (x) { toast('Not deleted: ' + x.message, true); e.target.disabled = false; return; }
    await forgetHere();
  };
  const info = $('#offline-state')?.parentElement;
  if (info && !S.me.remember) {
    info.innerHTML = '<h2>Shared Device</h2><p>Your work saves online. Sign out before leaving. After an hour of inactivity, this browser locks and unsaved answers are lost.</p><p>For offline practice, sign out and choose “Remember me” on your own device.</p>';
  } else offlineReady().then(ok => { const el = $('#offline-state'); if (el) el.innerHTML = ok ? `<b>Ready.</b> This device can open GetGlass without internet.` : 'Not ready on this device yet. Stay online for a minute, then come back to this page. Private windows can\'t do this.'; });
  const dump = async () => JSON.stringify({ app: 'deca-rms-prep', version: 1, exportedAt: new Date().toString(), data: { questions: (await S.store.all('questions')).filter(keepQuestion), sessions: sessions(), sources: [...S.sources.values()].filter(x => x.origin !== 'included'), meta: Object.values(S.meta) } });
  $('#export').onclick = async () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([await dump()], { type: 'application/json' })); a.download = `study-backup-${localISO()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  $('#copy').onclick = async () => {
    const data = await dump(); const t = $('#exp-out');
    try { await navigator.clipboard.writeText(data); toast('Backup copied. Paste it into a private note or file.'); }
    catch (e) { t.hidden = false; t.value = data; t.select(); toast('Copy was blocked. Select the text below and copy it.', true); }
  };
  $('#restore').onchange = e => { const file = e.target.files[0]; e.target.value = ''; restoreFile(file); };
}

// One-on-one tutoring is booked on another site (TUTORING_URL), so this page only explains it and links there.
async function viewTutoring() {
  const show = html => { if (location.hash === '#tutoring') main.innerHTML = `<section class="band"><div class="wrap narrow"><h1>Tutoring</h1>${html}</div></section>`; };
  show('<p class="muted">Loading…</p>'); let url; try { ({ url } = await api('GET', '/tutoring')); } catch (e) { return show(`<p class="note bad">${esc(e.status === 0 ? 'Booking needs internet.' : e.message)}</p>`); }
  if (!url) return show(`<p class="lead">One-on-one sessions aren't open yet.</p>${S.me.admin ? '<p class="muted">To open them, set TUTORING_URL in the hosting settings to your booking page.</p>' : '<p>Until then, your topic map shows what to work on.</p>'}<p><a class="btn" href="#topics">Open Topic Map</a></p>`);
  const weak = weakSkills(scored(), sessions(), 3);
  show(`<p class="lead">Book a one-on-one session with a DECA tutor.</p>
    ${weak.length ? `<h2>Good Things to Bring Up</h2><ul>${weak.map(x => `<li>${esc(x.name)}</li>`).join('')}</ul>` : ''}
    <p class="row"><a class="btn primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Pick a Time</a></p>
    <p class="muted small">Booking opens on another site. If you're under 18, ask a parent or your advisor first. Nothing from GetGlass is sent there.</p>`);
}
const DAILY = makeDaily({ board: slot => CHAPTER.dailyBoard(slot), more: () => startTwenty(), main, esc, many, flame, tier, questions, log: () => S.meta.settings.daily, save: daily => { S.meta.settings.daily = daily; editMeta('settings', { daily }); } });
const READY = makeReadiness({ main, esc, rows: () => iaStats(questions(), sessions(), 'ICDC').rows, drill: ia => startSession({ mode: 'adaptive', n: 10, ia: [ia] }) });
const SPEED = makeSpeed({ main, esc, pool: () => questions().filter(scorable), best: () => S.meta.settings.speed, save: speed => { S.meta.settings.speed = speed; editMeta('settings', { speed }); } });
const report = (qid, stem) => openReport({ api, toast, qid, stem });
const TESTS = makeTests({
  report,
  S, $, main, esc, many, toast, fmtDate, confirmInline, ICON, DIFF, MODES, LEVEL_NAME, NO_AREA, questions, sessions, level, levelsHere,
  editQ, saveSession, saveMeta, startSession, leaveSet, finish, bindNums, crossed, cross, outBtn, numsPanel, countBtn, counts, leftOut, keyNote, shareSet: keepMix, letter, toStem, ratings: () => RATINGS,
  go: hash => { if (location.hash === hash) route(); else location.hash = hash; }, note,
});
const GOAL = makeGoal({ S, $, esc, saveMeta });
const BOARD = makeBoard({ S, $, esc, save: board => editMeta('settings', { board }), redraw: () => route() });
const PAIRS_PAGE = makePairs({ $, main, esc });
const HISTORY = makeHistory({ S, main, esc, many, confirmInline, isTest, scoreOf: s => TESTS.scoreOf(s),
  open: s => { if (!s.endedAt) return resumeSet(s.id); leaveSet(); S.practice = { session: s, showSummary: true }; location.hash = '#practice'; },
  drop: async id => { if (S.practice?.session.id === id) S.practice = null; try { await S.store.del('sessions', id); S.sessions.delete(id); } catch (e) { toast('Not deleted: ' + (e.message || e.code), true); } } });
const SOCIAL = makeSocial({ S, $, main, esc, toast, challenge: u => { CHALLENGE.to(u); location.hash = '#challenge'; }, card: () => {
  const set = S.meta.settings, learned = homeStats(scored(), sessions()).learned, run = streak(sessions(), goalFor(note().p), new Date()).days, answered = sessions().flatMap(s => s.items || []).filter(i => i.choice).length;
  return { name: set.nick || '', bio: set.bio || '', event: set.event || '', photo: set.photo || '', streak: run, answered, badges: [run >= 7 && '7 day streak', run >= 30 && '30 day streak', answered >= 100 && '100 answered', answered >= 1000 && '1,000 answered', learned >= 500 && '500 learned'].filter(Boolean) };
} });
// Everything the achievements are worked out from.
function awardStats() {
  const { p } = note(), h = planStats(p), goal = goalFor(p);
  return { goal, stats: measure({ sessions: sessions(), questions: scored(), days: p.days, met: metGoal(p), learned: homeStats(scored(), sessions()).learned,
    glass: h.total ? h.learned / h.total : 0, tests: TESTS.scores(), topics: iaStats(scored(), sessions(), level()).rows.filter(r => r.firstN >= 10 && r.firstK / r.firstN >= 0.8).length,
    sent: S.meta.settings.sent || 0, accents: S.meta.settings.accents || [], examDay: COMPETITION.noDate ? null : COMPETITION.startDate }) };
}
const PROFILE = makeProfile({ awards: awardStats, strengths: () => iaStats(scored(), sessions(), level()).rows.filter(r => r.firstN >= 5).map(r => ({ ia: r.ia, k: r.firstK, n: r.firstN })).sort((a, b) => b.k / b.n - a.k / a.n).slice(0, 3), api, S, $, esc, goal: GOAL, editMeta, toast, sessions, learned: () => homeStats(scored(), sessions()).learned });
const SKILLS = makeSkills({ report, S, $, main, esc, many, questions, editMeta, tabs: on => TESTS.tabs(on) });
const CHAPTER = makeChapter({ daily: () => {
  const day = localISO(), done = S.meta.settings.daily?.[day], q = done && questions().find(x => x.fp === done.q);
  return done ? { day, right: done.c === q?.answer, streak: dailyStreak(S.meta.settings.daily) } : null;
}, practice: ia => startSession({ mode: 'adaptive', n: 20, ia: [ia] }), topics: () => [...new Set(questions().filter(scorable).map(q => q.ia).filter(Boolean))].sort(), S, $, main, esc, many, toast, confirmInline, editMeta, scored, sessions, stats: () => iaStats(scored(), sessions(), level()), tests: () => TESTS.scores() });
const ROLEPLAY = makeRoleplay({ S, $, main, esc, many, toast, confirmInline, saveMeta, fmtDate, letter, tabs: on => TESTS.tabs(on), sent: () => CHAPTER.send() });
const MISTAKES = makeMistakes({ S, $, main, esc, many, questions, scored, sessions, startSession, noArea: NO_AREA });
const TOPIC_MAP = makeTopics({ S, $, main, esc, many, scored, sessions, startSession, level, LEVEL_NAME });
const CARDS = makeCards({ S, $, main, esc, many, questions, sessions, editMeta });
const CHALLENGE = makeChallenge({ S, $, main, esc, many, toast, letter, editMeta, confirmInline });
const GUESTS = makeGuest({ main, questions, startSession, trySamples });
const NEEDS_ACCOUNT = ['people', 'reports', 'members', 'tutoring', 'challenge', 'chapter'];
const PLANNER = makePlan({ preview: plan => progress(questions(), sessions(), plan, S.meta.glasses, Date.now(), RATINGS), extra: main => {
  main.insertAdjacentHTML('beforeend', PROFILE.studyHTML());
  PROFILE.bindStudy(focus => { const y = scrollY; PLANNER.view(); scrollTo(0, y); $(focus)?.focus({ preventScroll: true }); });
}, questions, ratings: () => RATINGS, goal: GOAL, S, $, main, esc, many, toast, confirmInline, sessions, saveMeta, note, start: startToday });
globalThis.appStarted = true; // js/offline.js checks this
// Save the open session on this device before the offline update loads.
globalThis.readyToReload = async () => {
  if (leaving || S.restoring) return false;
  if (!S.loaded) return true;
  const P = S.practice, s = P?.session; if (s && !s.endedAt) { const q = S.questions.get(s.queue[P.look ?? s.idx]); if (q) await keepNote(q); if (isTest(s)) TESTS.spend(P); saveSession(s); }
  await sessionChain;
  return S.me.remember || S.me.guest || !await S.store.waiting();
};
boot();
