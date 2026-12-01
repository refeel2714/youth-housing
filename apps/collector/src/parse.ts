// 공고 본문 자동 정리만 따로 돌린다(수집 없이).
// 사용: pnpm --filter @yh/collector parse                     (정리 안 된 미검수 공고, 기본 30건)
//       pnpm --filter @yh/collector parse -- --limit 100
//       pnpm --filter @yh/collector parse -- --id <공고 uuid>   (그 공고만 다시 정리)
//       pnpm --filter @yh/collector parse -- --title 천호한강     (제목에 그 말이 든 미검수 공고만 다시 정리. 띄어쓰기 무시)
//       pnpm --filter @yh/collector parse -- --dry-run          (DB 에 쓰지 않고 결과만 출력. API 는 호출함)
//       pnpm --filter @yh/collector parse -- --find-origin 연신내  (서울주거포털 목록에서 제목 검색. 최초 공고 찾기 점검용, API·DB 안 씀)
import { closeDb, db } from '@yh/db';
import { RegionResolver } from './lib/regions.js';
import { claudeExtractor, DEFAULT_MODEL, parseEffort } from './parse/claude.js';
import { parsePending } from './parse/run.js';
import { buildOriginIndex, nameTokens, seoulOriginResolver } from './sources/seoul-origin.js';
import { loadRegions } from './store.js';

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const ids = args.flatMap((a, i) => (a === '--id' && args[i + 1] ? [args[i + 1]!] : []));
const limit = Number(flag('--limit') ?? process.env.PARSE_MAX_PER_RUN ?? 30);

const findTerm = flag('--find-origin');
if (findTerm !== undefined) {
  const compact = (t: string) => t.replace(/\s+/g, '');
  const index = await buildOriginIndex();
  const hits = index.filter(e => compact(e.title).includes(compact(findTerm)));
  console.log(`목록 ${index.length}건 중 "${findTerm}" ${hits.length}건`);
  for (const e of hits) {
    console.log(`${e.posted}  ${e.first ? '최초' : '    '}  ${e.kind === '1' ? '공공' : e.kind === '2' ? '민간' : '  '}  ${e.title}  [${nameTokens(e.title).join('·')}]`);
  }
  process.exit(0);
}

if (!process.env.ANTHROPIC_API_KEY) {
  console.log('ANTHROPIC_API_KEY 가 없어 자동 정리를 건너뜁니다(.env 에 넣어 주세요)');
  process.exit(1);
}

try {
  const sql = db();
  const titleTerm = flag('--title');
  if (titleTerm !== undefined) {
    const found = await sql<{ id: string; title: string }[]>`
      select id, title from notices
      where parse_status in ('pending', 'llm_parsed')
        and strpos(replace(title, ' ', ''), replace(${titleTerm}::text, ' ', '')) > 0
      order by created_at desc`;
    if (found.length === 0) { console.log(`제목에 "${titleTerm}"이(가) 든 미검수 공고가 없어요`); process.exit(1); }
    for (const f of found) console.log(`대상: ${f.title} (${f.id})`);
    ids.push(...found.map(f => f.id));
  }
  const model = process.env.PARSE_MODEL || DEFAULT_MODEL;
  const counts = await parsePending(sql, {
    extractor: claudeExtractor({ model, effort: parseEffort(), trim: process.env.PARSE_TRIM !== '0' }),
    model,
    attachments: process.env.PARSE_ATTACHMENTS !== '0',
    relatedDocs: process.env.PARSE_ORIGIN !== '0' ? seoulOriginResolver() : undefined,
    regions: new RegionResolver(await loadRegions(sql)),
    limit: Number.isFinite(limit) && limit > 0 ? Math.max(limit, ids.length) : 30,
    ids,
    dryRun: args.includes('--dry-run'),
    log: m => console.log(m),
  });
  process.exitCode = counts.failed > 0 && counts.parsed + counts.cached === 0 ? 1 : 0;
} finally {
  await closeDb();
}
