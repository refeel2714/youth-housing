import type { CalendarItem } from '@yh/schema/constants';
import { describe, expect, it } from 'vitest';
import { sortDay } from '../src/lib/dayOrder';

const item = (kind: CalendarItem['kind'], over: Partial<CalendarItem> = {}): CalendarItem => ({
  scheduleId: `${kind}-${over.title ?? ''}`, kind, seq: 1, startsAt: '2026-11-30T00:00:00Z', endsAt: null,
  startDate: '2026-11-30', endDate: '2026-11-30', allDay: true, note: null, noticeId: 'n', title: 'A',
  housingType: 'youth_rental' as CalendarItem['housingType'], status: 'open', urlOriginal: '', urlApply: null,
  complexIds: [], ...over,
});

describe('sortDay', () => {
  it('공고 → 접수 시작 → 마감 → 서류 발표 → 당첨 발표 → 서류 제출 → 계약 → 입주', () => {
    const kinds = ['move_in', 'contract', 'doc_submit', 'winner', 'doc_result', 'apply_end', 'apply_start', 'announce'] as const;
    expect(sortDay(kinds.map(k => item(k))).map(i => i.kind)).toEqual([...kinds].reverse());
  });
  it('입주 중인 공고가 많아도 마감된 공고의 접수 마감보다 아래', () => {
    const out = sortDay([item('move_in', { status: 'open' }), item('apply_end', { status: 'closed' })]);
    expect(out.map(i => i.kind)).toEqual(['apply_end', 'move_in']);
  });
  it('같은 종류면 접수 중·예정 먼저, 그다음 시작 시각', () => {
    const out = sortDay([
      item('apply_end', { title: 'C', status: 'closed' }),
      item('apply_end', { title: 'B', startsAt: '2026-11-30T05:00:00Z' }),
      item('apply_end', { title: 'A', startsAt: '2026-11-30T01:00:00Z' }),
    ]);
    expect(out.map(i => i.title)).toEqual(['A', 'B', 'C']);
  });
});
