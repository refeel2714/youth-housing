import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAccount, logout, refreshAccount } from '../src/account/store';
import { clearWatch, getWatch, toggleNotice, toggleRegion } from '../src/watch/store';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const C = '33333333-3333-3333-3333-333333333333';
const user = { provider: 'kakao', displayName: '홍', email: null, createdAt: '2026-12-01T00:00:00Z' };

afterEach(async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
  await logout().catch(() => {});
  await clearWatch();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const bodyOf = (init?: RequestInit) => JSON.parse(String(init?.body)) as Record<string, string[]>;

describe('계정 관심 목록 동기화', () => {
  it('로그인하면 계정 목록을 기기에 더하고, 합친 목록을 계정에 올린다', async () => {
    toggleNotice({ id: A, title: '기기 공고' });
    toggleRegion('41000');
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/api/me') && !init?.method) {
        return Response.json({
          loginAvailable: true, user,
          watches: { notices: [{ id: B, title: '계정 공고' }], complexes: [{ id: C, name: '단지' }], regionCodes: ['11000'] },
        });
      }
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal('fetch', fetch);

    await refreshAccount();
    expect(getAccount()).toMatchObject({ status: 'user', pending: false });
    expect(getWatch().notices.map(n => n.id).sort()).toEqual([A, B]);
    expect(getWatch().complexes.map(c => c.id)).toEqual([C]);
    expect(getWatch().regions.sort()).toEqual(['11000', '41000']);

    const put = fetch.mock.calls.find(([u, i]) => u.endsWith('/api/me/watches') && i?.method === 'PUT');
    const sent = bodyOf(put?.[1]);
    expect(sent.noticeIds!.sort()).toEqual([A, B]);
    expect(sent.complexIds).toEqual([C]);
    expect(Object.keys(sent).sort()).toEqual(['complexIds', 'noticeIds', 'regionCodes']);
  });

  it('로그인한 뒤 기기에서 바꾸면 계정에도 올린다', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(async (url: string, init?: RequestInit) => (url.endsWith('/api/me') && !init?.method
      ? Response.json({ loginAvailable: true, user, watches: { notices: [], complexes: [], regionCodes: [] } })
      : new Response(null, { status: 204 })));
    vi.stubGlobal('fetch', fetch);
    await refreshAccount();
    fetch.mockClear();

    toggleNotice({ id: A, title: '새 공고' });
    expect(getAccount().pending).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    const puts = fetch.mock.calls.filter(([u]) => u.endsWith('/api/me/watches'));
    expect(puts).toHaveLength(1);
    expect(bodyOf(puts[0]![1]).noticeIds).toEqual([A]);
    expect(getAccount().pending).toBe(false);
  });

  it('세션이 끝났으면(401) 로그아웃 상태로 바꾸고 기기 목록은 남긴다', async () => {
    toggleNotice({ id: A, title: '공고' });
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => (url.endsWith('/api/me') && !init?.method
      ? Response.json({ loginAvailable: true, user, watches: { notices: [], complexes: [], regionCodes: [] } })
      : Response.json({ error: '로그인이 필요합니다' }, { status: 401 }))));
    await refreshAccount();
    expect(getAccount().status).toBe('anon');
    expect(getWatch().notices).toHaveLength(1);
  });

  it('로그인 안 했으면 아무것도 올리지 않는다', async () => {
    const fetch = vi.fn(async () => Response.json({ loginAvailable: true, user: null, watches: null }));
    vi.stubGlobal('fetch', fetch);
    await refreshAccount();
    toggleNotice({ id: A, title: '공고' });
    expect(getAccount()).toMatchObject({ status: 'anon', loginAvailable: true });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
