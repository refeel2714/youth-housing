// 로그인한 사람의 계정과 관심 목록. 진단 조건(나이·소득·자산)은 계정에 저장하지 않는다(기기에만).
//   GET    /api/me           { loginAvailable, user, watches } — 쿠키가 없으면 DB 를 보지 않는다
//   PUT    /api/me/watches   { noticeIds, regionCodes, complexIds } → 204 (목록 통째로 바꿈)
//   DELETE /api/me           탈퇴: 계정·세션·관심 목록을 지움 → 204
import { db, type Sql } from '@yh/db';
import { meWatches, type MeResponse, type MeWatches } from '@yh/schema';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { clearSessionCookie, currentUser } from '../auth/session.js';
import { allowedOrigin } from '../lib/request.js';

export interface MeDeps {
  sql?: () => Sql;
  loginAvailable: boolean;
}

export async function loadMe(sql: Sql, userId: string): Promise<Pick<MeResponse, 'user' | 'watches'> | null> {
  const [u] = await sql<{ auth_provider: 'kakao' | 'toss' | 'email'; display_name: string | null; email: string | null; created_at: Date }[]>`
    select auth_provider, display_name, email, created_at from users where id = ${userId}`;
  if (!u) return null;
  const notices = await sql<{ id: string; title: string }[]>`
    select n.id, n.title from watches w join notices n on n.id = w.notice_id
    where w.user_id = ${userId} order by w.created_at desc, w.id desc`;
  const complexes = await sql<{ id: string; name: string }[]>`
    select c.id, c.name from watches w join complexes c on c.id = w.complex_id
    where w.user_id = ${userId} order by w.created_at desc, w.id desc`;
  const regions = await sql<{ region_code: string }[]>`
    select region_code from watches where user_id = ${userId} and region_code is not null order by created_at, id`;
  return {
    user: { provider: u.auth_provider, displayName: u.display_name, email: u.email, createdAt: u.created_at.toISOString() },
    watches: { notices: [...notices], complexes: [...complexes], regionCodes: regions.map(r => r.region_code) },
  };
}

/** 관심 목록을 통째로 바꾼다. 없는 공고·단지·지역 id 는 조용히 건너뛴다 */
export async function replaceWatches(sql: Sql, userId: string, w: MeWatches): Promise<void> {
  const n = [...new Set(w.noticeIds.map(s => s.toLowerCase()))];
  const cx = [...new Set(w.complexIds.map(s => s.toLowerCase()))];
  const rg = [...new Set(w.regionCodes)];
  await sql.begin(async tx => {
    await tx`
      delete from watches where user_id = ${userId} and (
           (target_type = 'notice'  and not (notice_id   = any(${n}::uuid[])))
        or (target_type = 'complex' and not (complex_id  = any(${cx}::uuid[])))
        or (target_type = 'region'  and not (region_code = any(${rg}::text[]))))`;
    await tx`
      insert into watches (user_id, target_type, notice_id)
      select ${userId}, 'notice', id from notices where id = any(${n}::uuid[])
      on conflict do nothing`;
    await tx`
      insert into watches (user_id, target_type, complex_id)
      select ${userId}, 'complex', id from complexes where id = any(${cx}::uuid[])
      on conflict do nothing`;
    await tx`
      insert into watches (user_id, target_type, region_code)
      select ${userId}, 'region', code from regions where code = any(${rg}::text[])
      on conflict do nothing`;
  });
}

export function meRoutes(deps: MeDeps) {
  const sql = deps.sql ?? db;
  const r = new Hono();
  r.use('*', bodyLimit({ maxSize: 32 * 1024, onError: c => c.json({ error: '요청이 너무 큽니다' }, 413) }));
  const noStore = (c: Context) => c.header('cache-control', 'private, no-store');
  const unauthorized = (c: Context) => c.json({ error: '로그인이 필요합니다' }, 401);
  // 쿠키로 인증하는 변경 요청은 우리 화면에서 온 것만
  r.use('*', async (c, next) => {
    if (c.req.method !== 'GET' && !allowedOrigin(c)) return c.json({ error: '잘못된 요청입니다' }, 403);
    await next();
  });

  r.get('/', async c => {
    noStore(c);
    const s = await currentUser(sql(), c);
    const me = s ? await loadMe(sql(), s.userId) : null;
    if (s && !me) clearSessionCookie(c);
    return c.json({ loginAvailable: deps.loginAvailable, user: me?.user ?? null, watches: me?.watches ?? null } satisfies MeResponse);
  });

  r.put('/watches', async c => {
    const s = await currentUser(sql(), c);
    if (!s) return unauthorized(c);
    let body: unknown;
    try { body = await c.req.json(); } catch { body = null; }
    const parsed = meWatches.safeParse(body);
    if (!parsed.success) return c.json({ error: '관심 목록 형식이 올바르지 않습니다' }, 400);
    await replaceWatches(sql(), s.userId, parsed.data);
    return c.body(null, 204);
  });

  r.delete('/', async c => {
    const s = await currentUser(sql(), c);
    if (!s) return unauthorized(c);
    // sessions·watches·notifications 는 on delete cascade. 계정에 연결된 캘린더 구독도 같이 지워진다
    await sql()`delete from users where id = ${s.userId}`;
    clearSessionCookie(c);
    return c.body(null, 204);
  });

  return r;
}
