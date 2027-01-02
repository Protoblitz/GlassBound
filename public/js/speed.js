// Speed round (#speed): as many as you can in a minute. Quick taps would muddy the record, so only the best score is kept.
export const SECONDS = 60;
export function makeSpeed({ main, esc, pool, best, save }) {
  let round = null, timer = 0;
  const here = () => location.hash === '#speed';
  const page = html => { main.innerHTML = `<section class="band"><div class="wrap narrow speed"><h1>Speed Round</h1>${html}</div></section>`; };
  function next() {
    const r = round; if (!r.left.length) r.left = pool();
    r.q = r.left.splice(Math.random() * r.left.length | 0, 1)[0];
  }
  const left = () => Math.max(0, Math.ceil((round.until - Date.now()) / 1000));
  function stop() { clearInterval(timer); timer = 0; removeEventListener('keydown', key); }
  function end() {
    stop();
    const r = round; r.over = true;
    const was = best() || 0; if (r.right > was) save(r.right);
    r.record = r.right > was;
    draw();
  }
  function tick() {
    if (!here()) { stop(); round = null; return; }
    if (!left()) return end();
    const c = main.querySelector('#left'); if (c) c.textContent = left();
  }
  function answer(k) {
    if (!round || round.over || !left()) return;
    const right = k === round.q.answer;
    round.done++; if (right) round.right++;
    round.last = right ? 'Right.' : `Missed: ${round.q.choices.find(c => c.key === round.q.answer)?.text}`;
    next(); draw();
  }
  function key(e) {
    const i = '1234'.indexOf(e.key); if (i < 0 || !here() || !round || round.over || e.ctrlKey || e.metaKey || e.altKey) return;
    const c = round.q.choices[i]; if (c) { e.preventDefault(); answer(c.key); }
  }
  function start() {
    const qs = pool(); if (!qs.length) return;
    stop();
    round = { left: qs, right: 0, done: 0, until: Date.now() + SECONDS * 1000, over: false, last: '' };
    next(); draw(); timer = setInterval(tick, 200); addEventListener('keydown', key);
  }
  function draw() {
    const r = round;
    if (!r) page(`<p class="lead">Answer as many as you can in ${SECONDS} seconds. It doesn't count against your stats.</p>${best() ? `<p class="muted">Your best: ${best()}</p>` : ''}<p><button class="btn primary" id="go">Start</button></p>`);
    else if (r.over) page(`<p class="lead">${r.right} right out of ${r.done}.</p><p class="muted">${r.record ? 'A new best.' : `Your best: ${best()}`}</p><p class="row"><button class="btn primary" id="go">Go Again</button><a class="btn" href="#home">Home</a></p>`);
    else page(`<p class="muted"><b id="left">${left()}</b> seconds · ${r.right} right</p><p class="muted small" role="status">${esc(r.last)}</p><p class="stem">${esc(r.q.stem)}</p>
      <div class="choices">${r.q.choices.map((c, i) => `<button class="choice" data-k="${esc(c.key)}"><b class="let">${"ABCD"[i]}</b><span>${esc(c.text)}</span></button>`).join('')}</div>`);
    const go = main.querySelector('#go'); if (go) go.onclick = start;
    main.querySelectorAll('[data-k]').forEach(b => b.onclick = () => answer(b.dataset.k));
  }
  // Coming back to the page starts fresh, unless a round is still running.
  function view() { if (round?.over || (round && !timer)) round = null; draw(); }
  return { view };
}
