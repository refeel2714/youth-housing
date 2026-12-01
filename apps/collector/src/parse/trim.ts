// 첨부 공고문 PDF 를 싸게 보내기(비용 절감).
// PDF 를 그대로 보내면 쪽마다 글자와 쪽 이미지가 함께 들어가 한 쪽에 3천 토큰 가까이 든다(30쪽 공고문 하나에 약 10만 토큰).
// 그래서 수집기에서 쪽마다 글자를 뽑아(unpdf),
// - 자격·소득·자산·일정 낱말 점수가 넘는 쪽만 고르고(관리비·주차·시설 유의사항 같은 쪽은 뺀다)
// - 고른 쪽의 글자만 텍스트 문서로 보낸다. 쪽 이미지가 빠져 같은 쪽도 토큰이 3분의 1 정도로 준다.
// 글자를 뽑지 못하는 PDF(스캔본 등)는 원본 PDF 를 그대로 보낸다.
import { extractText, getDocumentProxy } from 'unpdf';

/** 쪽 점수 낱말. 무게가 클수록 자격·일정 판단에 직접 쓰이는 말, 음수는 제출 서류 안내처럼 판정에 안 쓰는 말 */
const KEYWORDS: [RegExp, number][] = [
  [/신청\s*자격|입주\s*자격|자격\s*요건/g, 3],
  [/중위\s*소득|월평균\s*소득|소득\s*기준/g, 3],
  [/자산\s*(가액|기준)|총\s*자산|자산\s*\d|부동산/g, 2],
  [/무주택/g, 1],
  [/\d{2}\s*세\s*(이상|이하|미만|초과)/g, 2],
  [/혼인|예비\s*신혼/g, 1],
  [/자동차\s*가액/g, 1],
  [/공급\s*일정|모집\s*일정|추진\s*일정|신청\s*접수|접수\s*(기간|일정)|청약\s*신청\s*기간/g, 3],
  [/당첨자\s*발표|서류\s*심사\s*대상|계약\s*(체결|일자|기간)|입주\s*(예정|지정)\s*(일|기간)/g, 2],
  [/제출\s*서류|구비\s*서류|발급처|발급\s*기관/g, -3],
];

/** 이 점수 이상인 쪽을 보낸다 */
export const MIN_PAGE_SCORE = 6;
/** 한 쪽 평균 글자 수가 이보다 적으면 글자를 못 뽑은 것(스캔본)으로 본다 */
const MIN_CHARS_PER_PAGE = 80;

export function pageScore(text: string): number {
  return KEYWORDS.reduce((s, [re, w]) => s + Math.min((text.match(re) ?? []).length, 3) * w, 0);
}

/** 보낼 쪽 번호(0부터). 첫 쪽(공고 개요)과 점수가 넘는 쪽. 고를 쪽이 없으면 모든 쪽 */
export function pickPages(pageTexts: string[]): number[] {
  const keep = pageTexts.flatMap((t, i) => (i === 0 || pageScore(t) >= MIN_PAGE_SCORE ? [i] : []));
  return keep.length > 1 ? keep : pageTexts.map((_, i) => i);
}

/** 쪽 글자 정리: 줄 안의 겹친 공백만 줄인다(표가 줄 단위로 읽히게 줄바꿈은 둔다) */
const tidy = (t: string) => t.split('\n').map(l => l.replace(/[ \t ]+/g, ' ').trim()).filter(Boolean).join('\n');

export type PreparedDocument =
  | { kind: 'text'; text: string; totalPages: number; pages: number[] }
  | { kind: 'pdf'; data: Buffer; totalPages: number; reason: string };

export async function preparePdf(data: Buffer): Promise<PreparedDocument> {
  let texts: string[];
  try {
    const proxy = await getDocumentProxy(new Uint8Array(data));
    texts = (await extractText(proxy, { mergePages: false })).text;
  } catch (e) {
    return { kind: 'pdf', data, totalPages: 0, reason: `글자 추출 실패: ${(e as Error).message.slice(0, 100)}` };
  }
  const total = texts.length;
  const chars = texts.reduce((n, t) => n + t.replace(/\s/g, '').length, 0);
  if (total === 0 || chars / total < MIN_CHARS_PER_PAGE) return { kind: 'pdf', data, totalPages: total, reason: '글자가 거의 없음(스캔본)' };
  const picked = pickPages(texts);
  const text = picked.map(i => `[${i + 1}쪽]\n${tidy(texts[i]!)}`).join('\n\n');
  return { kind: 'text', text, totalPages: total, pages: picked.map(i => i + 1) };
}
