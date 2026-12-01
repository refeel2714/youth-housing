import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { adminRoutes, type AdminDeps } from './admin/routes.js';
import { kakaoConfigFromEnv, type KakaoConfig, type KakaoUser } from './auth/kakao.js';
import { authRoutes } from './auth/routes.js';
import { feedApiRoutes, icsRoutes } from './feeds/routes.js';
import { meRoutes } from './me/routes.js';
import { autoPublishFromEnv, publicRoutes, type PublicDeps } from './routes/public.js';
import { mountWeb } from './static.js';

export interface AppDeps extends PublicDeps {
  admin?: Omit<AdminDeps, 'sql'>;
  /** 웹 빌드 폴더. 주면 API 서버가 웹 화면도 내려준다(운영). 로컬 개발은 vite dev 서버 */
  webDist?: string;
  /** 카카오 로그인 설정. 생략하면 환경변수(KAKAO_*), null 이면 끔 */
  kakao?: KakaoConfig | null;
  fetchKakaoUser?: (cfg: KakaoConfig, code: string) => Promise<KakaoUser>;
}

export function createApp(deps: AppDeps = {}) {
  const app = new Hono();

  // 웹은 같은 출처. 토스 미니앱 WebView 는 다른 출처라 TOSS_APP_ORIGIN 만 허용한다.
  const origins = [process.env.APP_ORIGIN, process.env.TOSS_APP_ORIGIN].filter((o): o is string => !!o);
  if (origins.length > 0) app.use('/api/*', cors({ origin: origins, credentials: true }));

  const visibility = {
    showUnverified: deps.showUnverified ?? process.env.PUBLIC_SHOW_UNVERIFIED === '1',
    autoPublish: deps.autoPublish ?? autoPublishFromEnv(),
  };
  app.get('/health', c => c.json({ ok: true }));
  const kakao = deps.kakao === undefined ? kakaoConfigFromEnv() : deps.kakao;
  app.route('/api/auth', authRoutes({ sql: deps.sql, kakao, fetchKakaoUser: deps.fetchKakaoUser }));
  app.route('/api/me', meRoutes({ sql: deps.sql, loginAvailable: kakao !== null }));
  app.route('/api/feeds', feedApiRoutes({ sql: deps.sql, visibility }));
  app.route('/api', publicRoutes(deps));
  app.route('/ics', icsRoutes({ sql: deps.sql, visibility }));
  app.route('/admin', adminRoutes({ sql: deps.sql, visibility, ...deps.admin }));
  app.onError((err, c) => {
    console.error(err);
    if (c.req.path.startsWith('/admin') || c.req.path.startsWith('/ics')) return c.text('서버 오류가 났습니다', 500);
    return c.json({ error: '서버 오류가 났습니다' }, 500);
  });
  if (deps.webDist) mountWeb(app, deps.webDist);
  // TODO: 토스 로그인, notify(이메일: feeds/store.ts 의 선택 기준 재사용), 공고 상세 OG 태그
  return app;
}

export const app = createApp();
