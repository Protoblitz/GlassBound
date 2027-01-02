// The daily ICDC question: one question a day, the same for everyone, with a streak of its own.
// Answers live in settings.daily as { day: { q, c } }, apart from practice, so neither streak feeds the other.
import { examLevels, scorable, localISO } from './model.js';

const KEEP = 400;
// ICDC questions if the saved exams say which they are, otherwise any. The day picks one the same way on every device.
export function questionFor(questions, day) {
  const ok = questions.filter(scorable), icdc = ok.filter(q => examLevels(q).includes('ICDC'));
  const pool = (icdc.length ? icdc : ok).slice().sort((a, b) => a.fp < b.fp ? -1 : a.fp > b.fp ? 1 : 0);
  let h = 2166136261;
  for (const ch of day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return pool.length ? pool[h % pool.length] : null;
}
const before = (d, n) => localISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, 12));
// Days in a row with an answer. Today still counts the run as alive until it ends.
export function dailyStreak(log = {}, now = new Date()) {
  let n = log[before(now, 0)] ? 1 : 0;
  for (let back = 1; log[before(now, back)]; back++) n++;
  return n;
}
export const answeredToday = (log = {}, now = new Date()) => !!log[localISO(now)];
export const addAnswer = (log = {}, day, q, c) => Object.fromEntries(Object.entries({ ...log, [day]: { q, c } }).sort().slice(-KEEP));

export function makeDaily({ main, esc, many, flame, tier, questions, log, save, more, board }) {
  function view() {
    const day = localISO(), done = log()?.[day];
    const q = (done && questions().find(x => x.fp === done.q)) || questionFor(questions(), day);
    const run = dailyStreak(log());
    main.innerHTML = `<section class="band"><div class="wrap narrow daily"><h1>Daily ICDC Question</h1>
      <div class="streakw f-${tier(run).key}">${flame(run, 'huge')}<p><b class="big">${many(run, 'day')}</b></p></div>
      ${!q ? '<p class="muted">No question is available yet.</p>' : `<h2 class="stem">${esc(q.stem)}</h2>
      <div class="choices">${q.choices.map((c, i) => {
        const right = done && c.key === q.answer, wrong = done && c.key === done.c && !right;
        return `<button type="button" class="choice${right ? ' right' : ''}${wrong ? ' wrong' : ''}" data-k="${esc(c.key)}" ${done ? 'disabled' : ''}><span class="let">${'ABCDE'[i]}</span><span>${esc(c.text)}${right ? '<small>Correct answer</small>' : wrong ? '<small>Your answer</small>' : ''}</span></button>`;
      }).join('')}</div>
      ${done ? `<div role="status"><p><b>${done.c === q.answer ? 'Correct.' : 'Not this time.'}</b> ${q.explanation ? esc(q.explanation) : ''}</p><p class="muted">Come back tomorrow for the next one.</p><p><button type="button" class="btn primary" id="dailymore">Practice 20 More</button></p></div><div id="dboard"></div>` : ''}`}
    </div></section>`;
    const slot = main.querySelector('#dboard'); if (slot) board(slot);
    const next = main.querySelector('#dailymore'); if (next) next.onclick = more;
    main.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { if (log()?.[day]) return; save(addAnswer(log(), day, q.fp, b.dataset.k)); view(); });
  }
  return { view };
}
