// "Am I ready for ICDC?" (#readiness): how often first tries are right in each topic, weighed by how much of the exam it is.
export const ENOUGH = 10, COVER = .8;
export const verdict = n => n >= 80 ? 'Ready' : n >= 65 ? 'Close' : 'Not yet';
// rows are iaStats(…, 'ICDC').rows. A topic under ten first tries has no score, and neither does the whole
// until the scored topics make up most of the exam.
export function readiness(rows) {
  const topics = rows.filter(r => r.items).map(r => ({ ia: r.ia, items: r.items, n: r.firstN, score: r.firstN >= ENOUGH ? Math.round(r.firstK / r.firstN * 100) : null }))
    .sort((a, b) => (a.score ?? 101) - (b.score ?? 101) || b.items - a.items);
  const all = topics.reduce((t, r) => t + r.items, 0), known = topics.filter(r => r.score !== null), cover = known.reduce((t, r) => t + r.items, 0);
  return { topics, share: all ? cover / all : 0, overall: all && cover / all >= COVER ? Math.round(known.reduce((t, r) => t + r.score * r.items, 0) / cover) : null };
}
export function makeReadiness({ main, esc, rows, drill }) {
  function view() {
    const r = readiness(rows()), pct = Math.round(r.share * 100);
    main.innerHTML = `<section class="band"><div class="wrap narrow ready"><h1>Ready for ICDC?</h1>
      ${r.overall === null ? `<p class="lead">Too early to say. You have enough answers on ${pct}% of the exam, and it takes ${COVER * 100}%.</p>`
        : `<p class="score"><b>${r.overall}</b><span>${verdict(r.overall)}</span></p>`}
      <p class="muted">Your right-first-try rate in each topic, weighed by its share of the ICDC exam. An estimate from your own answers, not an official score.</p>
      <ul class="topics">${r.topics.map((t, i) => `<li><div><b>${esc(t.ia)}</b><small>${t.score === null ? `${t.n} of ${ENOUGH} answers needed` : `${t.score}, ${verdict(t.score)}`}</small></div><button class="btn small" data-topic="${i}">Practice</button></li>`).join('')}</ul>
    </div></section>`;
    main.querySelectorAll('[data-topic]').forEach(b => b.onclick = () => drill(r.topics[b.dataset.topic].ia));
  }
  return { view };
}
