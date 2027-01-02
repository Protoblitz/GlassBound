// Chapters (#chapter): an advisor makes one and shares its link, students ask to join, and the advisor lets them in. The advisor then sees a
// summary of each person's practice. It is worked out in the student's own browser and sent by send(); answers and emails never are.
import { api } from './store.js';
import { COMPETITION, historyHere, localISO } from './model.js';

const WEEK = 7 * 864e5;
export const joinCode = () => { const c = new URLSearchParams(location.search).get('j') || ''; return /^[A-Za-z0-9_-]{12}$/.test(c) ? c : ''; };
// Who has answered today, right answers first, then the longer streak.
export const todays = (rows, day) => (rows || []).filter(r => r.daily?.day === day).sort((a, b) => b.daily.right - a.daily.right || b.daily.streak - a.daily.streak || a.name.localeCompare(b.name));
// Topics the whole chapter misses most: [{ ia, right, n, people }], for topics with enough answers to mean something.
export function weakest(people, least = 10) {
  const t = new Map(); for (const p of people) for (const [ia, right, n] of p.stats?.topics || []) if (n) { const x = t.get(ia) || { ia, right: 0, n: 0, people: 0 }; x.right += right; x.n += n; x.people++; t.set(ia, x); }
  return [...t.values()].filter(x => x.n >= least).sort((a, b) => a.right / a.n - b.right / b.n);
}

export function makeChapter(app) {
  const { S, $, main, esc, many, toast, confirmInline, editMeta } = app;
  const done = t => { const ia = new Map(app.scored().map(q => [q.id, q.ia])); return app.sessions().flatMap(s => s.items || []).filter(i => i.choice && i.at >= t.set && ia.get(i.qid) === t.ia).length; };
  const boardList = b => b?.length ? `<ul class="scores">${b.map(r => `<li${r.you ? ' class="you"' : ''}><b>${esc(r.name)}${r.you ? ' (you)' : ''}</b><span>${r.week} this week</span></li>`).join('')}</ul>` : '<p class="muted">Nobody has joined the leaderboard yet.</p>';
  let code = '', open = null, sort = 'name', sent = '', sentAt = 0;
  const here = () => location.hash === '#chapter', page = (html, wide) => { main.innerHTML = `<section class="band"><div class="wrap${wide ? '' : ' narrow'}">${html}</div></section>`; };
  const mark = d => { const on = d.role === 'member'; if (!!S.meta.settings.chapter !== on) { S.meta.settings.chapter = on; editMeta('settings', { chapter: on }); if (on) send(true); } return d; };
  const pct = (k, n) => n ? Math.round(k / n * 100) + '%' : '-', ago = t => { if (!t) return 'Not yet'; const d = Math.floor((Date.now() - t) / 864e5); return d < 1 ? 'Today' : d < 2 ? 'Yesterday' : `${d} days ago`; };
  const act = async (path, body, say) => { try { const d = mark(await api('POST', path, body || {})); if (say) toast(say); if (here()) draw(d); } catch (e) { toast(e.status === 0 ? 'Chapters need internet.' : e.message, true); } };

  function stats() {
    const st = app.stats(), tests = app.tests(), byId = new Map(app.scored().map(q => [q.id, q])), all = historyHere(app.sessions(), byId).filter(a => !a.blank), first = st.attempts.filter(a => a.firstForFamily);
    return { level: COMPETITION.level, answered: all.length, week: all.filter(a => a.at > Date.now() - WEEK).length, first: first.length, right: first.filter(a => a.correct).length, exams: tests.length, best: tests.length ? Math.max(...tests.map(t => t.pct)) : null,
      roleplays: Object.values(S.meta).filter(m => m?.kind === 'roleplay').length, daily: app.daily(), last: Math.max(0, ...all.map(a => a.at)), topics: st.rows.filter(r => r.firstN).map(r => [r.ia, r.firstK, r.firstN]) };
  }
  // Quiet, and at most every two minutes. Whatever is missed goes out next time.
  async function send(now) {
    if (!S.meta.settings?.chapter || S.me.guest || S.me.away || !now && Date.now() - sentAt < 120e3) return;
    const s = stats(), key = JSON.stringify(s); if (key === sent) return; sentAt = Date.now();
    try { await api('POST', '/chapter/stats', { stats: s }); sent = key; } catch (e) { /* offline */ }
  }

  // The leaderboard under today's question, once it has been answered.
  async function dailyBoard(slot) {
    const say = html => { slot.innerHTML = `<h2>Chapter Leaderboard</h2>${html}`; };
    if (S.me.guest) return say('<p class="muted"><a href="#signin">Sign in</a> and join a chapter to compare with friends.</p>');
    try {
      let d = mark(await api('GET', '/chapter'));
      if (d.role !== 'member' && d.role !== 'advisor') return say('<p class="muted"><a href="#chapter">Join a chapter</a> to compare with friends.</p>');
      if (d.onDaily) { await send(true); d = await api('GET', '/chapter'); }
      if (!slot.isConnected) return;
      const rows = todays(d.daily, localISO());
      say(`${rows.length ? `<ul class="scores">${rows.map(r => `<li${r.you ? ' class="you"' : ''}><b>${esc(r.name)}${r.you ? ' (you)' : ''}</b><span>${r.daily.right ? 'Right' : 'Missed'}, ${many(r.daily.streak, 'day')} streak</span></li>`).join('')}</ul>` : '<p class="muted">Nobody on the board has answered yet today.</p>'}
        ${d.role === 'member' ? `<label class="switch"><span><b>Show Me on It</b><small>Members see your username, whether you got it right and your daily streak</small></span><input type="checkbox" role="switch" id="ondaily" ${d.onDaily ? 'checked' : ''}></label>` : ''}`);
      const box = slot.querySelector('#ondaily');
      if (box) box.onchange = async () => { try { await api('POST', '/chapter/daily', { on: box.checked }); await dailyBoard(slot); } catch (e) { toast(e.message, true); } };
    } catch (e) { say('<p class="muted">The leaderboard needs internet.</p>'); }
  }
  async function view() {
    page('<p class="muted">Loading…</p>');
    try {
      const d = mark(await api('GET', '/chapter')); if (!here()) return;
      if (code && !d.role) { const c = code, look = await api('GET', '/chapter/look?j=' + c); if (here()) join(look, c); return; }
      if (code) { code = ''; toast("You're already in a chapter."); } draw(d);
    } catch (e) { if (!here()) return; const was = code; if (e.status === 404) code = ''; page(`<h1>Chapter</h1><p class="note bad">${esc(e.status === 0 ? 'Chapters need internet.' : e.message)}</p><p><button class="btn" id="again">${was && e.status === 404 ? 'Continue' : 'Try Again'}</button></p>`); $('#again').onclick = view; }
  }
  const name = (id, label, max, v = '') => `<label class="lbl">${label}<input type="text" id="${id}" maxlength="${max}" value="${esc(v)}"></label>`;
  const val = (id, say) => { const v = $('#' + id).value.replace(/\s+/g, ' ').trim(); if (!v) { toast(say, true); $('#' + id).focus(); } return v; };
  const SHARED = 'They see your name, how much you practice, your scores by topic, and how many exams and roleplays you finished. They never see your answers, notes or email.';
  function join(look, c) {
    page(`<h1>Join ${esc(look.name)}</h1><p class="lead">${esc(look.advisor)} runs this chapter and has to let you in.</p><p>${SHARED} You can leave at any time.</p>
      ${name('mine', 'Your name, as your advisor knows it', 40, S.meta.settings.nick || '')}<p class="row"><button class="btn primary" id="ask">Ask to Join</button><button class="btn" id="nope">Not Now</button></p>`);
    $('#ask').onclick = () => { const n = val('mine', 'Type your name first'); if (n) { code = ''; act('/chapter/join', { code: c, name: n }, 'Asked. Your advisor has to let you in.'); } };
    $('#nope').onclick = () => { code = ''; location.hash = '#home'; };
  }
  function draw(d) { d.role === 'advisor' ? advisor(d) : d.role ? member(d) : none(); }
  function none() {
    page(`<h1>Chapter</h1><p class="lead">See how your whole chapter is doing, and what to teach next.</p>
      <h2>Students</h2><p>Ask your advisor for the chapter's link and open it here.</p>
      <h2>Advisors and Officers</h2><p>Make a chapter, then share its link. You choose who gets in.</p>
      ${name('cname', 'Chapter name', 60)}${name('aname', 'Your name, as students know you', 40, S.meta.settings.nick || '')}<p><button class="btn primary" id="make">Make a Chapter</button></p>`);
    $('#make').onclick = () => { const n = val('cname', 'Type a chapter name first'), a = n && val('aname', 'Type your name first'); if (n && a) act('/chapter', { name: n, advisor: a }); };
  }
  function member(d) {
    page(`<h1>${esc(d.name)}</h1>${d.role === 'waiting' ? `<p class="lead">Waiting for ${esc(d.advisor)} to let you in.</p>` : `<p class="lead">Run by ${esc(d.advisor)}.</p><dl class="props"><div><dt>Members</dt><dd>${d.size}</dd></div><div><dt>This Week</dt><dd>${d.week.toLocaleString()} questions answered together</dd></div></dl>`}
      ${d.role === 'waiting' ? '' : `${d.task ? `<h2>Assignment</h2><p>${d.task.n} ${esc(d.task.ia)} questions by ${esc(d.task.due)}. You've done ${Math.min(done(d.task), d.task.n)}.</p><p><button class="btn small" id="dotask">Practice It</button></p>` : ''}
      <h2>Leaderboard</h2>${boardList(d.board)}<label class="switch"><span><b>Show Me on It</b><small>Members see your username and questions this week</small></span><input type="checkbox" role="switch" id="onboard" ${d.onBoard ? 'checked' : ''}></label>`}
      <h2>What ${esc(d.advisor)} Sees</h2><p>${SHARED} You're listed as <b>${esc(d.mine)}</b>.</p><p><button class="btn danger" id="leave">${d.role === 'waiting' ? 'Cancel' : 'Leave this chapter'}</button></p>`);
    if ($('#onboard')) $('#onboard').onchange = e => act('/chapter/board', { on: e.target.checked }, 'Saved.');
    if ($('#dotask')) $('#dotask').onclick = () => app.practice(d.task.ia);
    $('#leave').onclick = () => { if (d.role === 'waiting' || confirmInline($('#leave'), 'Click again to leave')) act('/chapter/leave', {}, d.role === 'waiting' ? 'Canceled.' : 'You left the chapter.'); };
  }
  function advisor(d) {
    const link = `${location.origin}/?j=${d.code}`, P = d.people, on = P.filter(p => p.stats), sum = k => on.reduce((n, p) => n + p.stats[k], 0), weak = weakest(P).slice(0, 5), active = on.filter(p => p.stats.week).length;
    const by = { name: (a, b) => a.name.localeCompare(b.name), week: (a, b) => (b.stats?.week || 0) - (a.stats?.week || 0), score: (a, b) => (b.stats?.first ? b.stats.right / b.stats.first : -1) - (a.stats?.first ? a.stats.right / a.stats.first : -1), quiet: (a, b) => (a.stats?.last || 0) - (b.stats?.last || 0) };
    const worst = p => weakest([p], 5)[0];
    page(`<h1>${esc(d.name)}</h1>
      ${d.waiting.length ? `<section class="ask3"><h2>${many(d.waiting.length, 'person').replace('persons', 'people')} Waiting</h2><ul class="asks">${d.waiting.map(w => `<li class="two"><b>${esc(w.name)}</b><span><button class="btn small primary" data-in="${w.id}">Let In</button> <button class="btn small" data-out="${w.id}">No</button></span></li>`).join('')}</ul></section>` : ''}
      <dl class="props"><div><dt>Members</dt><dd>${P.length}</dd></div><div><dt>Active This Week</dt><dd>${active} of ${P.length}</dd></div><div><dt>Answered This Week</dt><dd>${sum('week').toLocaleString()}</dd></div><div><dt>Right First Try</dt><dd>${pct(sum('right'), sum('first'))}</dd></div></dl>
      <p class="row"><button class="btn${P.length ? '' : ' primary'}" id="copy">Copy Invite Link</button></p>
      ${P.length ? '' : '<p class="muted">Send the link to your students. They ask to join, and you let them in here.</p>'}
      ${weak.length ? `<h2>Teach These Next</h2><p class="muted">Right on the first try, across the chapter</p><ul class="tp">${weak.map(t => `<li><div><b>${esc(t.ia)}</b><i class="bar"><i style="width:${t.right / t.n * 100}%"></i></i><span>${pct(t.right, t.n)}</span></div></li>`).join('')}</ul>` : ''}
      ${P.length ? `<div class="row between"><h2>Members</h2><label class="lbl inline"><span class="vh">Sort by</span><select id="csort">${[['name', 'By Name'], ['week', 'Most Active This Week'], ['score', 'Highest score'], ['quiet', 'Longest away']].map(([k, l]) => `<option value="${k}" ${sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <ul class="crew">${[...P].sort(by[sort]).map(p => { const s = p.stats, w = worst(p); return `<li><details data-p="${p.id}" ${open === p.id ? 'open' : ''}><summary><b>${esc(p.name)}</b><span>${s ? `${s.week} this week` : 'Nothing yet'}</span><span>${s ? pct(s.right, s.first) : ''}</span></summary>
        ${s ? `<dl class="props"><div><dt>Level</dt><dd>${esc(s.level)}</dd></div><div><dt>Last Practiced</dt><dd>${ago(s.last)}</dd></div><div><dt>Answered</dt><dd>${s.answered.toLocaleString()}</dd></div><div><dt>Exams</dt><dd>${s.exams}${s.best == null ? '' : `, best ${s.best}%`}</dd></div><div><dt>Roleplays</dt><dd>${s.roleplays}</dd></div>${w ? `<div><dt>Weakest Topic</dt><dd>${esc(w.ia)}, ${pct(w.right, w.n)}</dd></div>` : ''}</dl>` : '<p class="muted">Their numbers show up the next time they practice.</p>'}<p><button class="btn small danger" data-out="${p.id}">Remove From Chapter</button></p></details></li>`; }).join('')}</ul>` : ''}
      <h2>Assignment</h2>
      <div class="assign"><label class="lbl">Questions <input type="number" id="tn" min="1" max="500" value="${d.task?.n || 50}"></label><label class="lbl">Topic <select id="tia">${app.topics().map(t => `<option ${d.task?.ia === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label><label class="lbl">Due <input type="date" id="tdue" value="${d.task?.due || ''}"></label></div>
      <p class="row"><button class="btn small" id="settask">Assign</button>${d.task ? '<button class="link" id="cleartask">Clear</button>' : ''}</p>
      <h2>Leaderboard</h2>${boardList(d.board)}
      <details class="fold"><summary>Chapter Settings</summary><p>If the link gets around, make a new one. The old one stops working, and members stay.</p><p class="row"><button class="btn small" id="newlink">New Link</button><button class="btn small danger" id="gone">Delete Chapter</button></p></details>`, true);
    main.querySelectorAll('[data-p]').forEach(x => x.ontoggle = () => { if (x.open) open = +x.dataset.p; else if (open === +x.dataset.p) open = null; });
    main.querySelectorAll('[data-in]').forEach(b => b.onclick = () => act('/chapter/allow', { id: b.dataset.in }));
    main.querySelectorAll('[data-out]').forEach(b => b.onclick = () => { if (confirmInline(b, 'Click again')) act('/chapter/remove', { id: b.dataset.out }); });
    if ($('#csort')) $('#csort').onchange = e => { sort = e.target.value; draw(d); $('#csort').focus(); };
    $('#copy').onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Link copied.'); } catch (e) { toast('Copy this link: ' + link); } };
    $('#newlink').onclick = () => { if (confirmInline($('#newlink'), 'Click again: the old link stops working')) act('/chapter/link', {}, 'New link ready.'); };
    $('#settask').onclick = () => act('/chapter/task', { ia: $('#tia').value, n: $('#tn').value, due: $('#tdue').value }, 'Assigned.');
    if ($('#cleartask')) $('#cleartask').onclick = () => act('/chapter/task', { ia: '' }, 'Cleared.');
    $('#gone').onclick = () => { if (confirmInline($('#gone'), 'Click again to delete it for everyone')) act('/chapter/delete', {}, 'Chapter deleted.'); };
  }
  return { view, send, dailyBoard, open: c => { code = c; } };
}
