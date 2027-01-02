// Tests: the page where you build one, the screen where you take it, and its results.
// app.js passes in its state and helpers, so this file never touches storage or the router directly.
import { BLUEPRINTS, ACTIVE_BLUEPRINT, COMPETITION, DIFFICULTIES, NO_TOPIC, difficulty, iaStats, normText, resumeAt, scorable, shownChoices } from './model.js';
import { examsAt, pickExams, buildTest, gradeTest, isTest, markAnswer, pacing, switches, paceFor, poolOf, resplit, shareOut, swapFor, timeAway, topicPlan } from './tests-model.js';
import { REPORT_BTN } from './report.js';
import { shareScore } from './scorecard.js';

const MAX = 200, SIZES = [25, 50, 100];
const BLANK = { n: 100, mix: 'Association', diff: 'any', split: null, topics: null, mode: 'mixed', exam: [], source: '', minutes: paceFor(100), each: false, picked: [], without: [] };
const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
const clock = ms => { const t = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };

export function makeTests(app) {
  const { S, $, main, esc, many, toast, ICON, DIFF, MODES, LEVEL_NAME, NO_AREA } = app;
  const all = sel => [...document.querySelectorAll(sel)];
  const topicName = t => t === NO_TOPIC ? NO_AREA : t;
  const levelName = l => LEVEL_NAME[l] || l;
  const choiceText = (q, k) => (q.choices.find(c => c.key === k) || {}).text;
  const saved = () => Object.values(S.meta).filter(m => m && m.kind === 'test' && m.r && Array.isArray(m.queue)).sort((a, b) => b.createdAt - a.createdAt);
  const waiting = () => app.sessions().filter(isTest).sort((a, b) => b.startedAt - a.startedAt);
  const past = () => app.sessions().filter(s => s.recipe && s.endedAt && (s.items || []).some(i => i.choice)).sort((a, b) => b.endedAt - a.endedAt);
  // Questions that don't count (app.counts) are left out of the score, and the results say how many.
  const scoreOf = s => { const items = s.items.filter(i => app.counts(i.qid)), k = items.filter(i => i.correct).length, all = s.marks ? s.queue : s.items.map(i => i.qid), of = all.filter(app.counts).length; return { k, of, out: all.length - of, pct: of ? Math.round(k / of * 100) : 0 }; };

  // -------------------------------------------------------------------------
  // Building
  // -------------------------------------------------------------------------
  // r is the recipe, queue what it draws right now. base and splitBase keep the proportions while a number is typed.
  // tie: the time limit follows the number of questions, at the exam's 'pace', at a minute 'each', or not at all.
  let T = null;
  const tieOf = r => r.minutes === paceFor(r.n) ? 'pace' : r.minutes === r.n ? 'each' : null;
  // No limit used to be the starting point, so one remembered from then (no v) was not a choice: the exam's pace takes over.
  function lastRecipe() { try { const r = JSON.parse(localStorage.getItem('study-test')) || {}; return r.v || r.minutes ? r : { ...r, minutes: paceFor(r.n || BLANK.n) }; } catch (e) { return {}; } }
  function load(r, extra = {}) {
    r = { ...BLANK, mix: app.level(), ...structuredClone(r) };
    if (r.source && !S.sources.has(r.source)) r.source = '';
    T = { r, tie: tieOf(r), seed: Date.now(), base: r.topics, splitBase: r.split, see: false, topicsOpen: r.mix === 'custom', find: '', naming: false, id: null, ...extra };
    draft();
  }
  const pool = r => poolOf(app.questions(), app.sessions(), r, app.ratings());
  function draft() { const d = buildTest(app.questions(), app.sessions(), T.r, { ratings: app.ratings(), seed: T.seed }); T.queue = d.queue; T.short = d.short; }
  function setN(n) {
    const r = T.r; r.n = Math.max(1, Math.min(MAX, Math.round(n) || 1));
    if (T.tie) r.minutes = T.tie === 'pace' ? paceFor(r.n) : r.n;
    if (r.mix === 'custom') r.topics = shareOut(T.base, r.n);
    if (r.split) r.split = { easy: 0, medium: 0, hard: 0, ...shareOut(T.splitBase, r.n) };
  }
  function setTopic(t, v) {
    const r = T.r, plan = { ...topicPlan(app.questions(), app.sessions(), r) };
    const others = sum(plan) - (plan[t] || 0);
    plan[t] = Math.max(0, Math.min(MAX - others, Math.round(v) || 0)); if (!plan[t]) delete plan[t];
    r.mix = 'custom'; r.topics = plan; T.base = plan; setN(sum(plan));
  }
  // Tapping difficulties shares the test evenly between them; the boxes under them set exact numbers.
  function setDiff(d) {
    const r = T.r, had = DIFFICULTIES.filter(x => r.split?.[x]), now = !d ? [] : had.includes(d) ? had.filter(x => x !== d) : [...had, d];
    r.diff = now.length ? 'custom' : 'any'; r.split = null; T.splitBase = now.length ? Object.fromEntries(now.map(x => [x, 1])) : null;
    if (T.splitBase) { r.split = {}; setN(r.n); }
  }
  // Learning mode and Test mode are one setup: what they share carries over when you switch between them.
  function adopt(m) {
    if (!T) load({ ...lastRecipe(), picked: [], without: [], each: false });
    const r = T.r, w = BLUEPRINTS[ACTIVE_BLUEPRINT].levels[app.level()] || {};
    T.learn = m.mode; T.id = null; T.naming = false; r.exam = [...m.exam]; r.mode = m.mode === 'adaptive' ? 'mixed' : m.mode;
    if (m.n) setN(m.n);
    if (m.ia.length) { r.mix = 'custom'; T.base = Object.fromEntries(m.ia.map(t => [t, w[t] || 1])); r.topics = shareOut(T.base, r.n); T.topicsOpen = true; }
    else if (r.mix === 'custom') { r.mix = app.level(); r.topics = null; }
    const ds = m.diff.filter(d => DIFFICULTIES.includes(d)), had = DIFFICULTIES.filter(d => r.split?.[d]);
    if (ds.length !== had.length || ds.some(d => !had.includes(d))) { setDiff(''); ds.forEach(setDiff); }
    remember();
  }
  function share() {
    if (!T) load({ ...lastRecipe(), picked: [], without: [], each: false });
    const r = T.r;
    // A test has no Smart pick, so coming back from one restores it unless Random is what was left behind.
    return { mode: r.mode === 'mixed' && T.learn !== 'mixed' ? 'adaptive' : r.mode, n: r.n, exam: [...r.exam], ia: r.mix === 'custom' ? Object.keys(r.topics || {}) : [], diff: DIFFICULTIES.filter(d => r.split?.[d]) };
  }
  const mixes = () => { const ls = Object.keys(BLUEPRINTS[ACTIVE_BLUEPRINT].levels); return [...ls.sort((a, b) => (b === app.level()) - (a === app.level())).map(l => [l, `${levelName(l)} exam`]), ['weak', 'My weak topics'], ['even', 'Even'], ['any', 'Any topic'], ...(T.r.mix === 'custom' ? [['custom', 'My own']] : [])]; };
  const autoName = () => { const r = T.r; return `${r.source ? S.sources.get(r.source)?.name || 'Exam' : r.mix === 'custom' ? 'My mix' : mixes().find(m => m[0] === r.mix)[1]}, ${many(T.queue.length, 'question')}`; };

  // One tab, two modes, told apart by when the answers show.
  function tabs(on) { return `<h1>${{ practice: 'Practice', 'mock-tests': 'Mock Tests', roleplay: 'Roleplay' }[on] || 'Flashcards'}</h1><div class="ways" role="group" aria-label="Mode">${[['practice', 'Learning<span> mode</span>', 'Answers as you go'], ['mock-tests', 'Test<span> mode</span>', 'Answers at the end'], ['roleplay', 'Roleplay', 'Plan and present'], ['flashcards', 'Flashcards', 'Every skill, most tested first']].map(([k, l, d]) => `<a href="#${k}" data-way="${k}" ${on === k ? 'aria-current="page"' : ''}><b>${l}</b><span>${d}</span></a>`).join('')}</div>`; }

  function view() {
    if (!app.questions().some(scorable)) {
      main.innerHTML = '<section class="band"><div class="wrap narrow"><h1>Test</h1><p class="lead">You need questions with answers first.</p><p class="row"><a class="btn primary" href="#home">Back to Home</a><a class="btn" href="#challenge">Challenge a Friend</a></p></div></section>';
      return;
    }
    if (!T) load({ ...lastRecipe(), picked: [], without: [], each: false }); else draft();
    main.innerHTML = '<section class="band"><div class="wrap narrow" id="maker"></div></section>';
    draw();
  }

  const chip = (f, v, label, on, n) => `<button type="button" class="chip" data-f="${f}" data-v="${esc(v)}" aria-pressed="${!!on}">${esc(label)}${n === undefined ? '' : `<small>${n}</small>`}</button>`;
  const num = (f, k, v, label) => `<span class="step"><button type="button" data-by="-1" aria-label="Fewer: ${esc(label)}">−</button><input type="number" inputmode="numeric" min="0" max="${MAX}" data-num="${f}" data-k="${esc(k)}" value="${v}" aria-label="${esc(label)}"><button type="button" data-by="1" aria-label="More: ${esc(label)}">+</button></span>`;
  const group = (title, body) => `<fieldset><legend>${title}</legend>${body}</fieldset>`;

  function draw() {
    const r = T.r, qs = app.questions(), ss = app.sessions();
    const have = new Map(); for (const q of pool(r)) have.set(q.ia || NO_TOPIC, (have.get(q.ia || NO_TOPIC) || 0) + 1);
    const plan = topicPlan(qs, ss, r) || {};
    const topics = [...iaStats(qs, ss, app.level()).rows.filter(x => x.bankScorable).sort((a, b) => b.items - a.items || b.bankScorable - a.bankScorable).map(x => x.ia), ...(qs.some(q => !q.ia && scorable(q)) ? [NO_TOPIC] : [])];
    const levels = app.levelsHere(), sources = [...S.sources.values()].filter(s => qs.some(q => scorable(q) && (q.occurrences || []).some(o => o.sourceId === s.id))).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const modes = Object.keys(MODES).filter(k => k !== 'adaptive' && (k === 'mixed' || k === r.mode || pool({ ...r, exam: [], source: '', mode: k }).length));
    $('#maker').innerHTML = `
    ${T.id ? '<div class="row between headrow"><h1>Edit Test</h1><button class="link" id="fresh">New Test</button></div>' : tabs('mock-tests')}
    ${T.id ? '' : shelf()}
    ${T.id ? '' : `${exams()}<div class="test"><div><b>Exam Day</b><span>A full timed test with no Exit button</span></div><p><button class="btn small" id="examday">Start</button></p></div><h2 class="build">Build Your Own</h2>${friendRow()}`}
    ${group('Pick from', `<div class="chips">${modes.map(k => chip('mode', k, MODES[k][0], r.mode === k)).join('')}</div>`)}
    ${group('Difficulty <span class="muted small">(estimated)</span>', `<div class="chips">${chip('diff', '', 'Any', !r.split)}${DIFFICULTIES.map(d => chip('diff', d, DIFF[d], r.split?.[d])).join('')}</div>${DIFFICULTIES.filter(d => r.split?.[d]).length > 1 ? `<div class="tset three">${DIFFICULTIES.map(d => `<div><span>${DIFF[d]}</span>${num('split', d, r.split[d], DIFF[d])}</div>`).join('')}</div>` : ''}`)}
    ${levels.length > 1 ? group('Exam Level', `<div class="chips">${chip('exam', '', 'Any', !r.exam.length)}${levels.map(l => chip('exam', l, levelName(l), r.exam.includes(l))).join('')}</div>`) : ''}
    ${group('How many', `<div class="chips">${num('n', '', r.n, 'Number of questions')}${SIZES.map(n => chip('n', n, n, r.n === n)).join('')}</div>`)}
    ${group('Time limit', `<div class="chips"><span class="with">${num('minutes', '', r.minutes, 'Minutes')} minutes</span>${chip('minutes', 'pace', 'Exam pace', T.tie === 'pace')}${chip('minutes', 'each', '1 minute each', T.tie === 'each')}${chip('minutes', 0, 'None', !r.minutes)}</div><p class="muted small">Exam pace is 60 minutes for 100 questions. The real limit isn't confirmed, so ask your advisor. Leaving a test stops its clock, and the result says for how long.</p>`)}
    ${r.each ? group('Show answers', `<div class="chips">${chip('each', '', 'At the end', !r.each)}${chip('each', '1', 'After each question', r.each)}</div>`) : ''}
    ${sources.length ? group('Just one exam', `<select id="tsrc" aria-label="Just one exam"><option value="">All my exams</option>${sources.map(s => `<option value="${esc(s.id)}" ${r.source === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`) : ''}
    ${group('Topics', `<div class="chips">${mixes().map(([k, l]) => chip('mix', k, l, r.mix === k)).join('')}</div>
      <details class="fold" data-fold="topicsOpen" ${T.topicsOpen ? 'open' : ''}><summary>Set Each Topic</summary><div class="tset">${topics.map(t => `<div><span>${esc(topicName(t))}<small>${have.get(t) || 0} available</small></span>${num('topic', t, plan[t] || 0, topicName(t))}</div>`).join('')}</div></details>`)}
    <details class="fold" data-fold="see" ${T.see ? 'open' : ''}><summary>See, swap or add questions${r.picked.length ? `<small>${r.picked.length} chosen by you</small>` : ''}</summary><div id="seen"></div></details>
    <p class="note" id="tshort" hidden></p>
    <div class="gobar" id="tgo"></div>`;
    bindShelf();
    all('#maker .chip[data-f]').forEach(b => b.onclick = () => { tap(b.dataset.f, b.dataset.v); draft(); draw(); all('#maker .chip').find(x => x.dataset.f === b.dataset.f && x.dataset.v === b.dataset.v)?.focus({ preventScroll: true }); });
    all('#maker [data-num]').forEach(i => {
      let split0 = null;
      i.onfocus = () => { split0 = { ...T.r.split }; i.select(); };
      i.oninput = () => { if (i.value !== '') type(i, +i.value, split0); };
      i.onblur = () => patch(); // an emptied box gets its number back
      i.parentElement.querySelectorAll('[data-by]').forEach(b => b.onclick = () => { type(i, (+i.value || 0) + +b.dataset.by * (i.dataset.num === 'minutes' ? 5 : 1), { ...T.r.split }); patch(); });
    });
    all('#maker [data-fold]').forEach(d => d.ontoggle = () => { T[d.dataset.fold] = d.open; if (d.dataset.fold === 'see') drawSeen(); });
    const src = $('#tsrc'); if (src) src.onchange = () => {
      r.source = src.value;
      // One exam on its own usually means the whole thing, as it was.
      if (r.source) { r.mix = 'any'; r.topics = null; setN(pool(r).length || r.n); } else setN(100);
      draft(); draw(); $('#tsrc').focus({ preventScroll: true });
    };
    const fr = $('#fresh'); if (fr) fr.onclick = () => { load({ ...lastRecipe(), picked: [], without: [], each: false }); draw(); scrollTo(0, 0); };
    const way = $('[data-way="practice"]'); if (way) way.onclick = () => app.shareSet(share());
    patch(); drawSeen();
  }
  function tap(f, v) {
    const r = T.r;
    if (f === 'n') setN(+v);
    else if (f === 'mix') { if (v === 'custom') return; r.mix = v; r.topics = null; }
    else if (f === 'diff') setDiff(v);
    else if (f === 'minutes') { T.tie = v === '0' ? null : v; r.minutes = 0; setN(r.n); }
    else if (f === 'mode') r.mode = v;
    else if (f === 'each') r.each = !!v;
    else if (f === 'exam') r.exam = !v ? [] : r.exam.includes(v) ? r.exam.filter(x => x !== v) : [...r.exam, v];
  }
  // Typing changes the numbers in place, so the box being typed in and a button about to be tapped both stay put.
  function type(i, v, split0) {
    const r = T.r, f = i.dataset.num;
    if (f === 'n') setN(v);
    else if (f === 'topic') setTopic(i.dataset.k, v);
    else if (f === 'split') { r.split = resplit(split0, i.dataset.k, Math.max(0, Math.round(v)), r.n); r.diff = 'custom'; T.splitBase = r.split; }
    else { r.minutes = Math.max(0, Math.min(600, Math.round(v))); T.tie = tieOf(r); }
    draft(); patch(); if (T.see) drawSeen();
  }
  function patch() {
    const r = T.r, plan = topicPlan(app.questions(), app.sessions(), r) || {}, len = T.queue.length;
    const now = i => ({ n: r.n, minutes: r.minutes, topic: plan[i.dataset.k] || 0, split: r.split?.[i.dataset.k] })[i.dataset.num];
    all('#maker [data-num]').forEach(i => { if (i !== document.activeElement) i.value = now(i); });
    const on = { n: v => r.n === +v, mix: v => r.mix === v, diff: v => v ? !!r.split?.[v] : !r.split, minutes: v => v === '0' ? !r.minutes : T.tie === v };
    all('#maker .chip').forEach(b => { const t = on[b.dataset.f]; if (t) b.setAttribute('aria-pressed', !!t(b.dataset.v)); });
    const gap = r.n - len, sh = $('#tshort'), named = T.short.filter(x => x.ia).sort((a, b) => b.by - a.by);
    sh.hidden = gap <= 0;
    sh.textContent = gap <= 0 ? '' : `Only ${len} of ${r.n} fit these choices.${named.length ? ` Not enough in ${named.slice(0, 4).map(x => `${topicName(x.ia)} (${x.by} short)`).join(', ')}${named.length > 4 ? ` and ${named.length - 4} more` : ''}.` : ''}`;
    const bar = $('#tgo'), mins = r.minutes ? `, ${many(r.minutes, 'minute')}` : '';
    if (T.naming) {
      if (!$('#tname')) {
        bar.innerHTML = `<input id="tname" maxlength="80" aria-label="Name this test" value="${esc(T.name || autoName())}"><button class="btn primary" id="keep">Save</button>`;
        $('#keep').onclick = keep; $('#tname').onkeydown = e => { if (e.key === 'Enter') keep(); if (e.key === 'Escape') { T.naming = false; patch(); } }; $('#tname').select();
      }
      return;
    }
    if (!$('#tstart')) {
      bar.innerHTML = '<span aria-live="polite"></span><button class="btn" id="tsave">Save</button><button class="btn primary" id="tstart">Start Test</button>';
      $('#tsave').onclick = () => { T.naming = true; bar.innerHTML = ''; patch(); };
      $('#tstart').onclick = () => { remember(); start({ queue: T.queue, r: T.r, name: T.name || autoName(), testId: T.id }); };
    }
    bar.querySelector('span').textContent = len ? many(len, 'question') + mins : 'Nothing matches';
    $('#tstart').disabled = $('#tsave').disabled = !len;
  }
  const remember = () => { const { picked, without, ...r } = T.r; if (S.me.remember || S.me.guest) localStorage.setItem('study-test', JSON.stringify({ ...r, v: 2 })); };
  function keep() {
    const now = Date.now(), old = T.id && S.meta[T.id], name = $('#tname').value.trim() || autoName();
    const doc = { id: T.id || 'test_' + now.toString(36) + Math.random().toString(36).slice(2, 6), kind: 'test', name, r: structuredClone(T.r), queue: [...T.queue], createdAt: old ? old.createdAt : now, updatedAt: now };
    S.meta[doc.id] = doc; app.saveMeta(doc); remember();
    load({ ...lastRecipe(), picked: [], without: [], each: false }); draw(); scrollTo(0, 0); toast('Saved.');
  }

  // The questions this test would ask, each with a way to change it.
  function drawSeen() {
    const box = $('#seen'); if (!box || !T.see) return;
    const r = T.r, mine = new Set(r.picked), order = [...T.queue].sort((a, b) => mine.has(b) - mine.has(a));
    box.innerHTML = `
      <div class="row"><input id="tfind" type="search" placeholder="Search to add a question" aria-label="Search to add a question" value="${esc(T.find)}"></div>
      <ul class="picks" id="found"></ul>
      <p class="row"><button class="link" id="again">Shuffle Again</button>${r.picked.length || r.without.length ? '<button class="link" id="undo">Undo My Changes</button>' : ''}</p>
      <ol class="picks">${order.map(id => row(S.questions.get(id), `<button class="link" data-swap="${esc(id)}">Swap</button><button class="link" data-drop="${esc(id)}">Remove</button>`, mine.has(id))).join('')}</ol>`;
    const redo = () => { const y = scrollY; patch(); drawSeen(); scrollTo(0, y); };
    const grow = (id, by) => { r.n = Math.max(1, r.n + by); if (r.mix === 'custom') { const t = S.questions.get(id).ia || NO_TOPIC; r.topics = { ...r.topics, [t]: Math.max(0, (r.topics[t] || 0) + by) }; T.base = r.topics; } if (r.split) { const d = difficulty(S.questions.get(id), app.ratings()); if (d) r.split = { ...r.split, [d]: Math.max(0, r.split[d] + by) }; T.splitBase = r.split; } };
    const out = id => { r.without = [...new Set([...r.without, id])]; r.picked = r.picked.filter(x => x !== id); };
    $('#again').onclick = () => { T.seed = Date.now(); draft(); redo(); };
    const un = $('#undo'); if (un) un.onclick = () => { r.picked = []; r.without = []; draft(); draw(); };
    box.querySelectorAll('[data-swap]').forEach(b => b.onclick = () => {
      const id = b.dataset.swap, q = swapFor(app.questions(), app.sessions(), r, T.queue, id, { ratings: app.ratings(), not: r.without });
      if (!q) { toast('No other question fits these choices.', true); return; }
      out(id); r.picked.push(q.id); T.queue[T.queue.indexOf(id)] = q.id; redo(); toast('Swapped for another one.');
    });
    box.querySelectorAll('[data-drop]').forEach(b => b.onclick = () => { const id = b.dataset.drop; if (T.queue.length < 2) return; out(id); T.queue = T.queue.filter(x => x !== id); grow(id, -1); redo(); });
    let t; $('#tfind').oninput = e => { clearTimeout(t); t = setTimeout(() => { T.find = e.target.value; found(); }, 150); };
    const found = () => {
      const words = normText(T.find).split(' ').filter(Boolean), has = new Set(T.queue.map(id => S.questions.get(id)?.familyId));
      const hits = words.length ? app.questions().filter(q => scorable(q) && !has.has(q.familyId) && (h => words.every(w => h.includes(w)))(normText(q.stem + ' ' + q.choices.map(c => c.text).join(' ')))) : [];
      $('#found').innerHTML = !words.length ? '' : hits.length ? hits.slice(0, 8).map(q => row(q, `<button class="link" data-add="${esc(q.id)}">Add</button>`)).join('') + (hits.length > 8 ? `<li class="muted small">${hits.length - 8} more. Add a word to narrow it down.</li>` : '') : '<li class="muted">No questions match.</li>';
      all('[data-add]').forEach(b => b.onclick = () => { if (T.queue.length >= MAX) { toast(`A test can have up to ${MAX} questions.`, true); return; } const id = b.dataset.add; r.without = r.without.filter(x => x !== id); r.picked.push(id); T.queue.push(id); grow(id, 1); redo(); });
    };
    found();
  }
  const row = (q, buttons, mine) => q ? `<li><p>${esc(q.stem)}<small>${[mine && 'Chosen by you', q.ia || NO_AREA, DIFF[difficulty(q, app.ratings()) || 'none']].filter(Boolean).map(esc).join(', ')}</small></p><span>${buttons}</span></li>` : '';

  // Unfinished, saved and past tests, above the maker.
  function shelf() {
    const ids = new Set(saved().map(t => t.id)), open = waiting(), old = past().filter(s => !ids.has(s.testId)).slice(0, 10), mine = saved();
    const tries = id => past().filter(s => s.testId === id).map(s => scoreOf(s).pct);
    const about = t => { const p = tries(t.id); return [many(t.queue.filter(id => S.questions.has(id)).length, 'question'), t.r.minutes && `${t.r.minutes} min`, p.length && `last ${p[0]}%`, p.length > 1 && `best ${Math.max(...p)}%`].filter(Boolean).join(', '); };
    return `${open.map(s => `<div class="test now"><div><b>${esc(s.label)}</b><span>${Object.values(s.marks).filter(m => m.choice).length} of ${s.queue.length} answered${s.limit ? `, ${clock(s.limit - (s.used || 0))} left` : ''}</span></div><p><button class="btn small primary" data-resume="${esc(s.id)}">Resume</button><button class="link" data-end="${esc(s.id)}">Hand In</button></p></div>`).join('')}
    ${mine.length ? `<details class="fold" open><summary>Saved Tests<small>${mine.length}</small></summary>${mine.map(t => `<div class="test"><div><b>${esc(t.name)}</b><span>${about(t)}</span></div><p><button class="btn small" data-same="${esc(t.id)}">Start</button><button class="link" data-new="${esc(t.id)}">New Questions</button><button class="link" data-edit="${esc(t.id)}">Edit</button><button class="link" data-del="${esc(t.id)}">Delete</button></p></div>`).join('')}</details>` : ''}
    ${old.length ? `<details class="fold"><summary>Past Tests<small>${old.length}</small></summary>${old.map(s => `<div class="test"><div><b>${esc(s.label)}</b><span>${app.fmtDate(s.endedAt)}, ${scoreOf(s).k} of ${scoreOf(s).of} right</span></div><p><button class="link" data-look="${esc(s.id)}">See Results</button></p></div>`).join('')}</details>` : ''}`;
  }
  // The real thing in one tap: as many questions as the exam has, its topic mix and its clock. Questions not seen yet come first.
  const MOCK = 'Mock exam', mock = () => ({ ...BLANK, mix: app.level(), n: COMPETITION.examItems, minutes: paceFor(COMPETITION.examItems) });
  const mockQueue = () => buildTest(app.questions(), app.sessions(), mock(), { ratings: app.ratings() }).queue;
  function mockRow() {
    const n = mockQueue().length; if (n < 50) return '';
    return `<div class="test now mock"><div><b>${MOCK}</b><span>${many(n, 'question')} in the ${esc(levelName(app.level()))} topic mix, ${many(paceFor(n), 'minute')}</span></div><p><button class="btn small primary" id="mock">Start</button></p></div>`;
  }
  // Whole past exams for one level, with the ones to take next on top. Each can be taken in full, or as a shorter test in its topic mix.
  let lv = null, more = false;
  function exams() {
    lv ||= app.level(); const list = examsAt([...S.sources.values()], app.questions(), app.sessions(), lv), first = pickExams(list), rest = list.filter(e => !first.includes(e));
    if (!examsAt([...S.sources.values()], app.questions(), app.sessions(), app.level()).length && !list.length) return '';
    const line = e => `<div class="test"><div><b>${esc(e.name)}</b><span>${e.best === null ? e.fresh === e.n ? 'All new to you' : `${e.fresh} of ${e.n} new to you` : `Taken, best ${e.best}%`}</span></div><p><button class="btn small${e === first[0] ? ' primary' : ''}" data-exam="${esc(e.id)}" data-n="${e.n}">Full, ${paceFor(e.n)} Min</button><button class="btn small" data-exam="${esc(e.id)}" data-n="50">50</button><button class="btn small" data-exam="${esc(e.id)}" data-n="25">25</button></p></div>`;
    return `<section class="exams"><h2>Recommended Exams</h2><div class="chips" role="group" aria-label="Exam Level">${Object.keys(BLUEPRINTS[ACTIVE_BLUEPRINT].levels).map(l => `<button type="button" class="chip" data-lv="${l}" aria-pressed="${l === lv}">${levelName(l)}</button>`).join('')}</div>
      ${lv === app.level() ? mockRow() : ''}${first.map(line).join('') || '<p class="muted">No exams at this level yet.</p>'}${rest.length ? `<details class="fold" id="moreex" ${more ? 'open' : ''}><summary>More ${esc(levelName(lv))} Exams<small>${rest.length}</small></summary>${rest.map(line).join('')}</details>` : ''}</section>`;
  }
  function takeExam(id, n) {
    const src = S.sources.get(id), base = { ...BLANK, source: id, n, minutes: paceFor(n) }, make = r => buildTest(app.questions(), app.sessions(), r, { ratings: app.ratings() }).queue;
    let r = { ...base, mix: 'any' }, queue = [];
    if (n <= 50) { r = { ...base, mix: lv }; queue = make(r); if (queue.length < n) r = { ...base, mix: 'any' }; } // the level's topic mix, if this exam has enough of each
    if (queue.length < n) queue = make(r);
    start({ queue, r: { ...r, n: queue.length, minutes: paceFor(queue.length) }, name: n <= 50 ? `${src.name}, ${queue.length} questions` : src.name });
  }
  const friendRow = () => '<div class="test"><div><b>Challenge a Friend</b><span>Ten questions, the same for both of you</span></div><p><a class="btn small" href="#challenge">Open</a></p></div>';
  function bindShelf() {
    if ($('#mock')) $('#mock').onclick = () => { const queue = mockQueue(); start({ queue, r: { ...mock(), n: queue.length, minutes: paceFor(queue.length) }, name: MOCK }); };
    all('#maker [data-lv]').forEach(b => b.onclick = () => { lv = b.dataset.lv; draw(); all('#maker [data-lv]').find(x => x.dataset.lv === lv)?.focus({ preventScroll: true }); });
    all('#maker [data-exam]').forEach(b => b.onclick = () => takeExam(b.dataset.exam, +b.dataset.n));
    if ($('#moreex')) $('#moreex').ontoggle = () => { more = $('#moreex').open; };
    const on = (k, fn) => all(`#maker [data-${k}]`).forEach(b => b.onclick = () => fn(b.dataset[k], b));
    on('resume', id => resume(id));
    if ($('#examday')) $('#examday').onclick = () => { const queue = mockQueue(); start({ queue, r: { ...mock(), n: queue.length, minutes: paceFor(queue.length), strict: true }, name: 'Exam day' }); };
    on('end', (id, b) => { if (app.confirmInline(b, 'Tap again to hand it in')) { const s = S.sessions.get(id); S.practice = { session: s }; handIn(); } });
    on('same', id => { const t = S.meta[id]; start({ queue: t.queue, r: t.r, name: t.name, testId: id }); });
    on('new', id => { const t = S.meta[id]; again(t.r, t.name, id, t.queue); });
    on('edit', id => { const t = S.meta[id]; load(t.r, { id, name: t.name }); T.queue = t.queue.filter(x => S.questions.has(x)); draw(); scrollTo(0, 0); });
    on('del', (id, b) => { if (app.confirmInline(b, 'Tap again to delete')) { delete S.meta[id]; S.store.del('meta', id).catch(e => toast('Not deleted: ' + (e.message || e.code), true)); draw(); } });
    on('look', id => { S.practice = { session: S.sessions.get(id), showSummary: true }; app.go('#practice'); });
  }

  // -------------------------------------------------------------------------
  // Taking
  // -------------------------------------------------------------------------
  function start({ queue, r, name, testId }) {
    queue = queue.filter(id => scorable(S.questions.get(id)));
    if (!queue.length) { toast('None of those questions are here any more.', true); return; }
    const s = { id: 's_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), mode: 'test', label: name, recipe: structuredClone(r), ...(testId && { testId }), n: queue.length, queue: [...queue], idx: 0, items: [], ...(!r.each && { marks: {} }), limit: r.minutes * 60000, used: 0, startedAt: Date.now(), endedAt: null };
    app.leaveSet();
    S.sessions.set(s.id, s); app.saveSession(s); T = null;
    resume(s.id);
  }
  // The same recipe with other questions, using ones from the last version only if there aren't enough.
  function again(r, name, testId, before) {
    const opt = { ratings: app.ratings() }, fresh = { ...r, without: [...(r.without || []), ...before.filter(id => !(r.picked || []).includes(id))] };
    const a = buildTest(app.questions(), app.sessions(), fresh, opt).queue, b = a.length < Math.min(r.n, before.length) ? buildTest(app.questions(), app.sessions(), r, opt).queue : a;
    if (b !== a) toast('Not enough new questions, so some may repeat.');
    start({ queue: b, r, name, testId });
  }
  function resume(id) {
    const s = S.sessions.get(id); app.leaveSet(); delete s.paused; if (!s.marks) s.idx = resumeAt(s);
    S.practice = { session: s, revealed: false, picked: null, conf: null, t0: Date.now() }; S.mixing = false;
    app.go('#practice');
  }
  // Time spent on the question that is open.
  function spend(P) { const id = P.session.queue[P.session.idx], m = P.session.marks[id]; if (m) m.ms = (m.ms || 0) + Date.now() - P.t0; P.t0 = Date.now(); }
  function goTo(i) { const P = S.practice; spend(P); P.check = false; P.session.idx = Math.max(0, Math.min(P.session.queue.length - 1, i)); app.saveSession(P.session); take(); app.toStem(); }
  function pick(key) {
    const P = S.practice, s = P.session, id = s.queue[s.idx], m = s.marks[id] || {}; if (P.check) return;
    app.cross(s, id, key, false);
    s.marks[id] = { ...markAnswer(m, key), ms: (m.ms || 0) + Date.now() - P.t0 }; P.t0 = Date.now();
    app.saveSession(s); take(); document.querySelector('.choice.picked')?.focus({ preventScroll: true });
  }
  const clockHTML = s => s.limit ? `<span class="clock" id="clock" role="timer">${clock(s.limit - Math.max(s.used || 0, clockWas(s)))}</span>` : '';

  function take() {
    const P = S.practice, s = P.session;
    s.queue = s.queue.filter(id => S.questions.has(id)); // removed since the test was made
    if (!s.queue.length) return handIn();
    s.idx = Math.max(0, Math.min(s.idx, s.queue.length - 1));
    const id = s.queue[s.idx], q = S.questions.get(id), last = s.idx + 1 === s.queue.length;
    const blank = s.queue.filter(x => !s.marks[x]?.choice).length, flagged = s.queue.filter(x => S.questions.get(x).flagged).length;
    document.body.classList.add('studying');
    const nums = s.queue.map((x, i) => { const now = i === s.idx && !P.check, done = !!s.marks[x]?.choice, fl = S.questions.get(x).flagged; return `<li class="${now ? 'c' : ''} ${done ? 'a' : ''}"><button data-go="${i}" ${now ? 'aria-current="true"' : ''} aria-label="Question ${i + 1}${done ? ', answered' : ', blank'}${fl ? ', flagged' : ''}">${i + 1}${fl ? ICON.flag : ''}</button></li>`; }).join('');
    const at = `${s.idx + 1} of ${s.queue.length}`;
    main.innerHTML = `
    <section class="study taking ${S.hideNums ? 'shut' : ''}">
      ${app.numsPanel(nums, 'Questions in this test', P.check ? '' : '<button class="btn small" id="done">Finish Test</button>')}
      <div class="q">
        <div class="qhead">${s.recipe.strict ? '<span class="muted small">Exam day</span>' : '<button id="quit">Exit</button>'}${app.countBtn(at)}${clockHTML(s)}${P.check ? '' : `<span class="qacts">${REPORT_BTN}<button class="flag" id="flag" aria-pressed="${!!q.flagged}">${ICON.flag}${q.flagged ? 'Flagged' : 'Flag'}</button></span>`}</div>
        ${P.check ? `<h1 class="check" tabindex="-1">Hand It In?</h1><p class="lead">${[blank ? `${many(blank, 'question')} ${blank === 1 ? 'is' : 'are'} blank` : 'Every question is answered', flagged ? `${flagged} ${flagged === 1 ? 'is' : 'are'} flagged` : ''].filter(Boolean).join(', and ')}.</p>
        <div class="act"><button class="guess" id="back">Keep Working</button>${blank ? '<button class="guess" id="first">Go to the First Blank</button>' : ''}<button class="btn primary" id="hand">Hand In</button></div>` : `
        ${app.keyNote(q)}<h1 class="stem" tabindex="-1">${esc(q.stem)}</h1>
        <div class="choices">${shownChoices(q, s.id).map((c, i) => { const on = s.marks[id]?.choice === c.key; const off = app.crossed(s, id).includes(c.key); return `<div class="opt1"><button class="choice ${on ? 'picked' : ''}${off ? ' off' : ''}" data-k="${esc(c.key)}" aria-pressed="${on}">${app.letter(i)}<span>${esc(c.text)}</span></button>${app.outBtn(c, off)}</div>`; }).join('')}</div>
        <div class="act">${s.idx ? '<button class="guess" id="back">Back</button>' : ''}<button class="btn primary" id="next">${last ? 'Finish' : 'Next'}</button></div>`}
      </div>
    </section>`;
    const on = (sel, fn) => { const b = $(sel); if (b) b.onclick = fn; };
    const wrapUp = () => { spend(P); if (!blank && !flagged && last) return handIn(); P.check = true; S.showNums = false; app.saveSession(s); take(); app.toStem(); };
    all('.choice').forEach(b => b.onclick = () => pick(b.dataset.k));
    // Crossing out the picked answer takes the pick back too.
    all('[data-out]').forEach(b => b.onclick = () => {
      const k = b.dataset.out, off = !app.crossed(s, id).includes(k), m = s.marks[id];
      app.cross(s, id, k, off); if (off && m?.choice === k) { s.marks[id] = markAnswer(m, ''); app.saveSession(s); }
      take(); all('[data-out]').find(x => x.dataset.out === k)?.focus({ preventScroll: true });
    });
    all('[data-go]').forEach(b => b.onclick = () => { S.showNums = false; goTo(+b.dataset.go); });
    on('#next', () => last ? wrapUp() : goTo(s.idx + 1)); on('#done', wrapUp);
    on('#back', () => P.check ? goTo(s.idx) : goTo(s.idx - 1)); on('#first', () => goTo(s.queue.findIndex(x => !s.marks[x]?.choice))); on('#hand', handIn);
    // Leaving stops the clock. The test waits on the Test page and on Home.
    on('#quit', () => { spend(P); app.saveSession(s); S.practice = null; app.go('#mock-tests'); });
    app.bindNums();
    on('#report', () => app.report(q.id, q.stem));
    on('#flag', () => { app.editQ(q, { flagged: !q.flagged }); take(); $('#flag').focus({ preventScroll: true }); });
  }
  function handIn(note) {
    const P = S.practice, s = P.session;
    gradeTest(s, app.questions()); P.showSummary = true;
    document.body.classList.remove('studying'); app.saveSession(s); app.go('#practice'); scrollTo(0, 0);
    if (typeof note === 'string') toast(note);
  }

  // The clock only runs while the test is on screen, so a locked phone or a closed tab doesn't use up time.
  // Answers save the time used too; this device also notes it every second, so a reload doesn't hand any back.
  const clockWas = s => { try { const [id, used] = JSON.parse(localStorage.getItem('study-clock')); return id === s.id ? +used || 0 : 0; } catch (e) { return 0; } };
  let last = Date.now();
  const running = () => { const P = S.practice; return S.loaded && P && P.session.recipe && !P.session.endedAt && !P.showSummary && location.hash === '#practice' && document.visibilityState === 'visible' ? P.session : null; };
  setInterval(() => {
    const now = Date.now(), gone = Math.min(now - last, 5000), s = running(); last = now;
    if (!s) return;
    s.used = Math.max(s.used || 0, clockWas(s)) + gone;
    if (S.me.remember || S.me.guest) localStorage.setItem('study-clock', JSON.stringify([s.id, s.used]));
    if (!s.limit) return;
    const left = s.limit - s.used, el = $('#clock');
    if (left <= 0) { if (s.marks) { spend(S.practice); handIn("Time's up."); } else { app.finish(); toast("Time's up."); } return; }
    if (el) { el.textContent = clock(left); el.classList.toggle('low', left < 5 * 60000 && left < s.limit / 4); }
  }, 1000);
  document.addEventListener('visibilitychange', () => { const P = S.practice; if (P?.session?.recipe && !P.session.endedAt) { if (document.visibilityState === 'hidden') { if (P.session.marks) spend(P); app.saveSession(P.session); } else P.t0 = Date.now(); } });

  // -------------------------------------------------------------------------
  // Results
  // -------------------------------------------------------------------------
  function results(s) {
    app.note(); // a test counts toward today's number
    const { k, of, pct, out } = scoreOf(s), got = new Map(s.items.map(i => [i.qid, i])), qs = s.queue.map(id => S.questions.get(id)).filter(Boolean);
    const seen = s.marks ? qs : qs.filter(q => got.has(q.id)), at = s.limit && s.marks ? timeAway(s) : 0, missed = seen.filter(q => !got.get(q.id)?.correct), right = seen.filter(q => got.get(q.id)?.correct), blank = seen.filter(q => !got.get(q.id)?.choice).length;
    const table = key => { const m = new Map(); for (const q of seen) { if (!app.counts(q.id)) continue; const n = key(q), r = m.get(n) || [0, 0]; r[1]++; if (got.get(q.id)?.correct) r[0]++; m.set(n, r); } return m; };
    const bars = rows => `<div class="bars">${rows.map(([n, [c, t]]) => `<div class="brow"><span>${esc(n)}</span><span class="track"><i style="width:${c / t * 100}%"></i></span><b>${c}/${t}</b></div>`).join('')}</div>`;
    const topics = [...table(q => q.ia || NO_AREA)].sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1] || b[1][1] - a[1][1]);
    const byDiff = table(q => DIFF[difficulty(q, app.ratings()) || 'none']), diffs = [...DIFFICULTIES, 'none'].map(d => DIFF[d]).filter(d => byDiff.has(d)).map(d => [d, byDiff.get(d)]);
    const item = q => { const i = got.get(q.id)?.choice ? got.get(q.id) : null; return `<li>${esc(q.stem)}<br>${i && !i.correct ? `<span class="small yours">You chose: ${esc(choiceText(q, i.choice))}</span><br>` : !i ? '<span class="muted small">Left blank</span><br>' : ''}<span class="small key">Answer: ${esc(choiceText(q, q.answer))}</span>${q.answerStatus === 'claude' ? '<span class="muted small"> (unofficial answer)</span>' : ''}${q.explanation ? `<details><summary>Why</summary><p>${esc(q.explanation)}</p></details>` : ''}</li>`; };
    const mins = Math.round((s.used || 0) / 60000), early = !s.marks && s.items.length < s.queue.length && !(s.limit && s.used >= s.limit);
    const isSaved = s.testId && S.meta[s.testId];
    // The topic that cost the most, to work on next. Topics come sorted weakest first, so a tie takes the weaker one.
    const named = topics.filter(([n]) => n !== NO_AREA), weak = [...named].sort((a, b) => (b[1][1] - b[1][0]) - (a[1][1] - a[1][0]))[0];
    const best = named.length && named.at(-1)[1][0] ? named.at(-1)[0] : '';
    main.innerHTML = `
    <section class="band"><div class="wrap narrow">
      <h1>${k} of ${of} Right</h1>
      <p class="lead">${[`${pct}%`, mins ? `${many(mins, 'minute')}${s.limit ? ` of ${s.limit / 60000}` : ''}` : '', blank ? `${blank} left blank` : ''].filter(Boolean).join(', ')}</p>
      ${out ? `<p class="muted">${app.leftOut(out)}</p>` : ''}
      ${at >= 5000 ? `<p class="muted">The clock was stopped for ${at < 60000 ? many(Math.round(at / 1000), 'second') : at < 5400000 ? many(Math.round(at / 60000), 'minute') : at < 172800000 ? many(Math.round(at / 3600000), 'hour') : many(Math.round(at / 86400000), 'day')} while you were away from this test.</p>` : ''}
      <p class="row">${missed.length ? '<button class="btn primary" id="fix">Practice What You Missed</button>' : ''}${early ? '<button class="btn" id="more">Keep Going</button>' : ''}<button class="btn" id="same">Retake</button><button class="btn" id="other">New Questions</button>${isSaved ? '' : '<button class="btn" id="save">Save Test</button>'}<button class="btn" id="share">Share Score</button><a class="btn" href="#mock-tests" id="setdone">Done</a></p>
      ${weak && weak[1][0] < weak[1][1] ? `<div class="panel focus"><h2>Work on This Next</h2><p><b>${esc(weak[0])}</b>: you missed ${weak[1][1] - weak[1][0]} of ${weak[1][1]}.</p><p><button class="btn primary" id="drillweak">Drill ${esc(weak[0])}</button></p></div>` : ''}
      <h2>By Topic</h2>${bars(topics)}
      ${paceHTML(s)}
      ${diffs.length > 1 ? `<h2>By Difficulty</h2>${bars(diffs)}` : ''}
      ${missed.length ? `<h2>What You Missed</h2><ul class="missed">${missed.map(item).join('')}</ul>` : ''}
      ${right.length ? `<details class="fold"><summary>What You Got Right<small>${right.length}</small></summary><ul class="missed">${right.map(item).join('')}</ul></details>` : ''}
    </div></section>`;
    const on = (sel, fn) => { const b = $(sel); if (b) b.onclick = fn; };
    on('#fix', () => app.startSession({ mode: 'mixed', n: missed.length, only: new Set(missed.map(q => q.id)), label: 'Missed on a test' }));
    on('#drillweak', () => app.startSession({ mode: 'adaptive', n: 10, ia: [weak[0]] }));
    on('#share', () => shareScore({ right: k, of, name: s.label || 'Practice Test', best, site: location.host }, toast));
    on('#same', () => start({ queue: s.queue, r: s.recipe, name: s.label, testId: s.testId }));
    on('#other', () => again(s.recipe, s.label, s.testId, s.queue));
    on('#more', () => { s.endedAt = null; app.saveSession(s); resume(s.id); });
    on('#save', () => { const now = Date.now(), id = 'test_' + now.toString(36) + Math.random().toString(36).slice(2, 6); S.meta[id] = { id, kind: 'test', name: s.label, r: structuredClone(s.recipe), queue: [...s.queue], createdAt: now, updatedAt: now }; app.saveMeta(S.meta[id]); s.testId = id; app.saveSession(s); $('#save').remove(); toast('Saved to your tests.'); });
    on('#setdone', () => { S.practice = null; });
  }

  const long = ms => ms < 60000 ? many(Math.round(ms / 1000), 'second') : clock(ms);
  // What changing answers did, in one sentence.
  const said = r => { const n = r.helped + r.hurt + r.same; return `${n === 1 ? 'You changed 1 answer' : `You changed ${n} answers`}: ${[r.helped && `${r.helped} became right`, r.hurt && `${r.hurt} had been right`, r.same && `${r.same} ${r.same === 1 ? 'was' : 'were'} wrong either way`].filter(Boolean).join(', ')}.`; };
  function paceHTML(s) {
    const p = pacing(s), r = switches(s, S.questions), n = r.helped + r.hurt + r.same; if (!p && !n) return '';
    return `<h2>${p ? 'Pacing' : 'Changed answers'}</h2>${p ? `<p>You usually took ${long(p.usual)} a question.${p.rush ? ` You sped up at the end: ${long(p.rush.ms)} each on the last ${p.rush.n}, with ${p.rush.right} right.` : ''}</p>` : ''}${n ? `<p>${said(r)}</p>` : ''}
      ${p?.slow.length ? `<details class="fold"><summary>Slowest Questions<small>${p.slow.length}</small></summary><ul class="missed">${p.slow.map(i => `<li>${esc(S.questions.get(i.qid)?.stem || 'A question that was removed')}<br><span class="muted small">${clock(i.ms)}, ${i.correct ? 'right' : 'wrong'}</span></li>`).join('')}</ul></details>` : ''}`;
  }
  // The same over every test, for Progress, once there are enough to mean something.
  function switched() {
    const all = { helped: 0, hurt: 0, same: 0 }; for (const s of past()) { const r = switches(s, S.questions); for (const k in all) all[k] += r[k]; }
    if (all.helped + all.hurt < 5) return null;
    return ['Changing answers', 'On all your tests', `<p>${said(all)} ${all.helped > all.hurt ? 'Switching has helped you more often than it hurt.' : all.hurt > all.helped ? 'Your first answer was right more often, so only switch with a good reason.' : 'It has helped as often as it hurt.'}</p>`];
  }

  // Finished tests, oldest first, for the graph on Progress. Under ten questions a percentage is mostly luck.
  const scores = () => past().filter(s => scoreOf(s).of >= 10).slice(0, 12).reverse().map(s => ({ at: s.endedAt, ...scoreOf(s) }));

  return { adopt, view, scores, switched, spend, take, pick, results, tabs, resume, waiting, scoreOf, clockHTML };
}
