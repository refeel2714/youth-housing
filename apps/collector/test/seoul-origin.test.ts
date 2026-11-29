import { describe, expect, it } from 'vitest';
import { complexKey, findOrigin, isAdditional, seoulOriginResolver, type OriginEntry } from '../src/sources/seoul-origin.js';

const e = (boardId: number, title: string, posted: string, kind: string | null = '2', first = true): OriginEntry =>
  ({ boardId, title, posted, kind, first });

describe('complexKey', () => {
  it('태그·괄호·모집공고 꼬리·공백을 뺀다', () => {
    expect(complexKey('[민간임대] 종암경찰서역(예정) 라온프라이빗 종암 추가모집공고')).toBe('종암경찰서역라온프라이빗종암');
    expect(complexKey('[민간임대] 종암경찰서역 라온프라이빗 종암 청년안심주택 최초 입주자 모집공고')).toBe('종암경찰서역라온프라이빗종암');
    expect(complexKey('[민간임대] 회기역 하트리움 2차 추가모집공고')).toBe('회기역하트리움');
  });
  it('회차 표기만 남는 제목은 빈 키', () => {
    expect(complexKey('[공공임대] 2026년 2차 청년안심주택 모집공고')).toBe('');
  });
});

describe('isAdditional', () => {
  it('제목 또는 구분 줄로 추가모집을 알아본다', () => {
    expect(isAdditional('회기역 하트리움 추가모집공고', '')).toBe(true);
    expect(isAdditional('회기역 하트리움 모집공고', '제목: x\n구분: 민간 추가\n')).toBe(true);
    expect(isAdditional('회기역 하트리움 모집공고', '구분: 민간 최초')).toBe(false);
  });
});

describe('findOrigin', () => {
  const index = [
    e(1, '[민간임대] 회기역 하트리움 최초 모집공고', '2025-03-01'),
    e(2, '[민간임대] 회기역 하트리움 추가모집공고', '2025-09-01', '2', false),
    e(3, '[공공임대] 회기역 하트리움 모집공고', '2025-04-01', '1'),
    e(4, '[민간임대] 회기역 하트리움 최초 모집공고', '2027-01-01'),
    e(5, '[민간임대] 신림 하트리움 최초 모집공고', '2025-05-01'),
  ];
  it('먼저 게시된 같은 단지·같은 구분의 최초 공고', () => {
    expect(findOrigin(index, { title: '[민간임대] 회기역 하트리움 추가모집공고', posted: '2026-11-26', kind: '2' })?.boardId).toBe(1);
    expect(findOrigin(index, { title: '[공공임대] 회기역 하트리움 추가모집공고', posted: '2026-11-26', kind: '1' })?.boardId).toBe(3);
  });
  it('못 찾으면 null', () => {
    expect(findOrigin(index, { title: '[민간임대] 다른단지 추가모집공고', posted: '2026-11-26', kind: '2' })).toBeNull();
    expect(findOrigin(index, { title: '[공공임대] 2026년 2차 추가모집공고', posted: '2026-11-26', kind: '1' })).toBeNull();
  });
});

describe('seoulOriginResolver', () => {
  const n = { sourceCode: 'SEOUL_HOUSING', title: '[민간임대] 회기역 하트리움 추가모집공고', publishedAt: '2026-11-26', rawText: '구분: 민간 추가' };
  it('최초 공고의 모집공고문 PDF 를 이름 앞에 표시해 돌려주고, 색인은 한 번만 만든다', async () => {
    let built = 0;
    const r = seoulOriginResolver({
      buildIndex: async () => { built++; return [e(1, '[민간임대] 회기역 하트리움 최초 모집공고', '2025-03-01')]; },
      fetchAttachments: async () => [
        { name: '신청서 서식.pdf', url: 'u0' }, { name: '입주자 모집공고문.pdf', url: 'u1' }, { name: '공고문.hwp', url: 'u2' },
      ],
    });
    expect(await r(n)).toEqual({
      docs: [{ name: '최초 모집공고: 입주자 모집공고문.pdf', url: 'u1' }],
      note: '최초 모집공고: [민간임대] 회기역 하트리움 최초 모집공고 (2025-03-01)',
    });
    await r(n);
    expect(built).toBe(1);
  });
  it('다른 출처·최초 공고는 건드리지 않는다', async () => {
    const r = seoulOriginResolver({ buildIndex: async () => { throw new Error('불리면 안 됨'); } });
    expect(await r({ ...n, sourceCode: 'LH_API' })).toEqual({ docs: [], note: null });
    expect(await r({ ...n, title: '회기역 하트리움 최초 모집공고', rawText: '구분: 민간 최초' })).toEqual({ docs: [], note: null });
  });
});
