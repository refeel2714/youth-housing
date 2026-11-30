import type { CalendarItem, ScheduleKind } from '@yh/schema/constants';

/**
 * 날짜를 눌렀을 때 그날 일정 순서. 지금 신청할 수 있는 일정(공고·접수)을 위로,
 * 여러 날 걸치는 입주 기간처럼 이미 놓쳤을 가능성이 큰 일정은 아래로 둔다.
 */
export const DAY_KIND_ORDER: readonly ScheduleKind[] = [
  'announce', 'apply_start', 'apply_end', 'doc_result', 'winner', 'doc_submit', 'contract', 'move_in',
];
const KIND_RANK = new Map(DAY_KIND_ORDER.map((k, i) => [k, i]));
const STATUS_ORDER: Record<string, number> = { open: 0, upcoming: 1, closed: 2, cancelled: 3 };

/** 종류 순 → 같은 종류면 접수 중·예정 공고 먼저 → 시작 시각 → 차수 → 제목 */
export function sortDay(items: CalendarItem[]): CalendarItem[] {
  return [...items].sort((a, b) =>
    (KIND_RANK.get(a.kind) ?? 99) - (KIND_RANK.get(b.kind) ?? 99)
    || (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9)
    || a.startsAt.localeCompare(b.startsAt)
    || a.seq - b.seq
    || a.title.localeCompare(b.title, 'ko'));
}
