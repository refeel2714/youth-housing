import { describe, expect, it } from 'vitest';
import { authorizeUrl, fetchKakaoUser, kakaoConfigFromEnv, parseKakaoMe } from '../src/auth/kakao.js';

const cfg = { restKey: 'rest', clientSecret: 'sec', redirectUri: 'https://x.dev/api/auth/kakao/callback' };

describe('kakao', () => {
  it('환경변수가 없으면 꺼진다', () => {
    expect(kakaoConfigFromEnv({})).toBeNull();
    expect(kakaoConfigFromEnv({ KAKAO_REST_API_KEY: 'k', KAKAO_REDIRECT_URI: 'https://a/cb' })).toEqual({ restKey: 'k', clientSecret: '', redirectUri: 'https://a/cb' });
  });

  it('동의 화면 주소', () => {
    const u = new URL(authorizeUrl(cfg, 'st'));
    expect(u.origin + u.pathname).toBe('https://kauth.kakao.com/oauth/authorize');
    expect(Object.fromEntries(u.searchParams)).toEqual({ client_id: 'rest', redirect_uri: cfg.redirectUri, response_type: 'code', state: 'st' });
  });

  it('이메일은 유효·인증된 것만', () => {
    expect(parseKakaoMe({ id: 123, kakao_account: { email: 'A@B.com', is_email_valid: true, is_email_verified: true, profile: { nickname: ' 홍 ' } } }))
      .toEqual({ id: '123', nickname: '홍', email: 'a@b.com' });
    expect(parseKakaoMe({ id: 123, kakao_account: { email: 'a@b.com', is_email_valid: true, is_email_verified: false } }).email).toBeNull();
    expect(parseKakaoMe({ id: 5, properties: { nickname: 'p' } })).toEqual({ id: '5', nickname: 'p', email: null });
  });

  it('토큰 교환 → 사용자 정보', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url.includes('/oauth/token')) return Response.json({ access_token: 'AT' });
      return Response.json({ id: 42, kakao_account: { profile: { nickname: 'n' } } });
    }) as typeof fetch;
    expect(await fetchKakaoUser(cfg, 'CODE', f)).toEqual({ id: '42', nickname: 'n', email: null });
    const form = new URLSearchParams(String(calls[0]!.init!.body));
    expect(Object.fromEntries(form)).toMatchObject({ grant_type: 'authorization_code', code: 'CODE', client_secret: 'sec' });
    expect((calls[1]!.init!.headers as Record<string, string>).authorization).toBe('Bearer AT');
  });

  it('토큰 교환 실패는 에러', async () => {
    const f = (async () => Response.json({ error_code: 'KOE320' }, { status: 400 })) as unknown as typeof fetch;
    await expect(fetchKakaoUser(cfg, 'x', f)).rejects.toThrow(/KOE320/);
  });
});
