// 웹 카카오 로그인.
//   GET  /api/auth/kakao           카카오 동의 화면으로 보냄(state 쿠키)
//   GET  /api/auth/kakao/callback  인가 코드 → 회원 찾기/만들기 → 세션 쿠키 → /settings?login=ok|cancel|fail
//   POST /api/auth/logout          세션 지우기 → 204
import { db, type Sql } from '@yh/db';
import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { allowedOrigin } from '../lib/request.js';
import { authorizeUrl, fetchKakaoUser, type KakaoConfig, type KakaoUser } from './kakao.js';
import { endSession, isHttps, startSession } from './session.js';

export interface AuthDeps {
  sql?: () => Sql;
  kakao: KakaoConfig | null;
  /** 테스트에서 카카오 호출을 바꿔 끼운다 */
  fetchKakaoUser?: (cfg: KakaoConfig, code: string) => Promise<KakaoUser>;
}

const STATE_COOKIE = 'yh_oauth';
const done = (result: 'ok' | 'cancel' | 'fail' | 'off') => `/settings?login=${result}`;

function sameState(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/** 카카오 회원을 users 에 넣거나 찾는다. 이메일은 새로 받은 값이 있을 때만 바꾼다 */
export async function upsertKakaoUser(sql: Sql, u: KakaoUser): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    insert into users (auth_provider, provider_key, email, display_name, last_login_at)
    values ('kakao', ${u.id}, ${u.email}, ${u.nickname}, now())
    on conflict (auth_provider, provider_key) do update
      set email = coalesce(excluded.email, users.email),
          display_name = coalesce(excluded.display_name, users.display_name),
          last_login_at = now()
    returning id`;
  return row!.id;
}

export function authRoutes(deps: AuthDeps) {
  const sql = deps.sql ?? db;
  const fetchUser = deps.fetchKakaoUser ?? fetchKakaoUser;
  const r = new Hono();

  r.get('/kakao', c => {
    if (!deps.kakao) return c.redirect(done('off'), 302);
    const state = randomBytes(18).toString('base64url');
    setCookie(c, STATE_COOKIE, state, { httpOnly: true, sameSite: 'Lax', path: '/api/auth', maxAge: 600, secure: isHttps(c) });
    return c.redirect(authorizeUrl(deps.kakao, state), 302);
  });

  r.get('/kakao/callback', async c => {
    if (!deps.kakao) return c.redirect(done('off'), 302);
    const expected = getCookie(c, STATE_COOKIE);
    deleteCookie(c, STATE_COOKIE, { path: '/api/auth', secure: isHttps(c) });
    // 동의 화면에서 취소하면 error=access_denied 로 돌아온다
    if (c.req.query('error')) return c.redirect(done('cancel'), 302);
    const code = c.req.query('code');
    if (!code || code.length > 512 || !sameState(expected, c.req.query('state'))) return c.redirect(done('fail'), 302);
    let user: KakaoUser;
    try {
      user = await fetchUser(deps.kakao, code);
    } catch (e) {
      console.error('kakao login failed:', (e as Error).message);
      return c.redirect(done('fail'), 302);
    }
    const userId = await upsertKakaoUser(sql(), user);
    await startSession(sql(), c, userId);
    return c.redirect(done('ok'), 302);
  });

  r.post('/logout', async c => {
    if (!allowedOrigin(c)) return c.json({ error: '잘못된 요청입니다' }, 403);
    await endSession(sql(), c);
    return c.body(null, 204);
  });

  return r;
}
