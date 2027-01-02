// Postgres access. One pool per server instance, and the tables are created on first use.
import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';
import { sameInbox } from './auth.js';

let pool = null, ready = null;

const SCHEMA = `
create table if not exists members (
  email text primary key,
  is_admin boolean not null default false,
  active boolean not null default true,
  inbox text not null unique, -- the email as Gmail compares it (see sameInbox)
  created_at timestamptz not null default now(),
  last_seen timestamptz
);
create table if not exists logins (
  token_hash text primary key,
  email text not null references members(email) on delete cascade,
  expires_at timestamptz not null
);
alter table members add column if not exists google_sub text;
create unique index if not exists members_google_sub on members(google_sub);
-- Until this passes, the next Google account to sign in with this address is linked to it. Only the owner sets it.
alter table members add column if not exists relink_until timestamptz;
-- A NULL mode identifies a login created before device preferences existed.
alter table logins add column if not exists remembered boolean;
alter table logins add column if not exists idle_until timestamptz;
create index if not exists logins_email on logins(email);
-- Chosen on the profile. Kept in small letters, so no two can differ only by case.
alter table members add column if not exists username text;
create unique index if not exists members_username on members(username);
create table if not exists docs (
  email text not null references members(email) on delete cascade,
  coll text not null,
  id text not null,
  body jsonb,
  bytes integer not null default 0,
  seq bigint not null,
  primary key (email, coll, id)
);
create index if not exists docs_seq on docs(email, seq);
create sequence if not exists docs_seq_no;
create table if not exists attempts (
  key text primary key,
  n integer not null,
  reset_at timestamptz not null
);
create table if not exists challenges (
  code text primary key,
  email text not null references members(email) on delete cascade,
  name text not null,
  ids text[] not null,
  at timestamptz not null default now()
);
create table if not exists plays (
  code text not null references challenges(code) on delete cascade,
  email text not null references members(email) on delete cascade,
  name text not null,
  score integer not null,
  answers jsonb not null,
  at timestamptz not null default now(),
  primary key (code, email)
);
-- A chapter belongs to the advisor who made it. People ask to join with its link, and count once the advisor lets them in.
create table if not exists chapters (
  id bigserial primary key,
  code text not null unique,
  email text not null unique references members(email) on delete cascade,
  name text not null,
  advisor text not null,
  at timestamptz not null default now()
);
create table if not exists chapter_members (
  id bigserial primary key,
  chapter bigint not null references chapters(id) on delete cascade,
  email text not null unique references members(email) on delete cascade,
  name text not null,
  ok boolean not null default false,
  stats jsonb,
  stats_at timestamptz,
  at timestamptz not null default now()
);
create index if not exists chapter_members_chapter on chapter_members(chapter);
-- All off until someone turns them on.
alter table members add column if not exists public boolean not null default false;
alter table members add column if not exists card jsonb;
alter table chapter_members add column if not exists board boolean not null default false;
alter table chapter_members add column if not exists daily_board boolean not null default false; -- its own yes
alter table chapters add column if not exists task jsonb;
alter table challenges add column if not exists invited text references members(email) on delete set null;
create table if not exists reports (
  id bigserial primary key,
  email text not null references members(email) on delete cascade,
  qid text not null,
  stem text not null,
  reason text not null,
  at timestamptz not null default now(),
  unique (email, qid)
);
alter table reports alter column email drop not null;`;

export function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is not set');
    pool = new pg.Pool({ connectionString, max: 5, idleTimeoutMillis: 5000 });
    attachDatabasePool(pool);
  }
  return pool;
}

export async function tx(fn) {
  const c = await getPool().connect();
  try {
    await c.query('begin');
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally { c.release(); }
}

export function ensureSchema() {
  if (!ready) ready = init().catch(e => { ready = null; throw e; });
  return ready;
}

async function init() {
  await tx(async c => {
    await c.query('select pg_advisory_xact_lock(72419)');
    await c.query(SCHEMA);
    // The site's owners come from the hosting settings: one address, or several with commas between them.
    for (const email of (process.env.ADMIN_EMAIL || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean))
      await c.query(`insert into members (email, inbox, is_admin) values ($1, $2, true) on conflict (inbox) do update set is_admin = true, active = true`, [email, sameInbox(email)]);
  });
}

export async function closePool() { const p = pool; pool = null; ready = null; if (p) await p.end(); }
export const query = (text, params) => getPool().query(text, params);
