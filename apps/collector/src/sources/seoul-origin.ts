// 서울주거포털 추가모집 공고 → 같은 단지의 최초 모집공고 찾기.
// 추가모집 공고문은 "신청자격은 최초 모집공고를 따른다"고만 적는 경우가 많아,
// 자동 정리 때 최초 모집공고문 PDF 를 함께 읽힌다(parse/run.ts 의 relatedDocs).
// 최초 공고는 1~2년 전일 수 있어 수집 기간(SEOUL_LOOKBACK_DAYS) 밖이므로 목록 전체를 한 번 훑어 색인을 만든다.
import { httpText } from '../lib/http.js';
import { listPage, parseAttachments, viewUrl, type SeoulListItem } from './seoul-housing.js';

export interface OriginEntry {
  boardId: number;
  title: string;
  posted: string;      // YYYY-MM-DD
  kind: string | null; // optn2: 1 공공, 2 민간
  first: boolean;      // 최초 공고로 볼 수 있는지(아래 isFirstItem)
}

/**
 * 최초 공고로 볼 수 있는지. optn5 가 1 이면 최초, 2 면 추가.
 * 예전 공고는 optn5 가 비어 있고 제목에 "최초"도 없이 "입주자 모집공고"로만 적혀 있어서, 추가·재모집이 아니면 최초로 본다.
 */
export function isFirstItem(i: { nttSj: string; optn5: string | null }): boolean {
  if (i.optn5 === '1') return true;
  if (i.optn5 === '2') return false;
  if (/최초/.test(i.nttSj)) return true;
  return !/추가\s*모집|재\s*모집|추가\s*공고|정정|취소|결과|발표|당첨|합격|경쟁률|서류\s*심사/.test(i.nttSj);
}

/** 본문이 밝힌 최초 공고일. "최초 입주자모집 공고(2024.09.23.)", "최초 모집공고일: 2024-09-23" 등 */
export function referencedOriginDate(rawText: string): string | null {
  const m = rawText.match(/최초[^\n]{0,40}?(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/);
  return m ? `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}` : null;
}

/**
 * 제목 → 단지 이름 키. "[민간임대] 종암경찰서역(예정) 라온프라이빗 종암 추가모집공고" → "종암경찰서역라온프라이빗종암"
 * 머리 [..] 태그, 괄호 안, "최초/추가 모집공고·입주자 모집" 같은 꼬리, 공백을 뺀다.
 */
export function complexKey(title: string): string {
  return title
    .replace(/^\s*(\[[^\]]*\]\s*)+/, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/(청년안심주택|역세권\s*청년주택|청년주택)?\s*(\d+\s*차\s*)?(최초|추가|재)?\s*(입주자\s*)?(모집|선정)?\s*(공고문?|안내).*$/, '')
    .replace(/(최초|추가)\s*$/, '')
    // "2026년 2차" 같은 회차 표기만 남으면 단지 이름이 아니다
    .replace(/\d{4}\s*년도?|\d+\s*차/g, '')
    .replace(/\s+/g, '');
}

/** 추가모집 공고인지(제목 또는 raw_text 의 "구분: 민간 추가") */
export function isAdditional(title: string, rawText: string): boolean {
  return /추가\s*모집/.test(title) || /^구분:.*추가/m.test(rawText);
}

/** 색인에서 같은 단지의 최초 모집공고. 이 공고보다 먼저 게시된 것 중 가장 최근, 같은 공공/민간 구분을 우선 */
export function findOrigin(
  index: OriginEntry[], o: { title: string; posted: string | null; kind: string | null; originDate?: string | null },
): OriginEntry | null {
  const key = complexKey(o.title);
  if (key.length < 3) return null;
  const same = (e: OriginEntry) => {
    const k = complexKey(e.title);
    return k === key || (k.length >= 4 && key.length >= 4 && (k.includes(key) || key.includes(k)));
  };
  const cands = index
    .filter(e => e.first && same(e) && (!o.posted || e.posted <= o.posted))
    .sort((a, b) =>
      Number(b.posted === o.originDate) - Number(a.posted === o.originDate) ||
      Number(b.kind === o.kind) - Number(a.kind === o.kind) ||
      Number(complexKey(b.title) === key) - Number(complexKey(a.title) === key) ||
      b.posted.localeCompare(a.posted));
  return cands[0] ?? null;
}

export function toEntry(i: SeoulListItem): OriginEntry {
  return {
    boardId: i.boardId,
    title: i.nttSj.trim(),
    posted: i.optn1 ?? '',
    kind: i.optn2,
    first: isFirstItem(i),
  };
}

/** 목록 전체 색인(실행당 한 번). 최대 maxPages 쪽 */
export async function buildOriginIndex(maxPages = Number(process.env.SEOUL_ORIGIN_MAX_PAGES ?? 80)): Promise<OriginEntry[]> {
  const out: OriginEntry[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const res = await listPage(page);
    out.push(...res.resultList.filter(i => i.delAt !== 'Y' && i.useAt !== 'N').map(toEntry));
    if (page >= res.pagingInfo.totPage) break;
  }
  return out;
}

export interface OriginDoc { name: string; url: string }

/**
 * relatedDocs 기본 구현: 서울주거포털 추가모집 공고면 최초 모집공고문 PDF 첨부(이름에 "최초 모집공고: " 를 붙임).
 * 색인은 처음 필요할 때 한 번 만든다.
 */
export function seoulOriginResolver(deps: {
  buildIndex?: () => Promise<OriginEntry[]>;
  fetchAttachments?: (boardId: number) => Promise<{ name: string; url: string }[]>;
} = {}) {
  let index: Promise<OriginEntry[]> | null = null;
  const fetchAttachments = deps.fetchAttachments ?? (async (id: number) => parseAttachments(await httpText(viewUrl(id))));
  return async (n: { sourceCode: string; title: string; publishedAt: string | null; rawText: string }):
    Promise<{ docs: OriginDoc[]; note: string | null }> => {
    if (n.sourceCode !== 'SEOUL_HOUSING' || !isAdditional(n.title, n.rawText)) return { docs: [], note: null };
    index ??= (deps.buildIndex ?? buildOriginIndex)();
    const kind = /^구분:\s*공공/m.test(n.rawText) ? '1' : /^구분:\s*민간/m.test(n.rawText) ? '2' : null;
    const all = await index;
    const origin = findOrigin(all, { title: n.title, posted: n.publishedAt, kind, originDate: referencedOriginDate(n.rawText) });
    if (!origin) {
      return { docs: [], note: `최초 모집공고를 목록에서 찾지 못함(단지 이름 "${complexKey(n.title)}", 목록 ${all.length}건에서 찾음)` };
    }
    const pdfs = (await fetchAttachments(origin.boardId)).filter(a => /\.pdf$/i.test(a.name));
    const main = pdfs.find(a => /공고/.test(a.name) && !/서식|신청서|양식|동의서/.test(a.name)) ?? pdfs[0];
    if (!main) return { docs: [], note: `최초 모집공고(${origin.title})에 PDF 첨부가 없음` };
    return { docs: [{ name: `최초 모집공고: ${main.name}`, url: main.url }], note: `최초 모집공고: ${origin.title} (${origin.posted})` };
  };
}
