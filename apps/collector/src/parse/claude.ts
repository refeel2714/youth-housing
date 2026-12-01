// Claude 호출. 공고 하나 → Extraction(structured outputs 로 모양 보장).
// 키는 ANTHROPIC_API_KEY(SDK 가 환경변수에서 읽음), 모델은 PARSE_MODEL(기본 DEFAULT_MODEL), 생각 깊이는 PARSE_EFFORT.
// 비용: 첨부 PDF 는 자격·일정 쪽의 글자만 골라 텍스트로 보내고(trim.ts, PARSE_TRIM=0 이면 원본 PDF), 고정 시스템 프롬프트는 프롬프트 캐시로 재사용한다.
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { extraction, SYSTEM_PROMPT, userPrompt, type Extraction } from './extraction.js';
import { preparePdf } from './trim.js';

export const DEFAULT_MODEL = 'claude-sonnet-5-5';
export const DEFAULT_EFFORT = 'medium';
export type Effort = 'low' | 'medium' | 'high';

/** PARSE_EFFORT(low·medium·high). 비었거나 모르는 값이면 기본값 */
export function parseEffort(v = process.env.PARSE_EFFORT): Effort {
  return v === 'low' || v === 'medium' || v === 'high' ? v : DEFAULT_EFFORT;
}

/** 서버 쪽 대체 모델(fallbacks)을 받는 모델. Haiku 는 받지 않는다 */
const supportsFallback = (model: string) => !/haiku/.test(model);
/** 이보다 긴 본문은 잘라 보내지 않고 건너뛴다(검수 화면에서 직접 정리) */
export const MAX_BODY_CHARS = 120_000;

export interface ParseDocument {
  name: string;
  /** PDF 원본 바이트 */
  data: Buffer;
}

export interface ParseInput {
  title: string;
  publishedAt: string | null;
  rawText: string;
  /** 같이 읽힐 첨부 모집공고문 PDF(없으면 본문만) */
  documents?: ParseDocument[];
}

export interface ParseOutput {
  /** 실제로 답한 모델(거절 시 대체 모델이 답했을 수 있음) */
  model: string;
  extraction: Extraction;
  /** input 은 캐시 읽기·쓰기를 뺀 나머지 입력 토큰(API usage.input_tokens 그대로) */
  usage: { input: number; output: number; cacheRead?: number; cacheWrite?: number };
  /** 첨부를 몇 쪽 보냈는지(자른 경우) */
  documents?: DocumentTrim[];
}

/** 첨부를 어떻게 보냈는지. pages 가 있으면 그 쪽의 글자만, null 이면 원본 PDF(reason) */
export interface DocumentTrim { name: string; totalPages: number; pages: number[] | null; reason?: string }

/** 테스트에서 바꿔 끼울 수 있게 함수 모양으로 둔다 */
export type Extractor = (input: ParseInput) => Promise<ParseOutput>;

export class ParseError extends Error {}

/** 프롬프트에 적는 첨부 이름. 잘라 보냈으면 몇 쪽을 보냈는지 덧붙인다 */
export function attachmentLabel(name: string, t?: DocumentTrim): string {
  return t?.pages ? `${name}(원본 ${t.totalPages}쪽 중 ${t.pages.length === t.totalPages ? '전체' : `자격·일정 관련 ${t.pages.join('·')}쪽`}의 글자만 보냄)` : name;
}

export function claudeExtractor(o: { model?: string; effort?: Effort; trim?: boolean; client?: Anthropic } = {}): Extractor {
  const client = o.client ?? new Anthropic();
  const model = o.model || DEFAULT_MODEL;
  const effort = o.effort ?? DEFAULT_EFFORT;
  return async input => {
    if (input.rawText.length > MAX_BODY_CHARS) {
      throw new ParseError(`본문이 너무 김(${input.rawText.length}자)`);
    }
    const trims: DocumentTrim[] = [];
    const blocks: Anthropic.Beta.BetaContentBlockParam[] = [];
    for (const d of input.documents ?? []) {
      const p = o.trim === false ? null : await preparePdf(d.data);
      if (p?.kind === 'text') {
        trims.push({ name: d.name, totalPages: p.totalPages, pages: p.pages });
        blocks.push({ type: 'document', title: d.name, source: { type: 'text', media_type: 'text/plain', data: p.text } });
      } else {
        if (p) trims.push({ name: d.name, totalPages: p.totalPages, pages: null, reason: p.reason });
        blocks.push({ type: 'document', title: d.name, source: { type: 'base64', media_type: 'application/pdf', data: d.data.toString('base64') } });
      }
    }
    const res = await client.beta.messages.parse({
      model,
      max_tokens: 16000,
      // 안전 분류기가 거절하면 서버가 대체 모델로 다시 돌린다
      ...(supportsFallback(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      output_config: { effort, format: betaZodOutputFormat(extraction) },
      // 시스템 프롬프트는 늘 같으므로 캐시해 두고 다음 공고에서 싸게 다시 읽는다(5분 유지)
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [{
        role: 'user',
        content: [
          // 문서를 질문보다 앞에 둔다
          ...blocks,
          { type: 'text' as const, text: userPrompt({ ...input, attachmentNames: (input.documents ?? []).map(d => attachmentLabel(d.name, trims.find(t => t.name === d.name))) }) },
        ],
      }],
    });
    if (res.stop_reason === 'refusal') throw new ParseError('모델이 응답을 거절함');
    if (res.stop_reason === 'max_tokens') throw new ParseError('응답이 max_tokens 에서 잘림');
    if (!res.parsed_output) throw new ParseError(`응답을 읽지 못함(stop_reason=${res.stop_reason})`);
    return {
      model: res.model,
      extraction: res.parsed_output,
      usage: {
        input: res.usage.input_tokens, output: res.usage.output_tokens,
        cacheRead: res.usage.cache_read_input_tokens ?? 0, cacheWrite: res.usage.cache_creation_input_tokens ?? 0,
      },
      ...(trims.length ? { documents: trims } : {}),
    };
  };
}
