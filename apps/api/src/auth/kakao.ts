// 카카오 로그인(웹). REST API 키 + Client Secret 으로 인가 코드를 토큰으로 바꾸고, 회원번호·닉네임·이메일만 받는다.
// 카카오 토큰은 저장하지 않는다(로그인 확인에만 한 번 쓰고 버림).
//   https://developers.kakao.com/docs/latest/ko/kakaologin/rest-api

export interface KakaoConfig {
  restKey: string;
  clientSecret: string;
  /** 카카오 콘솔에 등록한 Redirect URI 와 글자까지 같아야 한다 */
  redirectUri: string;
}

export interface KakaoUser {
  id: string;
  nickname: string | null;
  /** 카카오가 유효·인증됨으로 표시한 이메일만. 동의하지 않았으면 null */
  email: string | null;
}

export function kakaoConfigFromEnv(env = process.env): KakaoConfig | null {
  const restKey = env.KAKAO_REST_API_KEY ?? '';
  const redirectUri = env.KAKAO_REDIRECT_URI ?? '';
  if (!restKey || !/^https?:\/\//.test(redirectUri)) return null;
  return { restKey, clientSecret: env.KAKAO_CLIENT_SECRET ?? '', redirectUri };
}

export function authorizeUrl(cfg: KakaoConfig, state: string): string {
  const q = new URLSearchParams({ client_id: cfg.restKey, redirect_uri: cfg.redirectUri, response_type: 'code', state });
  return `https://kauth.kakao.com/oauth/authorize?${q}`;
}

type Fetch = typeof fetch;

/** 인가 코드 → 카카오 사용자. 실패하면 Error */
export async function fetchKakaoUser(cfg: KakaoConfig, code: string, f: Fetch = fetch): Promise<KakaoUser> {
  const form = new URLSearchParams({ grant_type: 'authorization_code', client_id: cfg.restKey, redirect_uri: cfg.redirectUri, code });
  if (cfg.clientSecret) form.set('client_secret', cfg.clientSecret);
  const tokenRes = await f('https://kauth.kakao.com/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body: form,
    signal: AbortSignal.timeout(10_000),
  });
  const token = (await tokenRes.json().catch(() => null)) as { access_token?: unknown; error_code?: unknown } | null;
  if (!tokenRes.ok || typeof token?.access_token !== 'string') {
    throw new Error(`kakao token ${tokenRes.status} ${String(token?.error_code ?? '')}`.trim());
  }
  const meRes = await f('https://kapi.kakao.com/v2/user/me', {
    headers: { authorization: `Bearer ${token.access_token}` },
    signal: AbortSignal.timeout(10_000),
  });
  const me = (await meRes.json().catch(() => null)) as KakaoMe | null;
  if (!meRes.ok || !me || (typeof me.id !== 'number' && typeof me.id !== 'string')) throw new Error(`kakao user ${meRes.status}`);
  return parseKakaoMe(me);
}

interface KakaoMe {
  id: number | string;
  properties?: { nickname?: unknown };
  kakao_account?: {
    email?: unknown;
    is_email_valid?: unknown;
    is_email_verified?: unknown;
    profile?: { nickname?: unknown };
  };
}

export function parseKakaoMe(me: KakaoMe): KakaoUser {
  const acc = me.kakao_account ?? {};
  const nick = acc.profile?.nickname ?? me.properties?.nickname;
  const email = acc.is_email_valid === true && acc.is_email_verified === true && typeof acc.email === 'string'
    && /^[^\s@]+@[^\s@]+$/.test(acc.email) && acc.email.length <= 254
    ? acc.email.toLowerCase() : null;
  return {
    id: String(me.id),
    nickname: typeof nick === 'string' && nick.trim() ? nick.trim().slice(0, 40) : null,
    email,
  };
}
