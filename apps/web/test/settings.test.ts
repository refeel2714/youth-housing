import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearWatch, getWatch, subscribe, toggleNotice, toggleRegion } from '../src/watch/store';

const A = '11111111-1111-1111-1111-111111111111';
const created = { token: 'a'.repeat(24), key: 'b'.repeat(43), url: 'https://h.example/ics/aaa.ics' };

afterEach(() => vi.unstubAllGlobals());

describe('설정: 관심 목록 모두 지우기', () => {
  it('구독을 서버에서 끊고 기기 목록을 비운다', async () => {
    const fetch = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST' ? Response.json(created, { status: 201 }) : new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    toggleNotice({ id: A, title: '공고' });
    toggleRegion('11000');
    await subscribe();
    expect(getWatch().feed?.token).toBe(created.token);

    await clearWatch();
    const del = fetch.mock.calls.find(([, i]) => i?.method === 'DELETE');
    expect(del?.[0]).toContain(`/api/feeds/${created.token}`);
    expect(getWatch()).toMatchObject({ notices: [], regions: [], feed: null, dirty: false });
  });

  it('서버에 못 닿으면 구독 키를 잃지 않게 아무것도 지우지 않는다', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: RequestInit) =>
      init?.method === 'POST' ? Response.json(created, { status: 201 }) : Promise.reject(new TypeError('offline'))));
    toggleNotice({ id: A, title: '공고' });
    await subscribe();
    await expect(clearWatch()).rejects.toThrow();
    expect(getWatch().feed?.token).toBe(created.token);
    expect(getWatch().notices).toHaveLength(1);
  });

  it('구독이 서버에서 이미 없어졌으면(404) 그냥 비운다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'gone' }, { status: 404 })));
    await clearWatch();
    expect(getWatch().feed).toBeNull();
    expect(getWatch().notices).toHaveLength(0);
  });
});
