// 웹 빌드(apps/web/dist)를 API 서버가 같이 내려준다. 운영에서 웹과 API 가 같은 출처가 된다.
// - /assets/* 는 파일 이름에 해시가 있으므로 1년 캐시
// - 그 밖의 파일이 없는 경로는 index.html 로 돌려 React Router 가 처리(SPA fallback)
// - /api, /admin, /ics, /health 는 여기로 오지 않는다(앞에서 라우팅)
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Hono } from 'hono';

const RESERVED = ['/api', '/admin', '/ics', '/health'];

export function isReserved(path: string): boolean {
  return RESERVED.some(p => path === p || path.startsWith(`${p}/`));
}

const hasExtension = (path: string) => /\.[a-z0-9]+$/i.test(path);

/** WEB_DIST 가 있으면 그 경로, 없으면 저장소 기준 apps/web/dist */
export function resolveWebDist(env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): string {
  if (env.WEB_DIST) return resolve(cwd, env.WEB_DIST);
  // pnpm --filter @yh/api start 는 apps/api 에서, Docker 는 저장소 루트에서 실행된다
  const candidates = [resolve(cwd, 'apps/web/dist'), resolve(cwd, '../web/dist')];
  return candidates.find(p => existsSync(join(p, 'index.html'))) ?? candidates[0]!;
}

/** 웹 빌드가 있을 때만 붙인다. 없으면(로컬 개발: vite dev 서버 사용) 아무것도 하지 않음 */
export function mountWeb(app: Hono, dist: string): boolean {
  const indexPath = join(dist, 'index.html');
  if (!existsSync(indexPath)) return false;
  const indexHtml = readFileSync(indexPath, 'utf8');

  app.use('/assets/*', async (c, next) => {
    await next();
    if (c.res.status === 200) c.header('Cache-Control', 'public, max-age=31536000, immutable');
  });
  const files = serveStatic({ root: dist });
  // 파일(확장자 있는 경로)만 디스크에서 찾는다. 화면 경로와 / 는 아래 index.html 응답으로
  app.use('*', async (c, next) => {
    if (isReserved(c.req.path) || !hasExtension(c.req.path)) return next();
    return files(c, next);
  });
  app.get('*', c => {
    if (isReserved(c.req.path)) return c.notFound();
    // 확장자가 있는 경로(없는 파일)는 404, 화면 경로는 index.html
    if (hasExtension(c.req.path)) return c.notFound();
    c.header('Cache-Control', 'no-cache');
    return c.html(indexHtml);
  });
  return true;
}
