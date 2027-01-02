// The profile: who you are, your numbers, and how the app looks and behaves for you. Every choice is saved in settings,
// so it follows you to each device. The account and data panels come after it.
import { COMPETITION } from './model.js';
import { streak, FREEZE_EVERY, FREEZE_HELD } from './streak.js';
import { award, gallery } from './awards.js';
import { flame, tier, bestStreak, activity } from './flair.js';
import { ics, offer } from './reminder.js';
import { EVENTS } from './events.js';

export const ACCENTS = [['red', 'Red'], ['orange', 'Orange'], ['yellow', 'Yellow'], ['green', 'Green'], ['', 'Blue'], ['indigo', 'Indigo'], ['purple', 'Violet'], ['pink', 'Pink'], ['teal', 'Teal'], ['cyan', 'Cyan'], ['brown', 'Brown'], ['gray', 'Graphite']];
const SIZES = [['', 'Normal'], ['big', 'Large'], ['bigger', 'Larger']];
const GRADES = ['', '9', '10', '11', '12', 'College'];
const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

// A chosen photo, cut square from the middle and made small enough to sync with the other settings.
async function shrink(file) {
  const img = await createImageBitmap(file), side = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = 192;
  c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 192, 192);
  return c.toDataURL('image/jpeg', .85);
}

// How the app looks for this person. Kept in the browser too, so the next visit doesn't flash the default look.
export function applyLook(s = {}) {
  // The empty ones clear looks that can no longer be chosen.
  const root = document.documentElement, look = { accent: s.accent || '', text: s.text || '', calm: '', glass: '', font: '', contrast: '', focus: '' };
  for (const [k, v] of Object.entries(look)) if (v) root.dataset[k] = v; else delete root.dataset[k];
  localStorage.setItem('study-look', JSON.stringify(look));
}
// Without a photo, the picture is the site's glass.
export const LOGO_PICTURE = '<svg viewBox="0 0 32 32"><path d="M2.800 3.800 16 8 29.200 3.800 25.200 16.600 16 20.200 6.800 16.600z" stroke-width="1.600" stroke-linejoin="round"/><path d="M12 18h8v8h-8z"/><rect x="6" y="25" width="20" height="5" rx="1.600"/></svg>';
export function makeProfile({ S, $, esc, goal, editMeta, toast, sessions, learned, api, strengths, awards }) {
  const set = () => S.meta.settings;
  let mine = null; // { email, username }: the server keeps usernames, so no two are alike
  const username = () => mine?.email === S.me.email ? mine.username : '';
  const picture = cls => PHOTO.test(set().photo || '') ? `<img class="avatar ${cls}" src="${set().photo}" alt="">` : `<span class="avatar ${cls}" aria-hidden="true">${LOGO_PICTURE}</span>`;
  const field = (id, label, value, more = '') => `<label class="lbl">${label} <input type="text" id="${id}" value="${esc(value)}" ${more}></label>`;
  const seg = (key, options, label, now = set()[key] || '') => `<div class="seg" role="group" aria-label="${label}">${options.map(([v, l]) => `<button type="button" class="btn" data-pref="${key}" data-v="${v}" aria-pressed="${String(now) === String(v)}">${l}</button>`).join('')}</div>`;
  // Something typed before this was a list stays, until another is picked.
  const eventPicker = () => {
    const now = set().event || '', known = EVENTS.some(([, list]) => list.includes(now)), option = e => `<option ${e === now ? 'selected' : ''}>${esc(e)}</option>`;
    return `<label class="lbl">DECA Event <select id="pevent"><option value="">Not Set</option>${now && !known ? option(now) : ''}${EVENTS.map(([group, list]) => `<optgroup label="${group}">${list.map(option).join('')}</optgroup>`).join('')}</select></label>`;
  };
  const onOff = (key, label, hint, on) => `<label class="switch"><span><b>${label}</b><small>${hint}</small></span><input type="checkbox" role="switch" data-switch="${key}" ${on ? 'checked' : ''}></label>`;

  function stats() {
    const items = sessions().flatMap(s => s.items || []).filter(i => i.choice), right = items.filter(i => i.correct).length;
    const days = COMPETITION.noDate ? null : Math.ceil((new Date(COMPETITION.startDate + 'T00:00') - Date.now()) / 864e5);
    return [
      [items.length.toLocaleString(), 'answered'],
      [items.length ? Math.round(right / items.length * 100) + '%' : '–', 'right'],
      [learned().toLocaleString(), 'learned'],
      ...(days > 0 ? [[days, `days to ${COMPETITION.level}`]] : []),
    ];
  }
  // The streak's flame, every achievement, the last weeks of study and the strongest topics.
  function showcase() {
    const { goal, stats } = awards(), now = streak(sessions(), goal).days, t = tier(now), best = Math.max(now, bestStreak(sessions(), goal));
    const got = award(stats, set().earned), top = strengths();
    if (JSON.stringify(got) !== JSON.stringify(set().earned || {})) { set().earned = got; editMeta('settings', { earned: got }); }
    return `<div class="flamecard f-${t.key}">${flame(now, 'huge')}<div><p class="name">${now} day streak</p><p class="muted">${t.name}. Best: ${best}.</p>
        ${t.next ? `<div class="meter" role="progressbar" aria-label="Toward ${t.next.name}" aria-valuemin="0" aria-valuemax="${t.next.days}" aria-valuenow="${now}"><i style="width:${now / t.next.days * 100}%"></i></div><p class="muted small">${t.next.days - now} more for ${t.next.name}</p>` : '<p class="muted small">The top flame. Keep it lit.</p>'}</div></div>
      ${gallery(stats, got)}
      ${chart(10)}
      ${top.length ? `<h2>Strongest Topics</h2><ul class="tp">${top.map(r => `<li><div><b>${esc(r.ia)}</b><i class="bar"><i style="width:${r.k / r.n * 100}%"></i></i><span>${r.k} of ${r.n}</span></div></li>`).join('')}</ul>` : ''}`;
  }
  // The settings about studying sit on the Plan page.
  const studyHTML = () => `<section class="band" id="study"><div class="wrap narrow">
      <h2>Study Settings</h2>
      <p class="muted freezes"><b>Streak Freezes: ${streak(sessions(), awards().goal).freezes}</b> of ${FREEZE_HELD}. You earn one for every ${FREEZE_EVERY} questions answered, and a missed day uses one by itself.</p>
      ${onOff('later', 'Explanations at the End', 'Practice moves straight to the next question', !!set().later)}
      <p class="lbl">Questions in a New Set</p>${seg('setLen', [['', 'Last Used'], [10, 10], [20, 20], [50, 50]], 'Set length')}
      ${onOff('reminding', 'Daily Reminder', 'Get a nudge from your own calendar', !!set().reminding)}
      <div id="remindset" ${set().reminding ? '' : 'hidden'}><label class="lbl">Reminder Time <input type="time" id="remind" value="${esc(set().remind || '17:00')}"></label>
      <p class="row"><button type="button" class="btn small" id="ics">Add to My Calendar</button></p>
      <p class="muted small">Opens in your calendar app, which does the reminding. Turning this off here does not remove an event you already added there.</p></div>
      ${offer ? '<p class="row"><button type="button" class="btn small" id="install">Install GetGlass</button></p>' : ''}
    </div></section>`;
  const save = (key, value) => { set()[key] = value; applyLook(set()); editMeta('settings', { [key]: value }).then(() => toast('Saved.')); };
  const prefs = (root, again) => {
    document.querySelectorAll(`${root} [data-pref]`).forEach(b => b.onclick = () => { const { pref, v } = b.dataset; if (pref === 'accent') save('accents', [...new Set([...(set().accents || []), set().accent || '', v])]); save(pref, pref === 'setLen' && v ? +v : v); again(`[data-pref="${pref}"][data-v="${v}"]`); });
    document.querySelectorAll(`${root} [data-switch]`).forEach(i => i.onchange = () => save(i.dataset.switch, i.checked));
  };
  function bindStudy(again) {
    prefs('#study', again);
    $('[data-switch=reminding]').addEventListener('change', e => { $('#remindset').hidden = !e.target.checked; });
    $('#remind').onchange = e => save('remind', e.target.value);
    $('#ics').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics($('#remind').value || '17:00', location.origin + '/')], { type: 'text/calendar' })); a.download = 'getglass-reminder.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
    if ($('#install')) $('#install').onclick = () => offer.prompt();
  }

  function chart(goalN) {
    const days = activity(sessions(), goalN, 53), weeks = Math.ceil(days.length / 7), month = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short' });
    // A month is named over the first week that starts in it, unless the next name would run into it.
    const marks = days.filter((d, i) => i % 7 === 0).map((d, i) => ({ i, name: month(d.day) })).filter((m, i, all) => !i || m.name !== all[i - 1].name).filter((m, i, all) => !all[i + 1] || all[i + 1].i - m.i > 2);
    return `<h2>Study Days <span class="muted small">${days.reduce((t, d) => t + d.n, 0).toLocaleString()} answers in the last year</span></h2>
      <div class="graph"><div class="gscroll" tabindex="0" role="img" aria-label="Answers each day for the last year, darker or brighter for more"><div class="gbody">
        <div class="months" style="grid-template-columns:repeat(${weeks},11px)">${marks.map(m => `<span style="grid-column:${m.i + 1}">${m.name}</span>`).join('')}</div>
        <div class="dows" aria-hidden="true"><span style="grid-row:2">Mon</span><span style="grid-row:4">Wed</span><span style="grid-row:6">Fri</span></div>
        <div class="heat">${days.map(d => `<i class="h${d.heat}" title="${d.n} answered on ${d.day}"></i>`).join('')}</div>
      </div></div><p class="scale muted small">Less ${[0, 1, 2, 3, 4].map(n => `<i class="h${n}"></i>`).join('')} More</p></div>`;
  }

  const html = () => `
    <div class="card">
      <div class="who">
        <button type="button" class="pfp" id="pfp" aria-label="Change profile picture">${picture('big')}<span class="cam" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/></svg></span></button>
        <div><p class="name" id="who-name">${esc(set().nick || 'Add your name')}</p>
        <p class="muted"><span id="who-user">${username() ? '@' + esc(username()) : 'No username yet'}</span>${set().event ? ` <span class="pill event">${esc(set().event)}</span>` : ''}</p>
        <p class="muted small">${[set().school, set().grade && (set().grade === 'College' ? 'College' : 'Grade ' + set().grade), !S.me.guest && S.me.email].filter(Boolean).map(esc).join(' · ')}</p></div>
      </div>
      ${set().bio ? `<p class="bio">${esc(set().bio)}</p>` : ''}
    </div>
    <ul class="stats">${stats().map(([n, l]) => `<li><b>${n}</b><span>${l}</span></li>`).join('')}</ul>
    ${showcase()}
    <div class="chips jump" role="group" aria-label="Jump to">${[['about', 'Profile'], ['look', 'Appearance'], ['account', 'Account and Data']].map(([k, l]) => `<button type="button" class="chip" data-jump="${k}">${l}</button>`).join('')}</div>
    <div class="panel" id="sec-about">
      <h2>Profile</h2>
      ${field('pname', 'Name', set().nick || '', 'maxlength="40" autocomplete="name"')}
      <p class="muted small">Filled in for you when you challenge a friend or join a chapter.</p>
      ${S.me.guest ? '' : `${field('puser', 'Username', username(), 'maxlength="21" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="3 to 20 letters, numbers, . or _"')}
      <p class="muted small" id="puser-say" role="status">Nobody else can have the same one.</p>
      <label class="lbl">Email <input type="email" value="${esc(S.me.email)}" readonly></label>
      <p class="muted small">Comes from the Google account you sign in with.</p>`}
      <p class="lbl">Profile Picture</p>
      <div class="row">${picture('')}<button type="button" class="btn small" id="pphoto">Upload a Photo</button>${set().photo ? '<button type="button" class="link" id="nophoto">Remove Photo</button>' : ''}</div>
      <label class="lbl">About You <textarea id="pbio" maxlength="160" rows="2">${esc(set().bio || '')}</textarea></label>
      ${eventPicker()}
      ${field('pschool', 'School or Chapter', set().school || '', 'maxlength="60" autocomplete="organization"')}
      <p class="lbl">Grade</p>
      ${seg('grade', GRADES.map(g => [g, g || 'Not Set']), 'Grade')}
      <p class="muted small">Your event doesn't change which questions you get.</p>
    </div>
    <div class="panel" id="sec-look">
      <h2>Appearance</h2>
      <p class="lbl">Light or Dark</p>
      <div class="seg" role="group" aria-label="Light or dark">${[['', 'Match My Device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button type="button" class="btn" data-theme-set="${v}" aria-pressed="${(localStorage.getItem('study-theme') || '') === v}">${l}</button>`).join('')}</div>
      <p class="lbl">Accent Color</p>
      <div class="seg swatches" role="group" aria-label="Accent color">${ACCENTS.map(([v, l]) => `<button type="button" class="btn" data-pref="accent" data-v="${v}" aria-pressed="${(set().accent || '') === v}"><i class="dot ${v || 'blue'}"></i>${l}</button>`).join('')}</div>
      <p class="lbl">Text Size</p>${seg('text', SIZES, 'Text size')}
    </div>`;

  // `again` redraws the page, keeping the place and the focus.
  function bind(again) {
    const clean = e => e.target.value = e.target.value.replace(/\s+/g, ' ').trim();
    $('#pname').onchange = e => { save('nick', clean(e)); again('#pname'); };
    $('#pevent').onchange = e => { save('event', e.target.value); again('#pevent'); };
    $('#pschool').onchange = e => { save('school', clean(e)); again('#pschool'); };
    $('#pbio').onchange = e => { save('bio', clean(e)); again('#pbio'); };
    if ($('#puser')) $('#puser').onchange = async e => {
      const email = S.me.email;
      try { const r = await api('POST', '/me/username', { username: e.target.value }); mine = { email, username: r.username }; again('#puser'); toast('Saved.'); }
      catch (x) { $('#puser-say').textContent = x.message; e.target.setAttribute('aria-invalid', 'true'); }
    };
    if (!S.me.guest && mine?.email !== S.me.email) { const email = S.me.email; api('GET', '/me/username').then(r => { mine = { email, username: r.username }; if ($('#puser') && !$('#puser').value) { $('#puser').value = r.username; if (r.username) $('#who-user').textContent = '@' + r.username; } }).catch(() => {}); }
    // The picker is made when asked for, so it only ever takes a picture.
    const choose = from => () => {
      const pick = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
      pick.onchange = async () => { try { save('photo', await shrink(pick.files[0])); again(from); } catch { toast('That file isn\'t a picture this browser can read.', true); } };
      pick.click();
    };
    $('#pphoto').onclick = choose('#pphoto'); $('#pfp').onclick = choose('#pfp');
    if ($('#nophoto')) $('#nophoto').onclick = () => { save('photo', ''); again('#pphoto'); };
    prefs('#main', again);
    const g = $('.gscroll'); if (g) g.scrollLeft = g.scrollWidth;
    document.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => { const to = $('#sec-' + b.dataset.jump), h = to.querySelector('h2'); to.scrollIntoView({ block: 'start', behavior: set().calm || matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); h.tabIndex = -1; h.focus({ preventScroll: true }); });
  }
  return { html, bind, studyHTML, bindStudy };
}
