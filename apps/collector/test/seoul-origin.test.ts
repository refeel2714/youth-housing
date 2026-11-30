import { describe, expect, it } from 'vitest';
import { complexKey, findOrigin, nameTokens, sameComplexScore, isAdditional, isFirstItem, referencedOriginDate, seoulOriginResolver, type OriginEntry } from '../src/sources/seoul-origin.js';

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

describe('이름 낱말·같은 단지 점수', () => {
  it('괄호 안 이름도 살리고 공통 낱말은 뺀다', () => {
    expect(nameTokens('[민간임대] 연신내역 청년안심주택(루미노816) 입주자 모집공고')).toEqual(['연신내역', '루미노816']);
    expect(nameTokens('[민간임대] 연신내역 루미노816 추가모집공고')).toEqual(['연신내역', '루미노816']);
  });
  it('표기가 조금 달라도 같은 단지로, 역 이름만 같으면 다른 단지로', () => {
    const add = '[민간임대] 연신내역 루미노816 추가모집공고';
    expect(sameComplexScore(add, '[민간임대] 연신내역 청년안심주택(루미노816) 입주자 모집공고')).toBeGreaterThan(0);
    expect(sameComplexScore(add, '[민간임대] 루미노 816 연신내 청년안심주택 모집공고')).toBeGreaterThan(0);
    expect(sameComplexScore(add, '[민간임대] 연신내역 루미노 입주자 모집공고')).toBeGreaterThan(0);
    expect(sameComplexScore(add, '[민간임대] 연신내역 어반포레 입주자 모집공고')).toBe(0);
  });
  it('findOrigin 이 괄호 표기 최초 공고를 찾는다', () => {
    const index = [
      e(7, '[민간임대] 연신내역 청년안심주택(루미노816) 입주자 모집공고', '2024-09-23'),
      e(8, '[민간임대] 연신내역 어반포레 입주자 모집공고', '2025-01-10'),
    ];
    expect(findOrigin(index, { title: '[민간임대] 연신내역 루미노816 추가모집공고', posted: '2026-11-26', kind: '2' })?.boardId).toBe(7);
  });
});

describe('이름이 바뀐 단지', () => {
  it('천호한강청년주택 추가모집 → 천호역 한강 리슈빌 최초 공고(같은 역 + "한강")', () => {
    const add = '[민간임대] 천호역 천호한강청년주택 추가모집공고';
    expect(sameComplexScore(add, '[민간임대] 천호역 한강 리슈빌 최초모집공고')).toBeGreaterThan(0);
    expect(sameComplexScore(add, '[민간임대] 천호역 효성해링턴타워 최초모집공고')).toBe(0);
    expect(sameComplexScore(add, '[민간임대] 강변역 센텀힐스한강 최초모집공고')).toBe(0);
    const index = [
      e(5666, '[민간임대] 천호역 한강 리슈빌 최초모집공고', '2021-02-01'),
      e(5880, '[민간임대] 천호역 효성해링턴타워 최초모집공고', '2023-06-28'),
      e(5830, '[민간임대] 강변역 센텀힐스한강 최초모집공고', '2023-01-27'),
    ];
    expect(findOrigin(index, { title: add, posted: '2026-09-03', kind: '2' })?.boardId).toBe(5666);
  });
  it('2자 낱말은 가운데에 끼어 있으면 같은 낱말로 보지 않는다', () => {
    expect(sameComplexScore('[민간임대] 천호역 천호한강청년주택 추가모집공고', '[민간임대] 천호역 호한 최초모집공고')).toBe(0);
  });
});

describe('isAdditional', () => {
  it('제목 또는 구분 줄로 추가모집을 알아본다', () => {
    expect(isAdditional('회기역 하트리움 추가모집공고', '')).toBe(true);
    expect(isAdditional('회기역 하트리움 모집공고', '제목: x\n구분: 민간 추가\n')).toBe(true);
    expect(isAdditional('회기역 하트리움 모집공고', '구분: 민간 최초')).toBe(false);
  });
});

describe('isFirstItem', () => {
  it('구분 칸이 비어 있는 예전 공고는 추가·결과 공고가 아니면 최초로 본다', () => {
    expect(isFirstItem({ nttSj: '[민간임대] 회기역 하트리움 입주자 모집공고', optn5: null })).toBe(true);
    expect(isFirstItem({ nttSj: '[민간임대] 회기역 하트리움 추가모집공고', optn5: null })).toBe(false);
    expect(isFirstItem({ nttSj: '[민간임대] 회기역 하트리움 당첨자 발표', optn5: null })).toBe(false);
    expect(isFirstItem({ nttSj: '아무 제목', optn5: '1' })).toBe(true);
    expect(isFirstItem({ nttSj: '최초 모집공고', optn5: '2' })).toBe(false);
  });
});

describe('referencedOriginDate', () => {
  it('본문이 밝힌 최초 공고일을 읽는다', () => {
    expect(referencedOriginDate('그 외 자격: 최초 입주자모집 공고문(2024.09.23.) 내용을 따름')).toBe('2024-09-23');
    expect(referencedOriginDate('최초 모집공고일: 2024-9-3')).toBe('2024-09-03');
    expect(referencedOriginDate('모집공고일 2026.11.26')).toBeNull();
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
  it('본문이 밝힌 최초 공고일과 같은 공고를 먼저', () => {
    const two = [...index, e(6, '[민간임대] 회기역 하트리움 입주자 모집공고', '2024-09-23')];
    expect(findOrigin(two, { title: '[민간임대] 회기역 하트리움 추가모집공고', posted: '2026-11-26', kind: '2', originDate: '2024-09-23' })?.boardId).toBe(6);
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
      origin: { title: '[민간임대] 회기역 하트리움 최초 모집공고', posted: '2025-03-01', url: expect.stringContaining('boardId=1&') },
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
