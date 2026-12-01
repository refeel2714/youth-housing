// 카카오 로그인·계정 관심 목록 통합 테스트. TEST_DATABASE_URL 이 있을 때만 돈다. 카카오 호출은 가짜로 바꿔 끼운다.
import type { MeResponse } from '@yh/schema';
import postgres from 'postgres';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { KakaoUser } from '../src/auth/kakao.js';

const url = process.env.TEST_DATABASE_URL;
const kakao = { restKey: 'rest', clientSecret: 'secret', redirectUri: 'http://localhost/api/auth/kakao/callback' };
const ORIGIN = 'http://localhost';

describe.skipIf(!url)('kakao login + /api/me (DB)', () => {
  const sql = postgres(url ?? '', { max: 2, onnotice: () => {} });
  let nextUser: KakaoUser = { id: '900000001', nickname: '테스트', email: 'a@example.com' };
  const codes: string[] = [];
  const app = createApp({
    sql: () => sql, showUnverified: false, kakao,
    fetchKakaoUser: async (_cfg, code) => { codes.push(code); if (code === 'bad') throw new Error('nope'); return nextUser; },
  });
  const ids: Record<string, string> = {};

  /** 로그인 흐름을 끝까지 돌려 세션 쿠키를 받는다 */
  async function signIn(): Promise<string> {
    const start = await app.request('/api/auth/kakao');
    expect(start.status).toBe(302);
    const loc = new URL(start.headers.get('location')!);
    expect(loc.host).toBe('kauth.kakao.com');
    const state = loc.searchParams.get('state')!;
    const stateCookie = start.headers.get('set-cookie')!.split(';')[0]!;
    const cb = await app.request(`/api/auth/kakao/callback?code=ok&state=${state}`, { headers: { cookie: stateCookie } });
    expect(cb.status).toBe(302);
    expect(cb.headers.get('location')).toBe('/settings?login=ok');
    const sid = cb.headers.getSetCookie().find(c => c.startsWith('yh_sid='))!;
    expect(sid).toMatch(/HttpOnly/i);
    return sid.split(';')[0]!;
  }
  const me = async (cookie?: string) => {
    const res = await app.request('/api/me', { headers: cookie ? { cookie } : {} });
    expect(res.status).toBe(200);
    return (await res.json()) as MeResponse;
  };
  const put = (cookie: string, body: unknown, origin: string | null = ORIGIN) => app.request('/api/me/watches', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', cookie, ...(origin ? { origin } : {}) },
    body: JSON.stringify(body),
  });

  beforeAll(async () => {
    const conn = await sql.reserve();
    await conn.file(fileURLToPath(new URL('../../../supabase/dev-fixtures.sql', import.meta.url)));
    conn.release();
    for (const r of await sql<{ id: string; external_id: string }[]>`select id, external_id from notices where external_id like 'DEV-%'`) {
      ids[r.external_id] = r.id;
    }
    const [c] = await sql<{ id: string }[]>`select id from complexes where name = '[예시] 영통 행복주택'`;
    ids.complex = c!.id;
  });
  afterAll(async () => {
    await sql`delete from users where auth_provider = 'kakao' and provider_key like '9000000%'`;
    await sql.end();
  });

  it('로그인 안 하면 user 가 null, 로그인 가능 여부는 알려 준다', async () => {
    const r = await me();
    expect(r).toEqual({ loginAvailable: true, user: null, watches: null });
  });

  it('state 가 다르거나 카카오가 실패하면 로그인하지 않는다', async () => {
    const start = await app.request('/api/auth/kakao');
    const stateCookie = start.headers.get('set-cookie')!.split(';')[0]!;
    const wrong = await app.request('/api/auth/kakao/callback?code=ok&state=xxxxxxxxxxxxxxxxxxxxxxxx', { headers: { cookie: stateCookie } });
    expect(wrong.headers.get('location')).toBe('/settings?login=fail');
    expect(wrong.headers.getSetCookie().some(c => c.startsWith('yh_sid=') && !c.startsWith('yh_sid=;'))).toBe(false);
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const bad = await app.request(`/api/auth/kakao/callback?code=bad&state=${state}`, { headers: { cookie: stateCookie } });
    expect(bad.headers.get('location')).toBe('/settings?login=fail');
    const cancel = await app.request('/api/auth/kakao/callback?error=access_denied', { headers: { cookie: stateCookie } });
    expect(cancel.headers.get('location')).toBe('/settings?login=cancel');
  });

  it('로그인 → 관심 목록 저장·바꾸기 → 로그아웃', async () => {
    const cookie = await signIn();
    let r = await me(cookie);
    expect(r.user).toMatchObject({ provider: 'kakao', displayName: '테스트', email: 'a@example.com' });
    expect(r.watches).toEqual({ notices: [], complexes: [], regionCodes: [] });

    // 없는 공고 id·지역은 건너뛴다
    let res = await put(cookie, {
      noticeIds: [ids['DEV-001']!.toUpperCase(), '00000000-0000-4000-8000-000000000000'],
      complexIds: [ids.complex], regionCodes: ['41000', '99999'],
    });
    expect(res.status).toBe(204);
    r = await me(cookie);
    expect(r.watches!.notices.map(n => n.id)).toEqual([ids['DEV-001']]);
    expect(r.watches!.notices[0]!.title).toContain('동대문');
    expect(r.watches!.complexes).toEqual([{ id: ids.complex, name: '[예시] 영통 행복주택' }]);
    expect(r.watches!.regionCodes).toEqual(['41000']);

    // 통째로 바꾸기: 빠진 항목은 지워진다
    res = await put(cookie, { noticeIds: [ids['DEV-002']], regionCodes: [] });
    expect(res.status).toBe(204);
    r = await me(cookie);
    expect(r.watches).toEqual({ notices: [{ id: ids['DEV-002'], title: expect.any(String) }], complexes: [], regionCodes: [] });

    // 진단 조건 같은 다른 필드는 받지 않는다
    expect((await put(cookie, { noticeIds: [], incomeBand: 'i1' })).status).toBe(400);
    // 다른 사이트에서 온 요청·Origin 없는 요청은 막는다
    expect((await put(cookie, { noticeIds: [] }, 'https://evil.example')).status).toBe(403);
    expect((await put(cookie, { noticeIds: [] }, null)).status).toBe(403);

    const out = await app.request('/api/auth/logout', { method: 'POST', headers: { cookie, origin: ORIGIN } });
    expect(out.status).toBe(204);
    expect((await me(cookie)).user).toBeNull();
    expect((await put(cookie, { noticeIds: [] })).status).toBe(401);
  });

  it('다시 로그인하면 같은 계정, 이메일 동의를 안 했으면 기존 이메일 유지', async () => {
    nextUser = { id: '900000001', nickname: '새이름', email: null };
    const cookie = await signIn();
    const r = await me(cookie);
    expect(r.user).toMatchObject({ displayName: '새이름', email: 'a@example.com' });
    expect(r.watches!.notices.map(n => n.id)).toEqual([ids['DEV-002']]);
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int n from users where provider_key = '900000001'`;
    expect(n).toBe(1);
  });

  it('탈퇴하면 계정·세션·관심 목록이 지워진다', async () => {
    nextUser = { id: '900000002', nickname: null, email: null };
    const cookie = await signIn();
    await put(cookie, { regionCodes: ['11000'] });
    const res = await app.request('/api/me', { method: 'DELETE', headers: { cookie, origin: ORIGIN } });
    expect(res.status).toBe(204);
    expect((await me(cookie)).user).toBeNull();
    const rows = await sql`select 1 from users where provider_key = '900000002'`;
    expect(rows.length).toBe(0);
  });

  it('로그인 키가 없으면 버튼을 숨기고, 로그인 주소는 설정 화면으로 돌려보낸다', async () => {
    const off = createApp({ sql: () => sql, kakao: null });
    const res = await off.request('/api/me');
    expect(((await res.json()) as MeResponse).loginAvailable).toBe(false);
    const go = await off.request('/api/auth/kakao');
    expect(go.headers.get('location')).toBe('/settings?login=off');
  });
});
