// 수집처 공통 타입. 소스는 목록 → 상세 → 본문(raw_text)까지 만들어 CollectedNotice로 넘기고,
// DB 적재는 store.ts 가 한 곳에서 한다.
import type { HousingType, ScheduleKind } from '@yh/schema';
import type { RegionResolver } from '../lib/regions.js';

export type SourceCode = 'LH_API' | 'SEOUL_HOUSING' | 'SH';
export type NoticeStatus = 'upcoming' | 'open' | 'closed' | 'cancelled';

export interface CollectedSchedule {
  kind: ScheduleKind;
  startsAt: string;      // ISO, +09:00
  endsAt: string | null;
  allDay: boolean;
  note: string | null;   // 원문 라벨
}

/** 공고에 나온 단지. 수집기가 complexes 에 (지역, 비교용 이름)으로 upsert 하고 notice_complexes 로 잇는다 */
export interface CollectedComplex {
  name: string;
  /** 같은 단지인지 비교하는 이름(공백·괄호 등 뺀 것) */
  nameNorm: string;
  regionCode: string;        // 시군구(없으면 시도) 코드
  address: string | null;
  operator: string | null;
  areaRange: string | null;
  households: number | null;
  moveIn: string | null;
  /** 가까운 역(서울 공고 제목 앞 "OO역") */
  station: string | null;
}

export interface CollectedNotice {
  externalId: string;
  title: string;
  housingType: HousingType;
  urlOriginal: string;
  urlApply: string | null;
  publishedAt: string | null;  // YYYY-MM-DD
  status: NoticeStatus;
  regionCodes: string[];
  rawText: string;
  schedules: CollectedSchedule[];
  /** 공고의 단지들. undefined 면 단지 연결을 건드리지 않는다 */
  complexes?: CollectedComplex[];
}

export interface SourceContext {
  regions: RegionResolver;
  now: Date;
  log: (msg: string) => void;
}

export interface Source {
  code: SourceCode;
  /** 수집해서 하나씩 넘긴다. 한 건 실패는 소스가 로그만 남기고 건너뛴다 */
  collect(ctx: SourceContext): AsyncIterable<CollectedNotice>;
}
