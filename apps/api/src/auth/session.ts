// 로그인 세션. 쿠키에는 무작위 토큰, DB(sessions)에는 그 sha256 만 둔다. 30일, 로그인할 때 만료된 행을 정리한다.
import type { Sql } from '@yh/db';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createHash, randomBytes } from 'node:crypto';

export const SESSION_COOKIE = 'yh_sid';
export const SESSION_DAYS = 30;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

const hash = (token: string) => createHash('sha256').update(token).digest();

export const isHttps = (c: Context) =>
  new URL(c.req.url).protocol === 'https:' || c.req.header('x-forwarded-proto') === 'https';

export interface SessionUser { userId: string }

export async function startSession(sql: Sql, c: Context, userId: string): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  await sql`delete from sessions where expires_at < now()`;
  await sql`
    insert into sessions (token_hash, user_id, client, expires_at)
    values (${hash(token)}, ${userId}, 'web', now() + make_interval(days => ${SESSION_DAYS}))`;
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'Lax', path: '/', maxAge: SESSION_DAYS * 24 * 60 * 60, secure: isHttps(c),
  });
}

/** 쿠키의 세션이 살아 있으면 사용자 id. 쿠키가 없으면 DB 를 보지 않는다 */
export async function currentUser(sql: Sql, c: Context): Promise<SessionUser | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token || !TOKEN_RE.test(token)) return null;
  const [row] = await sql<{ user_id: string }[]>`
    select user_id from sessions where token_hash = ${hash(token)} and expires_at > now()`;
  return row ? { userId: row.user_id } : null;
}

export async function endSession(sql: Sql, c: Context): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE);
  if (token && TOKEN_RE.test(token)) await sql`delete from sessions where token_hash = ${hash(token)}`;
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure: isHttps(c) });
}

export const clearSessionCookie = (c: Context) => deleteCookie(c, SESSION_COOKIE, { path: '/', secure: isHttps(c) });
