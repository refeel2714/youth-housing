// zod 없이 쓰는 상수·화면 표기·API 응답 타입. 웹 번들은 '@yh/schema/constants' 만 import 한다.
// DB enum과 같은 값. 바꿀 때는 마이그레이션도 함께 바꾼다.
import type { EligibilityRule, IncomeStandard } from './index.js';
export type { EligibilityRule, IncomeStandard };

export const HOUSING_TYPES = ['youth_safe_public', 'youth_safe_private', 'happy_house', 'youth_purchase_rental', 'other'] as const;
export const SCHEDULE_KINDS = ['announce', 'apply_start', 'apply_end', 'doc_submit', 'doc_result', 'winner', 'contract', 'move_in'] as const;
export const TARGET_GROUPS = ['youth', 'student', 'newlywed', 'general'] as const;
export const NOTICE_STATUSES = ['upcoming', 'open', 'closed', 'cancelled'] as const;
export const PARSE_STATUSES = ['pending', 'llm_parsed', 'verified', 'rejected'] as const;
export const HOMELESS_SCOPES = ['self', 'household', 'none'] as const;
export const INCOME_BASES = ['median', 'urban_worker'] as const;
export const WATCH_TARGETS = ['notice', 'complex', 'region'] as const;
export const NOTIFY_CHANNELS = ['email', 'toss'] as const;

export type HousingType = (typeof HOUSING_TYPES)[number];
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];
export type TargetGroup = (typeof TARGET_GROUPS)[number];
export type HomelessScope = (typeof HOMELESS_SCOPES)[number];
export type IncomeBasis = (typeof INCOME_BASES)[number];
export type NoticeStatus = (typeof NOTICE_STATUSES)[number];

// ── 화면 표기 ──────────────────────────────────────────

export const HOUSING_TYPE_LABELS: Record<HousingType, string> = {
  youth_safe_public: '청년안심주택(공공)',
  youth_safe_private: '청년안심주택(민간)',
  happy_house: '행복주택',
  youth_purchase_rental: '청년 매입임대',
  other: '기타 임대',
};

export const SCHEDULE_KIND_LABELS: Record<ScheduleKind, string> = {
  announce: '공고',
  apply_start: '접수 시작',
  apply_end: '접수 마감',
  doc_submit: '서류 제출',
  doc_result: '서류 발표',
  winner: '당첨 발표',
  contract: '계약',
  move_in: '입주',
};

export const NOTICE_STATUS_LABELS: Record<NoticeStatus, string> = {
  upcoming: '접수 예정',
  open: '접수 중',
  closed: '마감',
  cancelled: '취소',
};

export const TARGET_GROUP_LABELS: Record<TargetGroup, string> = {
  youth: '청년',
  student: '대학생',
  newlywed: '신혼부부',
  general: '일반',
};

// ── 공개 API 응답(apps/api/src/routes/public.ts) ─────────
/** 날짜는 한국시간 YYYY-MM-DD, 시각은 ISO(UTC) */
export interface CalendarItem {
  scheduleId: string;
  kind: ScheduleKind;
  seq: number;
  startsAt: string;
  endsAt: string | null;
  startDate: string;
  endDate: string;
  allDay: boolean;
  note: string | null;
  noticeId: string;
  title: string;
  housingType: HousingType;
  status: NoticeStatus;
  urlOriginal: string;
  urlApply: string | null;
  /** 이 공고의 단지(관심 단지 표시용) */
  complexIds: string[];
}
export interface CalendarResponse { month: string; items: CalendarItem[] }

export interface ScheduleView {
  id: string;
  kind: ScheduleKind;
  seq: number;
  startsAt: string;
  endsAt: string | null;
  startDate: string;
  endDate: string;
  allDay: boolean;
  note: string | null;
}

export interface NoticeSummary {
  id: string;
  title: string;
  housingType: HousingType;
  status: NoticeStatus;
  publishedAt: string | null;
  /** 운영자가 검수한 공고. false 면 수집기가 뽑은 일정으로 자동 공개된 공고 */
  verified: boolean;
  regionCodes: string[];
  regionNames: string[];
  sourceName: string;
  urlOriginal: string;
  urlApply: string | null;
  /** 이 공고의 단지(관심 단지 표시용) */
  complexIds: string[];
  applyStart: ScheduleView | null;
  applyEnd: ScheduleView | null;
}
export interface NoticeListResponse { items: NoticeSummary[]; nextCursor: string | null }

export interface NoticeUnitView {
  id: string;
  targetGroup: TargetGroup;
  unitType: string | null;
  areaM2: number | null;
  deposit: number | null;
  monthlyRent: number | null;
  supplyCount: number | null;
  note: string | null;
  complex: { id: string; name: string; address: string | null; nearestStation: string | null } | null;
}

/** 공고에 나온 단지(공고마다 다를 수 있는 면적·세대수·입주 예정 포함) */
export interface ComplexRef {
  id: string;
  name: string;
  address: string | null;
  nearestStation: string | null;
  areaRange: string | null;
  households: number | null;
  moveIn: string | null;
}

export interface NoticeDetail extends NoticeSummary {
  schedules: ScheduleView[];
  /** 이 공고의 단지(단지 상세 /complexes/:id 로 이어짐) */
  complexes: ComplexRef[];
  units: NoticeUnitView[];
  rules: EligibilityRule[];
  /** rules 가 참조하는 연도·기준의 소득 기준표(화면 판정용) */
  incomeStandards: IncomeStandard[];
}

/** GET /api/complexes/:id — 단지 정보와 화면에 나오는 이 단지 공고(최근 게시 순) */
export interface ComplexDetail {
  id: string;
  name: string;
  address: string | null;
  nearestStation: string | null;
  operator: string | null;
  housingType: HousingType;
  regionName: string;
  /** 가장 최근 공고 기준 */
  areaRange: string | null;
  households: number | null;
  moveIn: string | null;
  notices: NoticeSummary[];
}

export interface RegionView { code: string; sido: string; sigungu: string | null }

/** 30초 진단 묶음(GET /api/eligibility). 판정은 화면에서 @yh/eligibility 로 한다 */
export interface EligibilityNotice extends NoticeSummary {
  rules: EligibilityRule[];
  /** 주택 가까운 지하철역(@yh/subway 역 키). 단지 이름·가까운 역·제목의 'OO역'에서 찾는다. 못 찾으면 빈 배열 */
  stations: string[];
}
export interface EligibilityBundleResponse {
  items: EligibilityNotice[];
  /** items 의 규칙들이 참조하는 소득 기준표 */
  incomeStandards: IncomeStandard[];
}

/**
 * 캘린더 구독(.ics)에 넣을 대상. 로그인 없이 기기의 관심 목록을 그대로 올린다.
 * - noticeIds: 관심 공고(모든 일정)
 * - regionCodes: 관심 지역(그 지역 공고의 접수 시작·마감). 시도 코드(XX000)면 시도 전체
 * - complexIds: 관심 단지(그 단지 공고의 공고일·접수 시작·마감. 추가모집이 새로 나면 저절로 들어감)
 * - alarmDays: 일정 며칠 전 오전 9시에 캘린더 앱 알림(애플 캘린더 등. 구글 캘린더 구독은 알림을 무시한다)
 */
export interface FeedSelection {
  noticeIds: string[];
  regionCodes: string[];
  complexIds: string[];
  alarmDays: number[];
}
export const FEED_LIMITS = { notices: 200, regions: 50, complexes: 50, alarms: 3, alarmMaxDays: 14 } as const;
/** POST /api/feeds 응답. key 는 이때 한 번만 내려 주고 서버에는 해시만 남는다 */
export interface FeedCreated { token: string; key: string; url: string }

/** 로그인한 계정. 이메일은 카카오에서 동의·인증된 경우만 */
export interface MeUser { provider: 'kakao' | 'toss' | 'email'; displayName: string | null; email: string | null; createdAt: string }
/** GET /api/me. 로그인 안 했으면 user·watches 가 null */
export interface MeResponse {
  /** 이 서버에 카카오 로그인 키가 있는지(없으면 로그인 버튼을 숨긴다) */
  loginAvailable: boolean;
  user: MeUser | null;
  watches: {
    notices: { id: string; title: string }[];
    complexes: { id: string; name: string }[];
    regionCodes: string[];
  } | null;
}
