// 첨부 PDF 줄여 보내기(trim.ts)와 Claude 요청 모양(claude.ts). API 는 부르지 않는다.
import type Anthropic from '@anthropic-ai/sdk';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { attachmentLabel, claudeExtractor, parseEffort } from '../src/parse/claude.js';
import { SYSTEM_PROMPT } from '../src/parse/extraction.js';
import { MIN_PAGE_SCORE, pageScore, pickPages, preparePdf } from '../src/parse/trim.js';

async function pdf(pages: string[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of pages) {
    const page = doc.addPage([400, 400]);
    text.split('\n').forEach((line, i) => page.drawText(line, { x: 20, y: 360 - i * 14, size: 10, font }));
  }
  return Buffer.from(await doc.save());
}

const eligibility = '■ 특별공급 신청자격 ① 19세 이상 39세 이하 ② 무주택자 ④ 소득 기준 월평균소득 120% 이하 ⑥ 자산 가액 2억5,100만 원 이하';
const schedule = '2 공급일정 ■ 신청접수 2026.12.11 ~ 2026.12.14 ■ 당첨자 발표 2026.12.16 ■ 계약체결 2026.12.26';
const parking = '8 유의사항 ■ 부설주차장 설치·운영 계획 ■ 관리비 예상 금액 공용관리비 추정액';
const papers = '(4) 제출서류 발급처 유의사항 1. 신분증 사본 ※ 신혼부부 혼인관계증명서 제출서류 구비서류';

describe('쪽 고르기', () => {
  it('자격·일정 쪽은 점수가 넘고 주차·관리비·제출서류 쪽은 안 넘는다', () => {
    expect(pageScore(eligibility)).toBeGreaterThanOrEqual(MIN_PAGE_SCORE);
    expect(pageScore(schedule)).toBeGreaterThanOrEqual(MIN_PAGE_SCORE);
    expect(pageScore(parking)).toBeLessThan(MIN_PAGE_SCORE);
    expect(pageScore(papers)).toBeLessThan(MIN_PAGE_SCORE);
  });
  it('첫 쪽은 늘 넣고, 점수가 넘는 쪽만 고른다', () => {
    expect(pickPages(['표지', schedule, parking, eligibility, papers])).toEqual([0, 1, 3]);
  });
  it('고를 쪽이 없으면 모든 쪽을 보낸다', () => {
    expect(pickPages(['표지', parking, papers])).toEqual([0, 1, 2]);
  });
});

describe('preparePdf', () => {
  it('글자가 있으면 고른 쪽의 글자만 텍스트로', async () => {
    const line = 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor';
    const p = await preparePdf(await pdf([`${line}\n${line}\nCover page`, `${line}\n${line}\nSecond page`]));
    expect(p.kind).toBe('text');
    if (p.kind !== 'text') return;
    expect(p.totalPages).toBe(2);
    expect(p.pages).toEqual([1, 2]);
    expect(p.text).toContain('[1쪽]');
    expect(p.text).toContain('Second page');
  });
  it('글자가 없는 PDF(스캔본)는 원본 그대로', async () => {
    const data = await pdf(['', '']);
    const p = await preparePdf(data);
    expect(p).toMatchObject({ kind: 'pdf', totalPages: 2 });
    if (p.kind === 'pdf') expect(p.data).toBe(data);
  });
  it('PDF 가 아니면 원본 그대로(이유 남김)', async () => {
    const p = await preparePdf(Buffer.from('not a pdf'));
    expect(p.kind).toBe('pdf');
    if (p.kind === 'pdf') expect(p.reason).toMatch(/글자 추출 실패/);
  });
});

describe('Claude 요청', () => {
  const result = { schedules: [], rules: [], notes: null };
  const fakeClient = (seen: Record<string, unknown>[]) => ({
    beta: {
      messages: {
        parse: async (req: Record<string, unknown>) => {
          seen.push(req);
          return {
            model: req.model, stop_reason: 'end_turn', parsed_output: result,
            usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 7000, cache_creation_input_tokens: 0 },
          };
        },
      },
    },
  }) as unknown as Anthropic;

  it('시스템 프롬프트를 캐시하고, 첨부는 텍스트 문서로 보내며 보낸 쪽을 적는다', async () => {
    const seen: Record<string, unknown>[] = [];
    const line = 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor';
    const data = await pdf([`${line}\n${line}`]);
    const out = await claudeExtractor({ model: 'claude-sonnet-5-5', client: fakeClient(seen) })({
      title: 't', publishedAt: '2026-12-01', rawText: '본문', documents: [{ name: '공고문.pdf', data }],
    });
    const req = seen[0] as any;
    expect(req.model).toBe('claude-sonnet-5-5');
    expect(req.system).toEqual([{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }]);
    expect(req.output_config.effort).toBe('medium');
    expect(req.fallbacks).toBe('default');
    expect(req.messages[0].content[0]).toMatchObject({ type: 'document', title: '공고문.pdf', source: { type: 'text', media_type: 'text/plain' } });
    expect(req.messages[0].content[1].text).toContain('공고문.pdf(원본 1쪽 중 전체의 글자만 보냄)');
    expect(out.usage).toEqual({ input: 10, output: 5, cacheRead: 7000, cacheWrite: 0 });
    expect(out.documents).toEqual([{ name: '공고문.pdf', totalPages: 1, pages: [1] }]);
  });

  it('trim=false 면 원본 PDF, Haiku 에는 대체 모델을 붙이지 않는다', async () => {
    const seen: Record<string, unknown>[] = [];
    const data = await pdf(['x']);
    await claudeExtractor({ model: 'claude-haiku-5-5', trim: false, client: fakeClient(seen) })({
      title: 't', publishedAt: null, rawText: '본문', documents: [{ name: 'a.pdf', data }],
    });
    const req = seen[0] as any;
    expect(req.fallbacks).toBeUndefined();
    expect(req.betas).toBeUndefined();
    expect(req.messages[0].content[0].source).toMatchObject({ type: 'base64', media_type: 'application/pdf' });
  });

  it('첨부 이름 표시와 PARSE_EFFORT', () => {
    expect(attachmentLabel('a.pdf', { name: 'a.pdf', totalPages: 30, pages: [1, 6, 12] })).toBe('a.pdf(원본 30쪽 중 자격·일정 관련 1·6·12쪽의 글자만 보냄)');
    expect(attachmentLabel('a.pdf', { name: 'a.pdf', totalPages: 3, pages: null, reason: '스캔본' })).toBe('a.pdf');
    expect(parseEffort('low')).toBe('low');
    expect(parseEffort('max')).toBe('medium');
    expect(parseEffort(undefined)).toBe('medium');
  });
});
