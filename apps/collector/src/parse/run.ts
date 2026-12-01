// 미검수 공고 본문을 Claude 로 정리해 일정·자격 규칙을 채운다.
// - 대상: parse_status 가 pending·llm_parsed 이고 아직 지금 본문·지금 프롬프트로 정리되지 않은 공고.
//   parsed_hash 는 파서가 "<content_hash>@<REPARSE_VERSION>", 관리자 저장이 "<content_hash>" 로 남긴다.
//   그래서 REPARSE_VERSION 을 올리면 파서가 정리한 공고는 다시 정리되고, 관리자가 고친 공고는 본문이 바뀌기 전까지 그대로다.
//   프롬프트만 고친 것(PROMPT_VERSION)으로는 다시 정리하지 않는다(비용. extraction.ts 설명).
//   검수 완료·내린 공고는 건드리지 않는다.
// - 본문 끝 "첨부파일:" 목록의 모집공고문 PDF 를 내려받아 함께 보낸다(attachments.ts). 내려받기 실패는 본문만으로 정리하고 경고를 남긴다.
// - 서울 추가모집 공고는 같은 단지 최초 모집공고문 PDF 도 함께 보낸다(relatedDocs, sources/seoul-origin.ts).
// - 자격 규칙은 통째로 바꾸고 verified=false 로 둔다(앱에는 "자동 정리" 로 보임).
// - 일정은 수집기가 뽑은 것을 믿고, 그 공고에 아직 없는 종류만 더한다(서울 공고처럼 본문에만 일정이 있는 경우).
// - 같은 본문·프롬프트·모델로 이미 정리한 결과(notice_parses)가 있으면 API 를 다시 부르지 않는다.
import { createHash } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import type { Sql } from '@yh/db';
import { httpBuffer } from '../lib/http.js';
import type { RegionResolver } from '../lib/regions.js';
import { statusFromSchedules } from '../lib/status.js';
import type { CollectedSchedule, NoticeStatus } from '../sources/types.js';
import { MAX_PDF_BYTES, pickNoticePdfs } from './attachments.js';
import { ParseError, type Extractor, type ParseDocument, type ParseOutput } from './claude.js';
import { convertExtraction, type Converted } from './convert.js';
import { extraction as extractionSchema, PROMPT_VERSION, REPARSE_VERSION } from './extraction.js';

export interface ParseOptions {
  extractor: Extractor;
  /** 캐시 키에 넣을 모델 이름(PARSE_MODEL) */
  model: string;
  regions: RegionResolver;
  limit: number;
  /** 이 공고만(검수 화면·수동 실행용). 지정하면 parsed_hash 가 같아도 다시 정리한다 */
  ids?: string[];
  /** 대상 후보를 이 공고들로 좁힌다(ids 와 달리 정리된 공고는 그대로 건너뜀. 테스트용) */
  scope?: string[];
  /** 첨부 공고문 PDF 도 보낼지(기본 true) */
  attachments?: boolean;
  /** 첨부 내려받기(테스트에서 바꿔 끼움). 기본은 httpBuffer */
  fetchDoc?: (url: string) => Promise<Buffer>;
  /** 본문 첨부 말고 함께 읽힐 문서(서울 추가모집 → 최초 모집공고문 등). attachments=false 면 부르지 않는다 */
  relatedDocs?: RelatedDocs;
  /** DB 에 쓰지 않고 결과만 로그로 */
  dryRun?: boolean;
  now?: Date;
  log: (msg: string) => void;
}

export type RelatedDocs = (n: { sourceCode: string; title: string; publishedAt: string | null; rawText: string }) =>
  Promise<{ docs: { name: string; url: string }[]; note: string | null; origin?: RelatedOrigin | null }>;

/** 함께 읽힌 최초 모집공고(검수 화면에 링크로 보인다) */
export interface RelatedOrigin { title: string; posted: string; url: string }

/** 한 번에 보내는 PDF 합계 상한(요청 크기 32MB, base64 로 4/3 배가 되는 것을 감안) */
export const MAX_DOCS_TOTAL_BYTES = 20 * 1024 * 1024;

export interface ParseCounts { parsed: number; cached: number; skipped: number; failed: number }

interface QueueRow {
  id: string; title: string; published_at: string | null; raw_text: string; content_hash: string | null; source_code: string;
}

/** 파서가 정리를 마친 표시(관리자 저장은 content_hash 만 남긴다) */
export const parsedMark = (contentHash: string | null) => (contentHash === null ? null : `${contentHash}@${REPARSE_VERSION}`);

export function inputHash(model: string, n: { title: string; raw_text: string }, docs: ParseDocument[] = []): string {
  const h = createHash('sha256').update(PROMPT_VERSION).update('\n').update(model).update('\n')
    .update(n.title).update('\n').update(n.raw_text);
  for (const d of docs) h.update('\n').update(d.name).update('\n').update(createHash('sha256').update(d.data).digest('hex'));
  return h.digest('hex');
}

const isPdf = (b: Buffer) => b.subarray(0, 5).toString('latin1') === '%PDF-';

/** 첨부 공고문 PDF 내려받기. 실패한 것은 빼고 경고로 */
async function loadDocuments(n: QueueRow, o: ParseOptions):
  Promise<{ docs: ParseDocument[]; warnings: string[]; origin: RelatedOrigin | null }> {
  if (o.attachments === false) return { docs: [], warnings: [], origin: null };
  let origin: RelatedOrigin | null = null;
  const fetchDoc = o.fetchDoc ?? (url => httpBuffer(url, { maxBytes: MAX_PDF_BYTES }));
  const docs: ParseDocument[] = [];
  const warnings: string[] = [];
  const wanted: { name: string; url: string }[] = [...pickNoticePdfs(n.raw_text)];
  if (o.relatedDocs) {
    try {
      const rel = await o.relatedDocs({ sourceCode: n.source_code, title: n.title, publishedAt: n.published_at, rawText: n.raw_text });
      if (rel.note) warnings.push(rel.note);
      origin = rel.origin ?? null;
      wanted.push(...rel.docs.filter(d => !wanted.some(w => w.url === d.url)));
    } catch (e) {
      warnings.push(`관련 공고문 찾기 실패: ${(e as Error).message}`);
    }
  }
  let total = 0;
  for (const a of wanted) {
    try {
      const data = await fetchDoc(a.url);
      if (!isPdf(data)) { warnings.push(`첨부 "${a.name}"이(가) PDF 가 아님`); continue; }
      if (total + data.length > MAX_DOCS_TOTAL_BYTES) { warnings.push(`첨부 "${a.name}"은(는) 합계 용량을 넘어 뺌`); continue; }
      total += data.length;
      docs.push({ name: a.name, data });
    } catch (e) {
      warnings.push(`첨부 "${a.name}" 내려받기 실패: ${(e as Error).message}`);
    }
  }
  return { docs, warnings, origin };
}

async function queue(sql: Sql, o: ParseOptions): Promise<QueueRow[]> {
  const ids = o.ids && o.ids.length > 0 ? o.ids : null;
  // 접수 중·예정 공고를 먼저, 그다음 최근 수집 순
  return sql<QueueRow[]>`
    select n.id, n.title, to_char(n.published_at, 'YYYY-MM-DD') as published_at, n.raw_text, n.content_hash,
           src.code as source_code
    from notices n join sources src on src.id = n.source_id
    where n.parse_status in ('pending', 'llm_parsed')
      and n.raw_text is not null and length(btrim(n.raw_text)) > 0
      and ${ids ? sql`n.id = any(${ids}::uuid[])` : sql`
        n.parsed_hash is distinct from n.content_hash
        and n.parsed_hash is distinct from n.content_hash || '@' || ${REPARSE_VERSION}::text`}
      ${o.scope ? sql`and n.id = any(${o.scope}::uuid[])` : sql``}
    order by case when n.status in ('open', 'upcoming') then 0 else 1 end, n.created_at desc
    limit ${o.limit}`;
}

async function cachedOutput(sql: Sql, noticeId: string, hash: string): Promise<ParseOutput | null> {
  const [row] = await sql<{ model: string; output: { extraction?: unknown } }[]>`
    select model, output from notice_parses
    where notice_id = ${noticeId} and input_hash = ${hash} and output ? 'extraction'
    order by created_at desc limit 1`;
  const ok = row ? extractionSchema.safeParse(row.output.extraction) : null;
  return row && ok?.success ? { model: row.model, extraction: ok.data, usage: { input: 0, output: 0 } } : null;
}

/** 같은 kind 안에서 seq 를 이어 붙인다(이미 있는 종류는 건너뛰므로 보통 1부터) */
function withSeq(list: CollectedSchedule[]) {
  const count = new Map<string, number>();
  return list.map(s => {
    const seq = (count.get(s.kind) ?? 0) + 1;
    count.set(s.kind, seq);
    return { ...s, seq };
  });
}

type SaveResult = 'saved' | 'stale';

async function save(
  sql: Sql, n: QueueRow, out: ParseOutput, conv: Converted, hash: string, now: Date, force: boolean, docNames: string[], origin: RelatedOrigin | null,
): Promise<SaveResult> {
  return sql.begin(async tx => {
    const [cur] = await tx<{ content_hash: string | null; parsed_hash: string | null; parse_status: string; status: NoticeStatus }[]>`
      select content_hash, parsed_hash, parse_status, status from notices where id = ${n.id} for update`;
    // 정리하는 동안 본문이 바뀌었거나, 검수·관리자 저장이 먼저 끝났으면 버린다
    if (!cur || cur.content_hash !== n.content_hash || !['pending', 'llm_parsed'].includes(cur.parse_status)) return 'stale';
    if (!force && cur.parsed_hash !== null && (cur.parsed_hash === cur.content_hash || cur.parsed_hash === parsedMark(cur.content_hash))) return 'stale';

    await tx`
      insert into notice_parses (notice_id, model, prompt_version, input_hash, output)
      values (${n.id}, ${out.model}, ${PROMPT_VERSION}, ${hash},
              ${tx.json({ extraction: out.extraction, warnings: conv.warnings, documents: docNames, ...(out.documents ? { trimmed: out.documents } : {}), ...(origin ? { origin } : {}), usage: out.usage } as never)})`;

    await tx`delete from eligibility_rules where notice_id = ${n.id}`;
    for (const r of conv.rules) {
      await tx`
        insert into eligibility_rules (notice_id, target_group, variant, age_min, age_max, age_ref_date, residence_codes,
                                       homeless_scope, income_basis, income_year, income_pct_by_household,
                                       asset_max, car_value_max, extra, source_clause, verified)
        values (${n.id}, ${r.targetGroup}, ${r.variant}, ${r.ageMin}, ${r.ageMax}, ${r.ageRefDate}, ${r.residenceCodes},
                ${r.homelessScope}, ${r.incomeBasis}, ${r.incomeYear},
                ${r.incomePctByHousehold === null ? null : tx.json(r.incomePctByHousehold)},
                ${r.assetMax}, ${r.carValueMax}, ${tx.json(r.extra as never)}, ${r.sourceClause}, false)`;
    }

    const existing = await tx<{ kind: CollectedSchedule['kind']; starts_at: Date; ends_at: Date | null; all_day: boolean }[]>`
      select kind, starts_at, ends_at, all_day from schedules where notice_id = ${n.id}`;
    const haveKinds = new Set(existing.map(s => s.kind));
    const added = withSeq(conv.schedules.filter(s => !haveKinds.has(s.kind)));
    for (const s of added) {
      await tx`
        insert into schedules (notice_id, kind, seq, starts_at, ends_at, all_day, note)
        values (${n.id}, ${s.kind}, ${s.seq}, ${s.startsAt}, ${s.endsAt}, ${s.allDay}, ${s.note})
        on conflict (notice_id, kind, seq) do nothing`;
    }

    let status = cur.status;
    if (cur.status !== 'cancelled' && added.some(s => s.kind === 'apply_start' || s.kind === 'apply_end')) {
      const all: CollectedSchedule[] = [
        ...existing.map(s => ({
          kind: s.kind, startsAt: s.starts_at.toISOString(), endsAt: s.ends_at?.toISOString() ?? null, allDay: s.all_day, note: null,
        })),
        ...added,
      ];
      status = statusFromSchedules(all, now) ?? cur.status;
    }
    await tx`
      update notices set parse_status = 'llm_parsed', parsed_hash = ${parsedMark(cur.content_hash)}, status = ${status}
      where id = ${n.id}`;
    return 'saved';
  });
}

/** 다시 시도해도 안 될 실패(본문이 너무 김 등)는 parsed_hash 를 채워 다음 실행에서 건너뛴다 */
async function markGiveUp(sql: Sql, n: QueueRow, model: string, hash: string, reason: string): Promise<void> {
  await sql.begin(async tx => {
    await tx`
      insert into notice_parses (notice_id, model, prompt_version, input_hash, output)
      values (${n.id}, ${model}, ${PROMPT_VERSION}, ${hash}, ${tx.json({ error: reason })})`;
    await tx`
      update notices set parsed_hash = ${parsedMark(n.content_hash)}
      where id = ${n.id} and content_hash is not distinct from ${n.content_hash}`;
  });
}

export async function parsePending(sql: Sql, o: ParseOptions): Promise<ParseCounts> {
  const counts: ParseCounts = { parsed: 0, cached: 0, skipped: 0, failed: 0 };
  const rows = await queue(sql, o);
  const now = o.now ?? new Date();
  if (rows.length === 0) { o.log('[parse] 정리할 공고 없음'); return counts; }
  o.log(`[parse] ${rows.length}건 정리 시작(${o.model}, 프롬프트 ${PROMPT_VERSION})`);

  for (const n of rows) {
    let { docs, warnings: docWarnings, origin } = await loadDocuments(n, o);
    let hash = inputHash(o.model, n, docs);
    let out = await cachedOutput(sql, n.id, hash);
    const fromCache = out !== null;
    if (!out) {
      const input = { title: n.title, publishedAt: n.published_at, rawText: n.raw_text };
      try {
        try {
          out = await o.extractor({ ...input, documents: docs });
        } catch (e) {
          // 첨부를 API 가 못 읽으면(손상된 PDF, 페이지 수 초과 등) 본문만으로 한 번 더
          if (docs.length === 0 || !(e instanceof Anthropic.BadRequestError)) throw e;
          docWarnings = [...docWarnings, `첨부를 읽지 못해 본문만으로 정리: ${(e as Error).message.slice(0, 200)}`];
          docs = [];
          hash = inputHash(o.model, n);
          out = await o.extractor(input);
        }
      } catch (e) {
        counts.failed++;
        const msg = (e as Error).message;
        o.log(`  실패 ${n.title}: ${msg}`);
        const permanent = e instanceof ParseError || e instanceof Anthropic.BadRequestError;
        if (permanent && !o.dryRun) await markGiveUp(sql, n, o.model, hash, msg);
        // 키가 틀렸으면 나머지도 다 실패하므로 멈춘다
        if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) break;
        continue;
      }
    }
    const conv = convertExtraction(out.extraction, o.regions);
    conv.warnings.unshift(...docWarnings);
    const docNames = docs.map(d => d.name);
    const summary = `일정 ${conv.schedules.length} · 자격 ${conv.rules.length}${docs.length ? ` · 첨부 ${docs.length}` : ''}${conv.warnings.length ? ` · 경고 ${conv.warnings.length}` : ''}`;
    if (o.dryRun) {
      o.log(`  ${n.title}: ${summary}`);
      o.log(JSON.stringify({ documents: docNames, ...conv, notes: out.extraction.notes }, null, 2));
      counts.parsed++;
      continue;
    }
    const r = await save(sql, n, out, conv, hash, now, Boolean(o.ids?.length), docNames, docs.some(d => d.name.startsWith('최초 모집공고: ')) ? origin : null);
    if (r === 'stale') { counts.skipped++; o.log(`  건너뜀 ${n.title}: 정리 중에 본문·검수 상태가 바뀜`); continue; }
    if (fromCache) counts.cached++; else counts.parsed++;
    o.log(`  ${n.title}: ${summary}${fromCache ? ' (이전 결과 재사용)' : ''}`);
  }
  o.log(`[parse] 정리 ${counts.parsed} · 재사용 ${counts.cached} · 건너뜀 ${counts.skipped} · 실패 ${counts.failed}`);
  return counts;
}
