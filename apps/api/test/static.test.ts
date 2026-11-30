import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { isReserved, resolveWebDist } from '../src/static.js';

function fakeDist() {
  const dir = mkdtempSync(join(tmpdir(), 'yh-web-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><div id="root"></div>');
  writeFileSync(join(dir, 'assets', 'index-abc.js'), 'console.log(1)');
  writeFileSync(join(dir, 'favicon.svg'), '<svg/>');
  return dir;
}

describe('웹 정적 파일 서빙', () => {
  const app = createApp({ webDist: fakeDist() });

  it('루트와 화면 경로는 index.html', async () => {
    for (const path of ['/', '/notices', '/notices/123', '/diagnose/result']) {
      const res = await app.request(path);
      expect(res.status, path).toBe(200);
      expect(await res.text()).toContain('id="root"');
      expect(res.headers.get('cache-control')).toBe('no-cache');
    }
  });
  it('해시 파일은 오래 캐시', async () => {
    const res = await app.request('/assets/index-abc.js');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('immutable');
  });
  it('루트 정적 파일', async () => {
    expect((await app.request('/favicon.svg')).status).toBe(200);
  });
  it('없는 파일은 404', async () => {
    expect((await app.request('/assets/nope.js')).status).toBe(404);
    expect((await app.request('/robots.txt')).status).toBe(404);
  });
  it('예약 경로는 SPA 로 가지 않는다', async () => {
    expect((await app.request('/health')).status).toBe(200);
    const res = await app.request('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain('id="root"');
  });
  it('웹 빌드가 없으면 화면 경로는 404', async () => {
    const bare = createApp({ webDist: join(tmpdir(), 'no-such-dist') });
    expect((await bare.request('/notices')).status).toBe(404);
  });
});

describe('경로 판별', () => {
  it('예약 경로', () => {
    expect(isReserved('/api')).toBe(true);
    expect(isReserved('/api/notices')).toBe(true);
    expect(isReserved('/ics/abc.ics')).toBe(true);
    expect(isReserved('/apis')).toBe(false);
    expect(isReserved('/notices')).toBe(false);
  });
  it('WEB_DIST 우선', () => {
    expect(resolveWebDist({ WEB_DIST: '/srv/web' }, '/app')).toBe('/srv/web');
    expect(resolveWebDist({}, '/nowhere')).toBe('/nowhere/apps/web/dist');
  });
});
