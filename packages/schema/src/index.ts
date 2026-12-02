// DB enum과 같은 값은 constants.ts. 바꿀 때는 마이그레이션도 함께 바꾼다.
import { z } from 'zod';
import { FEED_LIMITS, HOMELESS_SCOPES, INCOME_BASES, TARGET_GROUPS } from './constants.js';

export * from './constants.js';

/** 시군구 5자리 코드. 시도 전체는 뒤 세 자리가 000 */
export const regionCode = z.string().regex(/^[0-9]{5}$/);

/** eligibility_rules.extra 에 들어갈 수 있는 키 */
export const ruleExtra = z
  .object({
    studentOnly: z.boolean().optional(),     // 대학생·취업준비생 등 학생만
    unmarriedOnly: z.boolean().optional(),   // 미혼만
    marriedOnly: z.boolean().optional(),     // 기혼(신혼)만
    allowEngaged: z.boolean().optional(),    // 기혼만일 때 예비신혼부부(입주 전 혼인 예정)도 허용
    householderOnly: z.boolean().optional(), // 세대주만
    marriedWithinYears: z.number().int().min(1).max(20).optional(), // 기혼만일 때 혼인 기간 N년 이내(신혼부부 7년 등)
  })
  .strict();
export type RuleExtra = z.infer<typeof ruleExtra>;

/** 판정에 쓰는 규칙(eligibility_rules 한 행) */
export const eligibilityRule = z.object({
  targetGroup: z.enum(TARGET_GROUPS),
  variant: z.string().default(''),
  ageMin: z.number().int().nullable(),
  ageMax: z.number().int().nullable(),
  ageRefDate: z.string().date().nullable(),
  residenceCodes: z.array(regionCode).nullable(),
  homelessScope: z.enum(HOMELESS_SCOPES).nullable(),
  incomeBasis: z.enum(INCOME_BASES).nullable(),
  incomeYear: z.number().int().nullable(),
  incomePctByHousehold: z.record(z.string(), z.number()).nullable(),
  assetMax: z.number().nullable(),
  carValueMax: z.number().nullable(),
  extra: ruleExtra.default({}),
  sourceClause: z.string().nullable(),
  verified: z.boolean(),
});
export type EligibilityRule = z.infer<typeof eligibilityRule>;

/** 사용자 조건. 금액은 구간 코드만 둔다(packages/eligibility/src/bands.ts) */
export const profile = z.object({
  birthYear: z.number().int().min(1950).max(2015).optional(),
  birthMonth: z.number().int().min(1).max(12).optional(),
  regionCode: regionCode.optional(),
  homelessScope: z.enum(HOMELESS_SCOPES).optional(),
  isHouseholder: z.boolean().optional(),
  householdSize: z.number().int().min(1).max(8).optional(),
  incomeBand: z.string().optional(),
  assetBand: z.string().optional(),
  carBand: z.string().optional(),
  /** 정확한 금액(원). 있으면 구간보다 먼저 쓴다. 기기에만 저장한다 */
  incomeAmount: z.number().int().min(0).optional(),
  assetAmount: z.number().int().min(0).optional(),
  carAmount: z.number().int().min(0).optional(),
  isStudent: z.boolean().optional(),
  isMarried: z.boolean().optional(),
  /** 혼인 신고 연·월(기혼일 때만). 신혼부부 '혼인 N년 이내' 판정용 */
  marriageYear: z.number().int().min(1970).max(2100).optional(),
  marriageMonth: z.number().int().min(1).max(12).optional(),
});
export type Profile = z.infer<typeof profile>;

export const incomeStandard = z.object({
  year: z.number().int(),
  basis: z.enum(INCOME_BASES),
  variant: z.string(),
  householdSize: z.number().int(),
  monthlyAmount: z.number(), // 원, 100% 기준 월액
});
export type IncomeStandard = z.infer<typeof incomeStandard>;


/** 캘린더 구독 요청 본문(POST·PUT /api/feeds) */
export const feedSelection = z.object({
  noticeIds: z.array(z.string().uuid()).max(FEED_LIMITS.notices).default([]),
  regionCodes: z.array(regionCode).max(FEED_LIMITS.regions).default([]),
  // 예전 앱은 안 보낸다(빈 목록)
  complexIds: z.array(z.string().uuid()).max(FEED_LIMITS.complexes).default([]),
  alarmDays: z.array(z.number().int().min(0).max(FEED_LIMITS.alarmMaxDays)).max(FEED_LIMITS.alarms).default([1]),
}).strict();

/** 로그인한 사람의 관심 목록(PUT /api/me/watches). 진단 조건은 계정에 저장하지 않는다 */
export const meWatches = z.object({
  noticeIds: z.array(z.string().uuid()).max(FEED_LIMITS.notices).default([]),
  regionCodes: z.array(regionCode).max(FEED_LIMITS.regions).default([]),
  complexIds: z.array(z.string().uuid()).max(FEED_LIMITS.complexes).default([]),
}).strict();
export type MeWatches = z.infer<typeof meWatches>;
