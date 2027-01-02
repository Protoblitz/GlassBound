// The API handles sign-in, study sync, chapter activity and role-play grading.
// Study records belong to the signed-in account, even if a different account is open in an old tab.
import { readBank } from './bank.js';
import { isPreview, preview } from './preview.js';
import { randomInt } from 'node:crypto';
import { ensureSchema, query, tx } from './db.js';
import { sha256, newToken, googleIdentity, sameInbox, cookie, readCookie, LOGIN, NONCE, LOGIN_DAYS, IDLE_SECONDS } from './auth.js';
import { OWN } from '../public/js/samples.js';
import { aiOn, grade, questions, read, write } from './roleplay.js';
import { LEVELS, MAX_TEXT, cleanScenario } from '../public/js/roleplay-model.js';

const COLLS = new Set(['questions', 'sessions', 'sources', 'meta']);
const MAX_BODY = 4_000_000;       // Vercel refuses bodies over 4.5 MB
const MAX_DOC = 400_000;
// Anyone with a Google account can join, and the free database holds 1 GB for everyone together. So each
// person gets a share, joining stops while there is still room, and heavy traffic is capped per person.
const QUOTA = Number(process.env.QUOTA_BYTES) || 15_000_000, OWNER_QUOTA = Number(process.env.QUOTA_BYTES) || 60_000_000;
const JOIN_UNTIL = Number(process.env.JOIN_UNTIL_BYTES) || 700_000_000, BIG_SAVES_UNTIL = 850_000_000;
const RELINK_DAYS = 7;
const JOIN_PER_DAY = Number(process.env.JOIN_PER_DAY) || 100, BIG = 100_000, KB_PER_HOUR = 60_000;
const PAGE = 1000;

class Http extends Error { constructor(status, message) { super(message); this.status = status; } }

async function readBody(req) {
  let raw;
  if (req.body !== undefined) { // Vercel has already read it
    if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
    raw = String(req.body || '');
  } else {
    const parts = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > MAX_BODY) throw new Http(413, 'That is too much to save at once.'); parts.push(c); }
    raw = Buffer.concat(parts).toString('utf8');
  }
  const body = raw ? JSON.parse(raw) : {};
  return body && typeof body === 'object' ? body : {};
}

const cleanEmail = v => {
  const e = String(v || '').trim().toLowerCase();
  if (e.length > 200 || !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(e)) throw new Http(400, 'That email address doesn\'t look right.');
  return e;
};
async function limit(key, max, minutes, say = 'Too many tries. Wait 15 minutes and try again.', by = 1) {
  const { rows } = await query(
    `insert into attempts (key, n, reset_at) values ($1, $3, now() + make_interval(mins => $2))
     on conflict (key) do update set
       n = case when attempts.reset_at < now() then $3 else attempts.n + $3 end,
       reset_at = case when attempts.reset_at < now() then now() + make_interval(mins => $2) else attempts.reset_at end
     returning n`, [sha256(key), minutes, by]);
  if (rows[0].n > max) throw new Http(429, say);
}
const traffic = async (me, bytes) => { if (!me.is_admin && bytes > BIG) await limit('traffic:' + me.email, KB_PER_HOUR, 60, 'That\'s a lot of data at once. Try again in an hour.', Math.ceil(bytes / 1000)); };
const stored = async () => Number((await query('select pg_database_size(current_database()) as n')).rows[0].n);
async function mayReport(me, req) {
  const say = 'That\'s a lot of reports for one day. Try again tomorrow.';
  if (me) return limit('report:' + me.email, 30, 1440, say);
  await limit('report:' + ipOf(req), 30, 1440, say); // a whole school can share one address
  await limit('report:guests', 200, 1440, say);
}
const ipOf = req => String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();

async function signIn(res, email, remember, previous) {
  const t = newToken();
  await query('delete from logins where expires_at < now() or idle_until < now()');
  await query('delete from attempts where reset_at < now()');
  await query(`insert into logins (token_hash, email, expires_at, remembered, idle_until)
    values ($1, $2, now() + make_interval(days => $3), $4, case when $4 then null else now() + make_interval(secs => $5) end)`,
    [sha256(t), email, remember ? LOGIN_DAYS : 1, remember, IDLE_SECONDS]);
  if (previous) await query('delete from logins where token_hash = $1', [previous.token_hash]);
  res.setHeader('Set-Cookie', [cookie(LOGIN, t, remember ? LOGIN_DAYS * 86400 : null), cookie(NONCE, '', 0)]);
  return sha256(sha256(t));
}
async function whoIs(req) {
  const t = readCookie(req.headers.cookie, LOGIN);
  if (!t) return null;
  const { rows } = await query(
    `select m.email, m.is_admin, m.last_seen, l.remembered, l.token_hash from logins l join members m using (email)
     where l.token_hash = $1 and l.expires_at > now() and (l.idle_until is null or l.idle_until > now()) and m.active`, [sha256(t)]);
  const me = rows[0] || null;
  if (me && (!me.last_seen || Date.now() - me.last_seen.getTime() > 3600e3)) await query('update members set last_seen = now() where email = $1', [me.email]);
  return me;
}
const publicMe = m => ({ email: m.email, admin: m.is_admin });
// A public label lets a delayed logout target only the login it came from.
const device = me => ({ legacy: me.remembered === null, remember: me.remembered === true, session: sha256(me.token_hash) });

const GONE = 'This challenge isn\'t there any more. Ask your friend for a new one.';
const nickname = (v, max = 20) => { const s = String(v || '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, max).toWellFormed().trim(); if (!s) throw new Http(400, 'Type a name first.'); return s; };

const USERNAME = /^[a-z0-9_.]{3,20}$/, TAKEN = 'That username is taken.', KEPT = ['admin', 'getglass', 'owner', 'support'];

// ---- Chapters. Only the advisor sees people, and only the summary each person's own site sends: never answers, never emails. ----
const CHAPTER_MAX = 250, NO_CHAPTER = 'That chapter link doesn\'t work any more. Ask your advisor for a new one.';
const count = (v, max = 1e6) => Math.max(0, Math.min(max, Math.round(Number(v)) || 0));
const cleanStats = s => ({
  level: LEVELS.includes(s?.level) ? s.level : 'Association', answered: count(s?.answered), week: count(s?.week), first: count(s?.first), right: Math.min(count(s?.right), count(s?.first)),
  exams: count(s?.exams, 9999), best: s?.best == null ? null : count(s.best, 100), roleplays: count(s?.roleplays, 9999), last: count(s?.last, 1e14),
  daily: /^\d{4}-\d\d-\d\d$/.test(s?.daily?.day) ? { day: s.daily.day, right: s.daily.right === true, streak: count(s.daily.streak, 9999) } : null,
  topics: (Array.isArray(s?.topics) ? s.topics : []).slice(0, 30).filter(t => Array.isArray(t) && typeof t[0] === 'string').map(t => [t[0].slice(0, 60).toWellFormed(), Math.min(count(t[1]), count(t[2])), count(t[2])]),
});
const words = (v, max) => String(v ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, max).toWellFormed();
const cleanCard = c => ({ name: words(c?.name, 40), event: words(c?.event, 60), face: [...words(c?.face, 4)].slice(0, 1).join(''), photo: /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,60000}$/.test(c?.photo) ? c.photo : '', bio: words(c?.bio, 160), streak: count(c?.streak, 9999), answered: count(c?.answered), badges: (Array.isArray(c?.badges) ? c.badges : []).slice(0, 6).map(b => words(b, 30)).filter(Boolean) });
// Only members who chose to be on it, by username where they have one.
async function weekBoard(chapter, me) {
  const { rows } = await query(`select x.email, coalesce(m.username, x.name) as name, coalesce((x.stats->>'week')::int, 0) as week from chapter_members x join members m using (email)
    where x.chapter = $1 and x.ok and x.board and m.active order by 3 desc, 2 limit 50`, [chapter]);
  return rows.map(r => ({ name: r.name, week: r.week, you: r.email === me.email }));
}
// Today's question, only for those who said yes to this board. The reader's own page picks out which day is today.
async function dailyBoard(chapter, me) {
  const { rows } = await query(`select x.email, coalesce(m.username, x.name) as name, x.stats->'daily' as daily from chapter_members x join members m using (email)
    where x.chapter = $1 and x.ok and x.daily_board and m.active order by 2 limit 250`, [chapter]);
  return rows.map(r => ({ name: r.name, daily: r.daily, you: r.email === me.email }));
}
const owned = async me => (await query('select * from chapters where email = $1', [me.email])).rows[0];
const mustOwn = async me => { const c = await owned(me); if (!c) throw new Http(404, 'You don\'t have a chapter.'); return c; };
async function chapterOf(me) {
  const c = await owned(me);
  if (c) {
    const { rows } = await query('select x.id, x.name, x.ok, x.stats, x.at from chapter_members x join members m using (email) where x.chapter = $1 and m.active order by lower(x.name), x.id', [c.id]);
    return { role: 'advisor', task: c.task, board: await weekBoard(c.id, me), daily: await dailyBoard(c.id, me), name: c.name, advisor: c.advisor, code: c.code, people: rows.filter(r => r.ok).map(r => ({ id: r.id, name: r.name, stats: r.stats })), waiting: rows.filter(r => !r.ok).map(r => ({ id: r.id, name: r.name, at: r.at })) };
  }
  const { rows: [x] } = await query(`select x.ok, x.board, x.daily_board, c.id as chapter, c.task, x.name as mine, c.name, c.advisor, (select count(*)::int from chapter_members y where y.chapter = c.id and y.ok) as size,
    (select coalesce(sum((y.stats->>'week')::int), 0)::int from chapter_members y where y.chapter = c.id and y.ok) as week from chapter_members x join chapters c on c.id = x.chapter where x.email = $1`, [me.email]);
  return x ? { role: x.ok ? 'member' : 'waiting', name: x.name, advisor: x.advisor, mine: x.mine, ...(x.ok && { size: x.size, week: x.week, task: x.task, onBoard: x.board, board: await weekBoard(x.chapter, me), onDaily: x.daily_board, daily: await dailyBoard(x.chapter, me) }) } : { role: null };
}

// ---- AI for roleplays. It costs money, so each person and the whole site have a daily limit. ----
const AI_PER_DAY = Number(process.env.AI_PER_DAY) || 10, AI_SITE_PER_DAY = Number(process.env.AI_SITE_PER_DAY) || 300;
async function ai(me, kind, run) {
  if (!aiOn()) throw new Http(503, 'AI isn\'t set up on this site yet.');
  if (!me.is_admin) await limit(`ai ${kind}:${me.email}`, AI_PER_DAY, 1440, `You've used all ${AI_PER_DAY} for today. More tomorrow.`);
  await limit('ai site', AI_SITE_PER_DAY, 1440, 'The site has used its AI for today. More tomorrow.');
  try { return await run(); } catch (e) { console.error(e.message); throw new Http(502, 'The AI didn\'t answer properly. Try again in a minute.'); }
}
const typed = v => String(v ?? '').slice(0, MAX_TEXT).toWellFormed();
// Other people's scores show only once you have played, and their emails never do.
async function board(code, me) {
  const { rows: [c] } = await query('select * from challenges where code = $1', [String(code || '')]); if (!c) throw new Http(404, GONE);
  const { rows } = await query('select email, name, score, answers from plays where code = $1 order by score desc, at', [c.code]), mine = rows.find(r => r.email === me.email);
  return { code: c.code, by: c.name, yours: c.email === me.email, ids: c.ids, players: rows.length, mine: mine ? mine.score : null, ...(mine && { answers: mine.answers, scores: rows.map(r => ({ name: r.name, score: r.score, you: r === mine })) }) };
}

// ---- Routes. `open` ones work without a login; `admin` ones need the site owner. ----
const routes = {
  'GET /me': { open: true, async run({ me }) { return { me: me ? publicMe(me) : null, ...(me && device(me)) }; } },

  'POST /activity': { async run({ me, body }) {
    if (body.session !== sha256(me.token_hash)) throw new Http(409, 'Account changed.');
    await query('update logins set idle_until = now() + make_interval(secs => $2) where token_hash = $1 and remembered = false and idle_until > now()', [me.token_hash, IDLE_SECONDS]);
    return { ok: true };
  } },

  'GET /me/username': { async run({ me }) { return { username: (await query('select username from members where email = $1', [me.email])).rows[0]?.username || '' }; } },
  // An empty one gives it up.
  'POST /me/username': { async run({ me, body }) {
    const name = String(body.username ?? '').trim().replace(/^@/, '').toLowerCase();
    if (name && !USERNAME.test(name)) throw new Http(400, 'Use 3 to 20 letters, numbers, periods or underscores.');
    if (KEPT.includes(name) && !me.is_admin) throw new Http(409, TAKEN);
    await limit('username:' + me.email, 10, 60, 'That\'s a lot of changes. Try again in an hour.');
    try { await query('update members set username = $2 where email = $1', [me.email, name || null]); } catch (e) { if (e.code === '23505') throw new Http(409, TAKEN); throw e; }
    return { username: name };
  } },

  'GET /me/card': { async run({ me }) { const { rows: [m] } = await query('select public, username from members where email = $1', [me.email]); return { public: m.public, username: m.username || '' }; } },
  'POST /me/card': { async run({ me, body }) {
    await limit('card:' + me.email, 60, 60);
    const on = body.public === true, { rows: [m] } = await query('select username from members where email = $1', [me.email]);
    if (on && !m.username) throw new Http(409, 'Choose a username on your profile first.');
    await query('update members set public = $2, card = $3 where email = $1', [me.email, on, on ? cleanCard(body.card) : null]);
    return { public: on, username: m.username || '' };
  } },
  // Everyone who turned their public profile on, newest activity first.
  'GET /people': { async run({ url, me }) {
    await limit('people:' + me.email, 300, 60, 'That\'s a lot of searching. Try again in an hour.');
    const q = String(url.searchParams.get('q') || '').trim().replace(/^@/, '').toLowerCase().slice(0, 40).replace(/[\\%_]/g, '\\$&');
    const { rows } = await query(`select username, card from members where public and active and username is not null and ($1 = '' or username like '%' || $1 || '%' or lower(card->>'name') like '%' || $1 || '%')
      order by last_seen desc nulls last, username limit 50`, [q]);
    return { list: rows.map(r => ({ username: r.username, card: cleanCard(r.card) })) };
  } },
  'GET /u': { async run({ url, me }) {
    await limit('who:' + me.email, 60, 60, 'That\'s a lot of look-ups. Try again in an hour.');
    const { rows: [m] } = await query('select email, username, card from members where username = $1 and public and active', [String(url.searchParams.get('name') || '').toLowerCase()]);
    if (!m) throw new Http(404, 'No public profile has that username.');
    return { username: m.username, card: cleanCard(m.card), you: m.email === me.email };
  } },

  // Reports and feedback come from anyone. A guest's have no email, and are limited by address and in total.
  'POST /report': { open: true, async run({ me, req, body }) {
    const qid = words(body.qid, 200), reason = words(body.reason, 300); if (!qid || !reason) throw new Http(400, 'Say what is wrong first.');
    await mayReport(me, req);
    await query('insert into reports (email, qid, stem, reason) values ($1, $2, $3, $4) on conflict (email, qid) do update set reason = excluded.reason, at = now()', [me?.email ?? null, qid, words(body.stem, 600), reason]);
    return { ok: true };
  } },
  'POST /feedback': { open: true, async run({ me, req, body }) {
    const text = words(body.text, 280), kind = ['Idea', 'Bug', 'Other'].includes(body.kind) ? body.kind : 'Other'; if (!text) throw new Http(400, 'Write your feedback first.');
    await mayReport(me, req);
    await query('insert into reports (email, qid, stem, reason) values ($1, $2, $3, $4)', [me?.email ?? null, `feedback:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, kind, text]);
    return { ok: true };
  } },
  'GET /reports': { admin: true, async run() { return { list: (await query('select id, email, qid, stem, reason, at from reports order by at desc limit 200')).rows }; } },
  'POST /reports/done': { admin: true, async run({ body }) { await query('delete from reports where id = $1', [count(body.id, 1e15)]); return { ok: true }; } },

  'POST /chapter/board': { async run({ me, body }) { await query('update chapter_members set board = $2 where email = $1 and ok', [me.email, body.on === true]); return chapterOf(me); } },
  // One assignment at a time: so many questions on a topic by a day. An empty topic clears it.
  'POST /chapter/daily': { async run({ me, body }) { await query('update chapter_members set daily_board = $2 where email = $1 and ok', [me.email, body.on === true]); return chapterOf(me); } },
  'POST /chapter/task': { async run({ me, body }) {
    const c = await mustOwn(me), ia = words(body.ia, 60), due = /^\d{4}-\d\d-\d\d$/.test(body.due) ? body.due : '';
    if (ia && !due) throw new Http(400, 'Pick a day.');
    await query('update chapters set task = $2 where id = $1', [c.id, ia ? { ia, n: Math.max(1, count(body.n, 500)), due, set: Date.now() } : null]);
    return chapterOf(me);
  } },

  // Guests study the whole bank too. The limit only slows someone fetching it over and over.
  'GET /bank': { open: true, async run({ me, req }) {
    if (!me) await limit('bank:' + ipOf(req), 300, 15);
    return readBank();
  } },

  // What the sign-in button needs. The one-time code ties Google's answer to this browser.
  'GET /signin': { open: true, async run({ res }) {
    const nonce = newToken();
    res.setHeader('Set-Cookie', cookie(NONCE, nonce, 86400));
    return { clientId: process.env.GOOGLE_CLIENT_ID || null, nonce: sha256(nonce) };
  } },

  'POST /login': { open: true, async run({ req, res, body, me }) {
    await limit(`ip:${ipOf(req)}`, 60, 15);
    const identity = await googleIdentity(body.credential, readCookie(req.headers.cookie, NONCE));
    if (!identity) throw new Http(401, 'Google sign-in didn\'t go through. Reload the page and try again.');
    const { subject } = identity, email = cleanEmail(identity.email), inbox = sameInbox(email);
    // Keep the original email as the internal key for synced records and existing offline copies.
    const find = async () => (await query(`select email, is_admin, active, google_sub, last_seen from members
      where google_sub = $1 or inbox = $2 order by (google_sub = $1) desc nulls last`, [subject, inbox])).rows[0];
    let member = await find();
    if (!member) {
      if (await stored() > JOIN_UNTIL) throw new Http(403, 'GetGlass is full right now, so new people can\'t join yet.');
      await limit('joined today', JOIN_PER_DAY, 1440, 'A lot of new people joined today. Try again tomorrow.');
      await query('insert into members (email, inbox, google_sub) values ($1, $2, $3) on conflict do nothing', [email, inbox, subject]);
      member = await find();
    }
    if (!member?.active) throw new Http(403, 'This account is blocked.');
    if (member.google_sub !== subject) {
      // The owner has checked who this is. It works once, and signs out whoever was using the account before.
      await tx(async c => {
        const { rowCount } = await c.query('update members set google_sub = $1, relink_until = null where email = $2 and inbox = $3 and active and not is_admin and relink_until > now()', [subject, member.email, inbox]);
        if (rowCount) await c.query('delete from logins where email = $1', [member.email]);
      });
      member = await find();
    }
    if (member?.google_sub === null) {
      // A school can recycle addresses. Require an existing session or an independently verified link.
      const firstOwner = member.is_admin && !member.last_seen && (process.env.ADMIN_EMAIL || '').split(',').some(e => sameInbox(e.trim()) === inbox);
      const existingLogin = me?.email === member.email && me.remembered === null;
      if (!inbox.endsWith('@gmail.com') && !firstOwner && !existingLogin) {
        throw new Http(403, 'Verify your account from a browser where you are still signed in, or contact the site owner to recover your progress.');
      }
      await query('update members set google_sub = $1 where email = $2 and google_sub is null', [subject, member.email]);
      member = await find();
    }
    if (!member?.active || member.google_sub !== subject) throw new Http(403, 'This address belongs to another study account. Contact the site owner.');
    const remember = body.remember === true;
    const session = await signIn(res, member.email, remember, me);
    return { me: publicMe(member), remember, session };
  } },

  'POST /logout': { open: true, async run({ req, res, body }) {
    const t = readCookie(req.headers.cookie, LOGIN);
    if (t && body.session && body.session !== sha256(sha256(t))) return { ok: true };
    if (t) await query('delete from logins where token_hash = $1', [sha256(t)]);
    res.setHeader('Set-Cookie', cookie(LOGIN, '', 0));
    return { ok: true };
  } },

  // Everything of yours that changed after `since`, in order. Deleted items come back with body null.
  'GET /docs': { async run({ url, me }) {
    const since = /^\d{1,18}$/.test(url.searchParams.get('since') || '') ? url.searchParams.get('since') : '0';
    // Pages are cut by size as well as count, because Vercel refuses responses over 4.5 MB.
    const { rows } = await query(
      `select * from (
         select coll, id, body, seq, bytes, sum(bytes) over (order by seq) as run, count(*) over () as n
         from (select * from docs where email = $1 and seq > $2 order by seq limit ${PAGE}) p
       ) q where run - bytes < 3000000 order by seq`, [me.email, since]);
    await traffic(me, rows.reduce((n, r) => n + r.bytes, 0));
    const n = rows.length ? Number(rows[0].n) : 0;
    return { docs: rows.map(r => [r.coll, r.id, r.body]), seq: n ? String(rows[rows.length - 1].seq) : since, more: n === PAGE || rows.length < n };
  } },

  // Save many items at once: {puts: [[coll, doc]], dels: [[coll, id]]}
  'POST /docs': { async run({ body, me }) {
    const rows = new Map();
    const add = (coll, id, text) => {
      if (!COLLS.has(coll) || typeof id !== 'string' || !id || id.length > 200) throw new Http(400, 'Unknown kind of item.');
      if (text && text.length > MAX_DOC) throw new Http(413, 'One of these items is too large to save.');
      rows.set(coll + '\n' + id, { coll, id, text });
    };
    const pairs = v => { const l = Array.isArray(v) ? v : []; if (!l.every(Array.isArray)) throw new Http(400, 'That request could not be read.'); return l; };
    for (const [coll, id] of pairs(body.dels)) add(coll, id, null);
    // Some PDFs contain NUL characters or broken emoji, which Postgres can't store in JSON.
    const clean = (k, v) => typeof v === 'string' ? v.replaceAll('\0', '').toWellFormed() : v;
    for (const [coll, doc] of pairs(body.puts)) add(coll, doc?.id, JSON.stringify(doc, clean));
    const list = [...rows.values()];
    if (!list.length) return { saved: 0, kept: [] };
    if (list.length > 5000) throw new Http(413, 'That is too much to save at once.');
    if (!me.is_admin) await limit('sync:' + me.email, 1200, 1, 'Too many saves. Try again in a minute.');
    const incoming = list.reduce((n, r) => n + (r.text ? Buffer.byteLength(r.text) : Buffer.byteLength(r.id) + 128), 0);
    await traffic(me, incoming);
    if (!me.is_admin && incoming > BIG && await stored() > BIG_SAVES_UNTIL) throw new Http(507, 'The site is almost full, so it can\'t take new imports right now. Your answers still save.');
    return tx(async c => {
      // One save at a time per person, so `seq` order is also the order saves became visible.
      await c.query('select pg_advisory_xact_lock(72420, hashtext($1))', [me.email]);
      // Include old deletion markers too. Offline clients still need them to catch up.
      const usage = async () => Number((await c.query(
        'select coalesce(sum(bytes + 128 + octet_length(coll) + octet_length(id)), 0) as n from docs where email = $1',
        [me.email])).rows[0].n);
      const before = await usage();
      const last = async () => String((await c.query('select coalesce(max(seq), 0) as s from docs where email = $1', [me.email])).rows[0].s);
      const prev = await last();
      const { rows: done } = await c.query(
        `insert into docs (email, coll, id, body, bytes, seq)
         select $1, t.coll, t.id, t.body::jsonb, coalesce(octet_length(t.body), 0), nextval('docs_seq_no')
         from unnest($2::text[], $3::text[], $4::text[]) as t(coll, id, body)
         on conflict (email, coll, id) do update set body = excluded.body, bytes = excluded.bytes, seq = excluded.seq
         -- An old tab must not wipe answers that another device already added to the same practice set.
         where not (docs.coll = 'sessions' and excluded.body is not null and docs.body is not null
           and jsonb_array_length(case jsonb_typeof(docs.body->'items') when 'array' then docs.body->'items' else '[]' end)
             > jsonb_array_length(case jsonb_typeof(excluded.body->'items') when 'array' then excluded.body->'items' else '[]' end))
         returning coll, id`,
        [me.email, list.map(r => r.coll), list.map(r => r.id), list.map(r => r.text)]);
      // Check what actually changed under the account lock. A rejected batch rolls back.
      const after = await usage();
      if (after > before && after > (me.is_admin ? OWNER_QUOTA : QUOTA)) {
        throw new Http(507, 'Your account is full. Remove a source you no longer need, then try again.');
      }
      const ok = new Set(done.map(r => r.coll + '\n' + r.id));
      const lost = list.filter(r => !ok.has(r.coll + '\n' + r.id));
      const kept = lost.length ? (await c.query('select coll, id, body from docs where email = $1 and coll = $2 and id = any($3)', [me.email, 'sessions', lost.map(r => r.id)])).rows : [];
      // prev and seq let a device that was up to date skip downloading its own save.
      return { saved: done.length, prev, seq: await last(), kept: kept.map(r => [r.coll, r.id, r.body]) };
    });
  } },

  // ---- Friend challenges: ten of the site's own questions, the same for everyone with the link. Kept for 60 days. ----
  'POST /challenge': { async run({ body, me }) {
    const name = nickname(body.name);
    await limit('challenge:' + me.email, 20, 1440, 'That\'s a lot of challenges for one day. Try again tomorrow.');
    await query(`delete from challenges where at < now() - interval '60 days'`);
    const ids = OWN.map(q => q.id); for (let i = ids.length - 1; i > 0; i--) { const j = randomInt(i + 1); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    const code = newToken().slice(0, 12);
    let invited = null;
    const to = words(body.to, 21).replace(/^@/, '').toLowerCase();
    if (to) { invited = (await query('select email from members where username = $1 and active', [to])).rows[0]?.email; if (!invited) throw new Http(404, 'Nobody has that username.'); }
    await query('insert into challenges (code, email, name, ids, invited) values ($1, $2, $3, $4, $5)', [code, me.email, name, ids.slice(0, 10), invited]);
    return { code };
  } },
  'GET /challenge': { async run({ url, me }) { return board(url.searchParams.get('c'), me); } },
  'GET /challenges': { async run({ me }) {
    const { rows } = await query(`select c.code, c.name, c.at, c.email = $1 as yours, p.score, (select count(*)::int from plays x where x.code = c.code) as players
      from challenges c left join plays p on p.code = c.code and p.email = $1 where c.email = $1 or p.email = $1 or c.invited = $1 order by c.at desc limit 30`, [me.email]);
    return { list: rows.map(r => ({ code: r.code, by: r.name, at: r.at, yours: r.yours, mine: r.score, players: r.players })) };
  } },
  'POST /challenge/play': { async run({ body, me }) {
    const name = nickname(body.name), code = String(body.code || ''), { rows: [c] } = await query('select ids, (select count(*)::int from plays p where p.code = c.code) as n from challenges c where code = $1', [code]);
    if (!c) throw new Http(404, GONE);
    if (c.n >= 100) throw new Http(403, 'This challenge is full.');
    const given = Object.fromEntries(c.ids.map(id => [id, /^[A-D]$/.test(body.answers?.[id]) ? body.answers[id] : '']));
    const score = c.ids.filter(id => OWN.find(q => q.id === id)?.answer === given[id]).length;
    await query('insert into plays (code, email, name, score, answers) values ($1, $2, $3, $4, $5) on conflict do nothing', [code, me.email, name, score, given]); // the first try counts
    return board(code, me);
  } },

  'GET /chapter': { async run({ me }) { return chapterOf(me); } },
  // What a link leads to, shown before anyone joins.
  'GET /chapter/look': { async run({ url, me }) {
    await limit('look:' + me.email, 60, 60);
    const { rows: [c] } = await query('select name, advisor from chapters where code = $1', [String(url.searchParams.get('j') || '')]); if (!c) throw new Http(404, NO_CHAPTER);
    return { name: c.name, advisor: c.advisor };
  } },
  'POST /chapter': { async run({ body, me }) {
    const name = nickname(body.name, 60), advisor = nickname(body.advisor, 40);
    await limit('chapter:' + me.email, 10, 1440, 'That\'s a lot of chapters for one day. Try again tomorrow.');
    if ((await chapterOf(me)).role) throw new Http(409, 'You\'re already in a chapter. Leave it first.');
    await query('insert into chapters (code, email, name, advisor) values ($1, $2, $3, $4) on conflict do nothing', [newToken().slice(0, 12), me.email, name, advisor]);
    return chapterOf(me);
  } },
  'POST /chapter/join': { async run({ body, me }) {
    const name = nickname(body.name, 40);
    await limit('join:' + me.email, 20, 1440);
    const { rows: [c] } = await query('select id, (select count(*)::int from chapter_members x where x.chapter = c.id) as n from chapters c where code = $1', [String(body.code || '')]);
    if (!c) throw new Http(404, NO_CHAPTER); if (c.n >= CHAPTER_MAX) throw new Http(403, 'This chapter is full.');
    if (await owned(me)) throw new Http(409, 'You run a chapter. Delete it before joining another.');
    const { rowCount } = await query('insert into chapter_members (chapter, email, name) values ($1, $2, $3) on conflict (email) do nothing', [c.id, me.email, name]);
    if (!rowCount) throw new Http(409, 'You\'re already in a chapter. Leave it first.');
    return chapterOf(me);
  } },
  'POST /chapter/leave': { async run({ me }) { await query('delete from chapter_members where email = $1', [me.email]); return { role: null }; } },
  // The advisor's side. Each finds the chapter by who is asking, so nobody can reach into another one.
  'POST /chapter/allow': { async run({ body, me }) { const c = await mustOwn(me); await query('update chapter_members set ok = true where chapter = $1 and id = $2', [c.id, count(body.id, 1e15)]); return chapterOf(me); } },
  'POST /chapter/remove': { async run({ body, me }) { const c = await mustOwn(me); await query('delete from chapter_members where chapter = $1 and id = $2', [c.id, count(body.id, 1e15)]); return chapterOf(me); } },
  'POST /chapter/link': { async run({ me }) { const c = await mustOwn(me); await query('update chapters set code = $2 where id = $1', [c.id, newToken().slice(0, 12)]); return chapterOf(me); } },
  'POST /chapter/delete': { async run({ me }) { const c = await mustOwn(me); await query('delete from chapters where id = $1', [c.id]); return { role: null }; } },
  // A member's own summary. Nothing is kept until the advisor has let them in.
  'POST /chapter/stats': { async run({ body, me }) {
    await limit('stats:' + me.email, 120, 60);
    const { rowCount } = await query('update chapter_members set stats = $2, stats_at = now() where email = $1 and ok', [me.email, cleanStats(body.stats)]);
    return { ok: !!rowCount };
  } },

  'GET /roleplay': { async run() { return { ai: aiOn(), perDay: AI_PER_DAY }; } },
  'POST /roleplay/questions': { async run({ body, me }) {
    const sc = cleanScenario(body.scenario); if (!sc) throw new Http(400, 'That roleplay could not be read.');
    return { questions: await ai(me, 'questions', () => questions(sc)) };
  } },
  // Where to book a tutor, such as a Cal.com page. Set TUTORING_URL to turn it on.
  'GET /tutoring': { async run() { const u = process.env.TUTORING_URL || ''; return { url: /^https:\/\/[^\s"'<>]+$/.test(u) ? u : null }; } },
  'POST /roleplay/grade': { async run({ body, me }) {
    const sc = cleanScenario(body.scenario); if (!sc) throw new Http(400, 'That roleplay could not be read.');
    const answer = typed(body.answer); if (answer.trim().length < 40) throw new Http(400, 'Write a little more first, so there is something to score.');
    return ai(me, 'grade', () => grade(sc, { answer, notes: typed(body.notes), replies: sc.questions.map((_, i) => typed(body.replies?.[i]).slice(0, 2000)) }));
  } },
  'POST /roleplay/new': { async run({ body, me }) {
    const level = LEVELS.includes(body.level) ? body.level : 'Association';
    return { scenario: await ai(me, 'new', () => write({ level, event: typed(body.event).slice(0, 80), about: typed(body.about).slice(0, 200) })) };
  } },
  'POST /roleplay/read': { async run({ body, me }) {
    const pdf = String(body.pdf || ''), level = LEVELS.includes(body.level) ? body.level : 'Association';
    if (!/^JVBERi[A-Za-z0-9+/]+=*$/.test(pdf)) throw new Http(400, 'Pick a PDF file.');
    const scenario = await ai(me, 'read', () => read({ level, pdf })); if (!scenario) throw new Http(422, 'No roleplay was found in that PDF. You can paste it in instead.');
    return { scenario };
  } },

  // Removes everything the site has about you, at once and for good. Signing in again later starts an empty account.
  'POST /me/delete': { async run({ res, body, me }) {
    if (me.is_admin) throw new Http(400, 'You run this site, so your account can\'t be deleted here.');
    if (cleanEmail(body.email) !== me.email) throw new Http(400, 'That isn\'t the account you are signed in to.');
    await query('delete from members where email = $1 and not is_admin', [me.email]); // the rest goes with it
    res.setHeader('Set-Cookie', cookie(LOGIN, '', 0));
    return { ok: true };
  } },

  'GET /members': { admin: true, async run() {
    const { rows } = await query(
      `select m.email, m.is_admin, m.active, m.last_seen is not null as joined, m.last_seen, coalesce(m.relink_until > now(), false) as relink,
         (select count(*)::int from docs d where d.email = m.email and d.coll = 'sessions' and (d.body->'items'->0 is not null or d.body->'marks' is not null)) as sessions, -- the ones History shows
         (select coalesce(sum(bytes + 128 + octet_length(coll) + octet_length(id)), 0)::bigint from docs d where d.email = m.email) as bytes
       from members m order by m.is_admin desc, m.created_at, m.email`);
    return { members: rows.map(r => ({ email: r.email, admin: r.is_admin, active: r.active, joined: r.joined, relink: r.relink, lastSeen: r.last_seen, sessions: r.sessions, bytes: Number(r.bytes) })) };
  } },

  'POST /members/unblock': { admin: true, async run({ body }) {
    await query('update members set active = true where email = $1', [cleanEmail(body.email)]);
    return { ok: true };
  } },

  // For someone locked out because their Google account isn't the linked one, or was never linked.
  'POST /members/relink': { admin: true, async run({ body, me }) {
    const email = cleanEmail(body.email);
    if (email === me.email) throw new Http(400, 'You can\'t relink yourself.');
    const { rowCount } = await query('update members set relink_until = case when $2 then null else now() + make_interval(days => $3) end where email = $1 and active and not is_admin', [email, body.cancel === true, RELINK_DAYS]);
    if (!rowCount) throw new Http(404, 'That account can\'t be relinked.');
    return { ok: true };
  } },

  'POST /members/block': { admin: true, async run({ body, me }) {
    const email = cleanEmail(body.email);
    if (email === me.email) throw new Http(400, 'You can\'t block yourself.');
    await tx(async c => {
      await c.query('update members set active = false, relink_until = null where email = $1', [email]);
      await c.query('delete from logins where email = $1', [email]);
    });
    return { ok: true };
  } },

  'POST /members/delete': { admin: true, async run({ body, me }) {
    const email = cleanEmail(body.email);
    if (email === me.email) throw new Http(400, 'You can\'t delete yourself.');
    // The empty blocked entry stays, or they could simply sign in again.
    await tx(async c => {
      await c.query('update members set active = false, relink_until = null, username = null, public = false, card = null where email = $1', [email]);
      await c.query('delete from logins where email = $1', [email]);
      for (const t of ['reports', 'docs', 'plays', 'challenges', 'chapter_members', 'chapters']) await c.query(`delete from ${t} where email = $1`, [email]);
    });
    return { ok: true };
  } },
};

export default async function handler(req, res) {
  const send = (status, data) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-store');
    if (Buffer.isBuffer(data)) {
      res.setHeader('Content-Encoding', 'gzip');
      res.end(data);
    } else res.end(JSON.stringify(data));
  };
  try {
    const url = new URL(req.url, 'http://localhost');
    if (isPreview(process.env)) return send(...preview(req.method, url.pathname.replace(/^\/api/, '')));
    const route = routes[`${req.method} ${url.pathname.replace(/^\/api/, '')}`];
    if (!route) throw new Http(404, 'Not found.');
    if (req.method !== 'GET') {
      // Other sites can't post here with your login.
      const origin = req.headers.origin, host = req.headers['x-forwarded-host'] || req.headers.host;
      let same = false; try { same = new URL(origin).host === host; } catch { /* not a URL */ }
      if (!same) throw new Http(403, 'Request refused.');
      if (!/^application\/json/i.test(req.headers['content-type'] || '')) throw new Http(415, 'Send JSON.');
    }
    await ensureSchema();
    const me = await whoIs(req);
    if (!route.open && !me) throw new Http(401, 'Please sign in.');
    if (route.admin && !me.is_admin) throw new Http(403, 'Only the site owner can do that.');
    // Old tabs keep their local account even when a different login cookie arrives.
    if (url.pathname.replace(/^\/api/, '') === '/docs' && req.headers['x-study-account'] !== encodeURIComponent(me.email)) {
      throw new Http(409, 'Account changed. Reload GetGlass before syncing.');
    }
    let body = {};
    if (req.method !== 'GET') { try { body = await readBody(req); } catch (e) { throw e instanceof Http ? e : new Http(400, 'That request could not be read.'); } }
    send(200, await route.run({ req, res, url, body, me }));
  } catch (e) {
    if (e instanceof Http) return send(e.status, { error: e.message });
    console.error(e);
    send(500, { error: 'Something went wrong on the server. Try again in a moment.' });
  }
}
