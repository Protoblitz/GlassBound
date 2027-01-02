// Signing in with Google, and the owner's list of people who have.
import { api } from './store.js';
import { linkCode } from './challenge.js';
import { joinCode } from './chapter.js';
import { GUEST, isGuest, setGuest } from './guest.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const main = $('#main');
const page = html => { main.innerHTML = `<section class="band"><div class="wrap narrow auth">${html}</div></section>`; };

let google = null;
const loadGoogle = () => google ||= new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
  s.onload = () => res(globalThis.google.accounts.id); s.onerror = () => { google = null; rej(new Error('Google sign-in could not load. Check your connection or ad blocker, then reload.')); };
  document.head.appendChild(s);
});

// Before signing in there are two pages: the homepage, and #signin behind its button. As a guest, #try just opens the site
// and #start also begins a set of 20 once the first-visit walkthrough is done.
const logo = () => $('.brand .logo').outerHTML;

// Guests study everything; an account adds syncing and other people.
// The homepage: what the site is for, what it looks like, and how to start. The pictures of it are drawn here with example numbers.
const check = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.500 4.500 4.500L19 7.500"/></svg>';
const meter = (name, pct) => `<li><span>${name}</span><b>${pct}%</b><i><i style="width:${pct}%"></i></i></li>`;
const task = (name, tag, time) => `<li><span class="box"></span><span><b>${name}</b><small><em>${tag}</em>${time}</small></span><a class="pillbtn" href="#signin" tabindex="-1">Start</a></li>`;
const STEPS = [
  ['Take a Mock Test', 'See a predicted score and the topics costing you the most points.',
    `<div class="mock"><small>Predicted Score</small><p class="num">82<span>/100</span></p><small>Focus Next</small><ul class="meters">${meter('Selling', 58)}${meter('Promotion', 72)}${meter('Pricing', 81)}</ul></div>`],
  ['Get Your Plan', 'Add your competition date and pick how much to cover. Each day gets its share.',
    `<div class="mock"><ul class="tasks">${task('New Questions', 'Exam', '15 min')}${task('Reviews Due', 'Exam', '10 min')}${task('One Roleplay', 'Judge', '20 min')}</ul></div>`],
  ['Compete Ready', 'Drill weak topics, rehearse roleplays and learn the performance indicators.',
    '<div class="mock bare"><div class="mock"><b>Roleplay</b><p>Plan, present and score yourself like a judge.</p><span class="pillbtn">Continue</span></div><div class="mock"><b>Flashcards</b><p>Every performance indicator, most tested first.</p><span class="pillbtn">Continue</span></div></div>'],
];
const FEATURES = [
  ['3,202 Exam Questions', 'Marketing cluster practice that brings back what you miss.'],
  ['Timed Mock Tests', '100 questions under the clock, broken down by topic.'],
  ['Roleplay Practice', 'Prep, present and score against a judge’s form.'],
  ['Progress and Streaks', 'A glass that fills as you learn, plus badges to earn.'],
  ['Chapters and Friends', 'Challenge a friend, or study as a chapter.'],
  ['Works Offline', 'Add it to your phone and study without internet.'],
];
const FAQ = [
  ['Is GetGlass free?', 'Yes. Sign up with a Google account.'],
  ['Do I need an account?', 'No. As a guest you can study everything, saved in this browser. An account syncs it across devices and adds friends and chapters.'],
  ['What is DECA?', 'A student organization for marketing, finance, hospitality and management. Competitors usually take a multiple-choice exam and act out roleplays for a judge, moving from districts to state to the International Career Development Conference.'],
  ['Is this made by DECA?', 'No. GetGlass is not made or endorsed by DECA.'],
];
function homePage() {
  const start = '<a class="btn dark" href="#signin">Start Practicing Free</a>';
  const jump = (id, label) => `<button type="button" data-to="${id}">${label}</button>`;
  main.innerHTML = `<div class="land">
    <div class="lnav"><p class="mark">${logo()}GetGlass</p><div class="links">${jump('steps', 'How It Works')}${jump('roleplay', 'Roleplay')}${jump('faq', 'FAQ')}</div>
      <div class="acct"><a class="btn soft" href="#signin">Log In</a><a class="btn dark" href="#signin">Sign Up</a></div></div>
    <section class="hero"><h1>See where you stand in <span>20 questions.</span></h1>
      <p class="sub">Start with 20 DECA practice questions and see why each answer is right or wrong.</p>
      <p class="try"><a class="btn dark" href="#start">Start the 20 Questions</a></p><p class="fine">No sign-up needed. Guests get every question.</p>
      <div class="peek" role="img" aria-label="An example question and the explanation of its answer">
        <div class="shot"><p class="tag">Promotion</p><p>A bakery gives a free cookie to anyone who buys a coffee this weekend. What kind of promotion is this?</p>
          <ul><li class="on"><i>A</i>Sales promotion</li><li><i>B</i>Publicity</li><li><i>C</i>Institutional advertising</li><li><i>D</i>Personal selling</li></ul></div>
        <div class="shot why"><p class="tag">Correct</p><p>A short-term extra that gets people to buy now is sales promotion.</p><p class="tag">Publicity is attention a business earns rather than pays for.</p></div></div></section>
    <section id="steps"><h2>Three steps to your next trophy.</h2><div class="steps">${STEPS.map(([t, d, art], i) => `<article><div class="pic" aria-hidden="true">${art}</div><div class="txt"><span>0${i + 1}</span><h3>${t}</h3><p>${d}</p></div></article>`).join('')}</div></section>
    <section id="roleplay" class="split"><div><h2>Meet your judge before they meet you.</h2><p class="sub">Plan against the clock, present, then answer the judge’s follow-up questions.</p><a class="btn dark" href="#try">Continue as Guest</a></div>
      <div class="shot chat" role="img" aria-label="An example roleplay with the judge’s follow-up questions"><p class="tag">Example roleplay · Retail</p><p class="them">Our weekend sales are down. What would you do?</p><p class="me">I’d run a two-day offer: a free cookie with any coffee.</p><p class="them">How would you know it worked?</p><p class="me">I’d compare weekend sales with last month’s.</p></div></section>
    <section id="score" class="split"><div class="shot sheet" role="img" aria-label="An example judge’s scoring form"><p class="tag">Judge’s form · example</p>${[['Explains the promotional mix', 2], ['Describes a sales promotion', 3], ['Recommends a budget', 1], ['Communicates clearly', 2]].map(([n, v]) => `<div><span>${n}</span>${['Novice', 'Developing', 'Proficient', 'Exemplary'].map((r, i) => `<em${i === v ? ' class="on"' : ''}>${r}</em>`).join('')}</div>`).join('')}</div>
      <div><h2>Score yourself like the judge will.</h2><p class="sub">Finish a roleplay, then mark it line by line and see what to work on.</p></div></section>
    <section id="features"><h2>Everything in one place.</h2><div class="feats">${FEATURES.map(([t, d]) => `<div>${check}<h3>${t}</h3><p>${d}</p></div>`).join('')}</div></section>
    <section id="faq"><h2>Questions, answered.</h2><div class="faq">${FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div></section>
    <section class="last"><h2>Your next trophy starts here.</h2><p>${start}</p></section>
    <footer>${logo()}<span>GetGlass. Not made or endorsed by DECA. Questions, scores and roleplays shown on this page are examples.</span></footer></div>`;
  main.querySelectorAll('[data-to]').forEach(b => b.onclick = () => main.querySelector('#' + b.dataset.to).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }));
}

// Resolves with {email, admin} once someone is in, or with GUEST.
export function askSignIn() {
  return new Promise(res => {
    const draw = () => {
      const home = location.hash !== '#signin' && !linkCode() && !joinCode();
      if (['#try', '#start'].includes(location.hash) && !linkCode() && !joinCode()) {
        setGuest(true);
        if (location.hash === '#start') localStorage.setItem('study-start', '1'); // kept through a reload mid-walkthrough
      }
      if (home && isGuest()) { // also the way back from the sign-in page
        removeEventListener('hashchange', draw); document.body.classList.remove('signed-out', 'home');
        history.replaceState(null, '', '#home'); return res(GUEST);
      }
      document.body.classList.add('signed-out'); // no header: the page shows the logo itself
      document.body.classList.toggle('home', home);
      if (home) homePage();
      else signInPage(me => { removeEventListener('hashchange', draw); document.body.classList.remove('signed-out'); history.replaceState(null, '', '#home'); res(me); });
    };
    addEventListener('hashchange', draw);
    draw();
  });
}

function signInPage(done) {
  const plain = !joinCode() && !linkCode(); // an invite or a challenge has to be signed into, so there is nowhere else to offer
  main.innerHTML = `<div class="gate"><section class="signin">${plain ? '<a class="back" href="#">← Back</a>' : ''}<p class="brandline">${logo()}GetGlass</p><h1>Sign In</h1>
    <p class="lead">${joinCode() ? 'Your advisor invited you to a chapter. Sign in to join.' : linkCode() ? 'A friend sent you a challenge: ten questions, same for both of you.' : 'Your progress syncs across devices.'}</p>${isGuest() ? '<p class="muted">Your guest answers move into your account if it is new.</p>' : ''}
    <div id="gbtn"></div><p class="formmsg" id="signmsg" role="alert"></p>
    ${plain ? '<p class="or">or</p><a class="btn guestbtn" href="#try">Continue as Guest</a>' : ''}
    <label class="remember"><input type="checkbox" id="remember"> Remember me on this device and let me study offline</label>
    <p class="muted" id="privacy-note">Leave this off on shared computers. After an hour of inactivity, you’ll need to sign in again.</p></section>
    <aside><svg viewBox="0 0 600 760" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><rect x="0" y="0" width="600" height="760" rx="0" fill="#0b1026" /><path d="M60 -20L130 620H350Z" fill="#fff" opacity=".09"/><path d="M540 -20L250 620H470Z" fill="#fff" opacity=".09"/><path d="M300 -20L190 620H410Z" fill="#fff" opacity=".09"/><rect x="70" y="620" width="460" height="30" rx="6" fill="#23387a" /><rect x="40" y="650" width="520" height="110" rx="0" fill="#162552" /><rect x="225" y="520" width="150" height="100" rx="8" fill="#0066CC" /><text x="300" y="590" font-family="Inter,Arial" font-size="54" font-weight="700" text-anchor="middle" fill="#fff">1</text><path transform="translate(232.8 390) scale(4.2)" d="M2 3l14 4 14-4-6 15-6 3v5h6a2 2 0 010 4H8a2 2 0 010-4h6v-5l-6-3z" fill="#FFD45E" /><circle cx="10" cy="668" r="17" fill="#0a1030" opacity="1"/><rect x="-17" y="684" width="54" height="60" rx="24" fill="#0a1030" /><circle cx="78" cy="668" r="17" fill="#0a1030" opacity="1"/><rect x="51" y="684" width="54" height="60" rx="24" fill="#0a1030" /><circle cx="146" cy="668" r="17" fill="#0a1030" opacity="1"/><rect x="119" y="684" width="54" height="60" rx="24" fill="#0a1030" /><circle cx="214" cy="668" r="17" fill="#0a1030" opacity="1"/><rect x="187" y="684" width="54" height="60" rx="24" fill="#0a1030" /><circle cx="282" cy="668" r="17" fill="#0a1030" opacity="1"/><rect x="255" y="684" width="54" height="60" rx="24" fill="#0a1030" /><circle cx="350" cy="668" r="17" fill="#0a1030" opacity="1"/><rect x="323" y="684" width="54" height="60" rx="24" fill="#0a1030" /><circle cx="418" cy="668" r="17" fill="#0a1030" opacity="1"/><rect x="391" y="684" width="54" height="60" rx="24" fill="#0a1030" /><circle cx="486" cy="668" r="17" fill="#0a1030" opacity="1"/><rect x="459" y="684" width="54" height="60" rx="24" fill="#0a1030" /><circle cx="554" cy="668" r="17" fill="#0a1030" opacity="1"/><rect x="527" y="684" width="54" height="60" rx="24" fill="#0a1030" /><circle cx="44" cy="722" r="17" fill="#05081a" opacity="1"/><rect x="17" y="738" width="54" height="60" rx="24" fill="#05081a" /><circle cx="112" cy="722" r="17" fill="#05081a" opacity="1"/><rect x="85" y="738" width="54" height="60" rx="24" fill="#05081a" /><circle cx="180" cy="722" r="17" fill="#05081a" opacity="1"/><rect x="153" y="738" width="54" height="60" rx="24" fill="#05081a" /><circle cx="248" cy="722" r="17" fill="#05081a" opacity="1"/><rect x="221" y="738" width="54" height="60" rx="24" fill="#05081a" /><circle cx="316" cy="722" r="17" fill="#05081a" opacity="1"/><rect x="289" y="738" width="54" height="60" rx="24" fill="#05081a" /><circle cx="384" cy="722" r="17" fill="#05081a" opacity="1"/><rect x="357" y="738" width="54" height="60" rx="24" fill="#05081a" /><circle cx="452" cy="722" r="17" fill="#05081a" opacity="1"/><rect x="425" y="738" width="54" height="60" rx="24" fill="#05081a" /><circle cx="520" cy="722" r="17" fill="#05081a" opacity="1"/><rect x="493" y="738" width="54" height="60" rx="24" fill="#05081a" /><circle cx="588" cy="722" r="17" fill="#05081a" opacity="1"/><rect x="561" y="738" width="54" height="60" rx="24" fill="#05081a" /></svg></aside></div>`;
  const remember = $('#remember');
  remember.onchange = () => {
    $('#privacy-note').textContent = remember.checked
      ? 'Use only on a personal device. Anyone using this browser can open your saved work offline.'
      : 'Leave this off on shared computers. After an hour of inactivity, you’ll need to sign in again.';
  };
  const say = t => { const m = $('#signmsg'); if (m) m.textContent = t; };
  (async () => {
    const { clientId, nonce } = await api('GET', '/signin');
    if (!clientId) return say('Google sign-in isn\'t set up yet.');
    const g = await loadGoogle();
    if (!$('#gbtn')) return; // went back to the homepage meanwhile
    g.initialize({ client_id: clientId, nonce, auto_select: false, callback: async r => {
      say('');
      if (!remember.isConnected) return;
      try {
        const { me, session, remember: saved } = await api('POST', '/login', { credential: r.credential, remember: remember.checked });
        done({ ...me, session, remember: saved });
      }
      catch (e) { say(e.message); }
    } });
    const chosen = document.documentElement.dataset.theme, dark = chosen ? chosen === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    // Google draws this button; a solid one stands out on either background.
    g.renderButton($('#gbtn'), { theme: dark ? 'outline' : 'filled_blue', size: 'large', text: 'signin_with', shape: 'rectangular', logo_alignment: 'center', width: 300 });
  })().catch(e => say(e.message));
}

const ago = t => {
  if (!t) return 'not yet';
  const d = Math.floor((Date.now() - new Date(t)) / 864e5);
  return d < 1 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};

export async function viewPeople(toast) {
  page(`<h1>Members</h1><p class="lead">Anyone with a Google account can sign in. Everyone who has is listed here, and you can block someone. You can't see anyone's answers.</p>
    <p class="muted">If someone can't sign in to their old account, check that it's really them, then press Relink. The next Google account that signs in with that address within 7 days gets the account and everything saved in it.</p>
    <p><button class="btn" id="copysite">Copy Site Link</button></p>
    <div id="plist"><p class="muted">Loading…</p></div>`);
  $('#copysite').onclick = async () => { try { await navigator.clipboard.writeText(location.origin); toast('Link copied'); } catch (e) { toast('Copy this address: ' + location.origin); } };
  async function draw() {
    const { members } = await api('GET', '/members');
    const box = $('#plist'); if (!box) return;
    box.innerHTML = `<h2>${members.filter(m => m.active).length === 1 ? '1 person' : members.filter(m => m.active).length + ' people'}</h2><ul class="people">${members.map(m => `<li data-email="${esc(m.email)}">
      <div><b>${esc(m.email)}</b> ${m.admin ? '<span class="pill">You run this site</span>' : !m.active ? '<span class="pill bad">Blocked</span>' : m.joined ? '' : '<span class="pill warn">Hasn\'t signed in yet</span>'} ${m.relink ? '<span class="pill warn">Waiting to relink</span>' : ''}
      <span class="muted small">${m.joined ? `Last here ${ago(m.lastSeen)} · ${m.sessions} practice set${m.sessions === 1 ? '' : 's'} and test${m.sessions === 1 ? '' : 's'}` : ''}</span></div>
      ${m.admin ? '' : `<div class="row">${m.active ? `<button class="btn small ghost" data-act="${m.relink ? 'cancel' : 'relink'}">${m.relink ? 'Cancel relink' : 'Relink'}</button><button class="btn small ghost" data-act="block">Block</button>` : '<button class="btn small" data-act="back">Unblock</button><button class="btn small ghost" data-act="delete">Delete Their Data</button>'}</div>`}</li>`).join('')}</ul>`;
    box.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
      const email = b.closest('li').dataset.email, a = b.dataset.act;
      if (a !== 'back' && a !== 'cancel' && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = a === 'delete' ? 'Click again: this can\'t be undone' : a === 'relink' ? 'Click again to relink' : 'Click again to block'; return; }
      b.disabled = true;
      try { await api('POST', '/members/' + ({ back: 'unblock', cancel: 'relink' }[a] || a), { email, ...(a === 'cancel' && { cancel: true }) }); await draw(); }
      catch (e) { toast(e.message, true); b.disabled = false; }
    });
  }
  try { await draw(); } catch (e) { $('#plist').innerHTML = `<p class="note bad">${esc(e.message)}</p>`; }
}
