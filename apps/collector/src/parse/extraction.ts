// Claude 가 공고 본문에서 뽑아 돌려줄 모양(structured outputs)과 프롬프트.
// 버전 두 가지(둘 다 notice_parses 에 남는다):
// - PROMPT_VERSION: 프롬프트·응답 모양을 고칠 때마다 올린다. 재현·비교용 기록이고, 이것만 올려서는 이미 정리한 공고를 다시 정리하지 않는다
//   (새로 들어오거나 본문이 바뀐 공고부터 새 프롬프트로 정리된다).
// - REPARSE_VERSION: 이미 정리한 공고도 전부 다시 정리해야 할 때만 올린다(응답에 새 칸이 생겨 예전 결과로는 판정이 안 될 때,
//   예전 결과에 고쳐야 할 잘못이 있을 때 등). 올리면 미검수 공고 전체를 다시 정리하므로 API 비용이 크게 든다.
//   몇 건만 다시 정리하려면 올리지 말고 `parse -- --id <uuid>` 또는 `--title <말>` 을 쓴다.
import { HOMELESS_SCOPES, INCOME_BASES, SCHEDULE_KINDS, TARGET_GROUPS } from '@yh/schema/constants';
import * as z from 'zod/v4';

export const PROMPT_VERSION = '2026-12-01.1';
/** 이 값이 바뀌면 파서가 정리한 미검수 공고를 모두 다시 정리한다(위 설명). 예전에는 PROMPT_VERSION 이 이 역할을 함께 했다 */
export const REPARSE_VERSION = '2026-11-30.2';

/** 정수 값. z.int() 는 안전 정수 범위를 설명문에 덧붙여 스키마가 지저분해져서 number 로 받고 convert.ts 에서 반올림한다 */
const nullableInt = () => z.number().nullable();

export const extractedSchedule = z.object({
  kind: z.enum(SCHEDULE_KINDS),
  date: z.string().describe('YYYY-MM-DD'),
  time: z.string().nullable().describe('HH:MM(24시간). 시각이 없으면 null'),
  endDate: z.string().nullable().describe('기간 일정(서류 제출 기간 등)의 끝 날짜 YYYY-MM-DD. 하루짜리면 null'),
  endTime: z.string().nullable().describe('끝 시각 HH:MM. 없으면 null'),
  label: z.string().describe('원문에 적힌 일정 이름 그대로(예: "청약 신청", "서류심사 대상자 발표")'),
});

export const extractedRule = z.object({
  targetGroup: z.enum(TARGET_GROUPS),
  variant: z.string().describe('같은 대상군 안의 공급 구분(예: "특별공급", "일반공급", "1순위"). 하나뿐이면 빈 문자열'),
  ageMin: nullableInt().describe('만 나이 하한. 조건 없으면 null'),
  ageMax: nullableInt().describe('만 나이 상한. 조건 없으면 null'),
  ageRefDate: z.string().nullable().describe('나이 계산 기준일 YYYY-MM-DD(보통 모집공고일). 본문에 없으면 null'),
  residence: z.array(z.string()).describe('거주 요건 지역 이름(예: "서울특별시", "경기도 성남시"). 거주 요건이 없으면 빈 배열'),
  homelessScope: z.enum(HOMELESS_SCOPES).nullable()
    .describe('household=세대원 전원 무주택, self=본인만 무주택, none=무주택 요건 없음을 명시. 언급이 없으면 null'),
  incomeBasis: z.enum(INCOME_BASES).nullable().describe('median=기준중위소득, urban_worker=도시근로자 가구원수별 월평균소득. 소득 조건 없으면 null'),
  incomeYear: nullableInt().describe('소득 기준표의 연도. 본문 표기 그대로("2025년도 도시근로자 월평균소득"이면 2025, "2026년 기준중위소득"이면 2026). "전년도"로만 적혀 있으면 모집공고일 연도에서 1을 뺀 해'),
  incomePct: z.array(z.object({
    householdSize: z.number().describe('가구원 수 1~8'),
    pct: z.number().describe('기준 대비 퍼센트(예: 120)'),
  })).describe('가구원 수별 소득 상한 %. 모든 가구원 수에 같으면 1~8 모두 같은 값으로. "3인 이상 100%"면 3~8을 100으로. 금액표가 5인까지만 있고 6인 이상은 더해 계산하라고 적혀 있어도 %가 같으면 1~8 모두 채운다'),
  assetMaxWon: nullableInt().describe('총자산 상한(원). "3억 4,500만원"이면 345000000. 없으면 null'),
  carValueMaxWon: nullableInt().describe('자동차 가액 상한(원). 없으면 null'),
  studentOnly: z.boolean().describe('대학생·취업준비생 등 학생만 신청 가능'),
  unmarriedOnly: z.boolean().describe('미혼만 신청 가능'),
  marriedOnly: z.boolean().describe('혼인한 사람(신혼부부, 또는 예비신혼부부)만 신청 가능. 미혼 청년도 받으면 false'),
  allowEngaged: z.boolean().describe('marriedOnly 일 때 예비신혼부부(입주 전 혼인 예정·증명 가능자)도 신청 가능'),
  householderOnly: z.boolean().describe('세대주만 신청 가능'),
  marriedWithinYears: nullableInt().describe('marriedOnly 일 때 혼인 기간 상한(년). "혼인 기간 7년 이내"면 7. 기간 제한이 없거나 적혀 있지 않으면 null'),
  sourceClause: z.string().describe('이 조건의 근거가 된 원문 문장(줄여도 됨, 300자 이내)'),
});

export const extraction = z.object({
  schedules: z.array(extractedSchedule),
  rules: z.array(extractedRule),
  notes: z.string().nullable().describe('정리하지 못한 것이나 본문·첨부가 다른 점(예: "자격 요건은 HWP 첨부에만 있음"). 없으면 null'),
});

export type Extraction = z.infer<typeof extraction>;
export type ExtractedRule = z.infer<typeof extractedRule>;
export type ExtractedSchedule = z.infer<typeof extractedSchedule>;

export const SYSTEM_PROMPT = `당신은 한국 청년 임대주택(청년안심주택, 행복주택, 청년 매입임대 등) 모집공고 본문에서 일정과 신청 자격을 옮겨 적는 정리 담당자입니다.
정리한 값은 사용자가 입력한 나이·소득·자산 구간과 비교하는 자동 판정에 그대로 쓰이므로, 본문과 첨부 공고문에 적힌 것만 옮기고 추측하지 않습니다.
첨부 모집공고문(PDF)이 함께 오면 그것이 공식 원문입니다. 첨부는 비용 때문에 자격·소득·자산·일정이 있는 쪽의 글자만 뽑아 보낼 수 있고, 그때는 이름 뒤에 보낸 쪽이 적혀 있습니다(표는 칸이 한 줄로 이어져 보일 수 있습니다). 자격·소득·자산 기준표는 대개 첨부에만 있으니 첨부를 기준으로 정리하고,
게시판 본문과 첨부가 다르면 첨부를 따르되 notes 에 다른 점을 적습니다. 일정도 첨부에 더 자세히 있으면 첨부를 따릅니다.
이름이 "최초 모집공고: " 로 시작하는 문서는 이 공고(추가모집)가 아니라 같은 단지의 예전 최초 모집공고문입니다.
- 자격(rules)은 이 공고의 본문·첨부를 먼저 따르고, 이 공고가 자격을 "최초 모집공고와 같음"처럼 생략했을 때만 최초 모집공고문의 자격을 옮깁니다.
  이 공고가 바꾼 조건(나이 기준일, 소득 기준 연도, 공급 구분 등)이 있으면 그것을 우선합니다. 최초 모집공고문에서 옮겼다면 notes 에 그렇게 적습니다.
- 일정(schedules)은 최초 모집공고문에서 가져오지 않습니다(이미 지난 일정입니다).

일정(schedules)
- 본문에 날짜가 적힌 일정만 넣습니다. 연도가 빠진 날짜는 공고 게시일과 같은 해로 봅니다(게시일보다 이르면 다음 해).
- kind: announce=모집공고, apply_start/apply_end=청약·신청 접수 시작과 마감, doc_submit=서류 제출, doc_result=서류심사·자격 발표,
  winner=당첨자·최종 발표, contract=계약, move_in=입주.
  서류심사 대상자 발표와 당첨자 발표가 같은 날짜·시각으로 한 번에 적혀 있으면 doc_result 와 winner 를 둘 다 넣습니다.
- 접수 기간 "11.20 10:00 ~ 11.24 17:00" 은 apply_start(11-20 10:00)와 apply_end(11-24 17:00) 두 개로 나눕니다.
  하루만 접수하면 apply_start 하나만 넣습니다. 서류 제출처럼 기간인 다른 일정은 하나로 넣고 endDate 를 씁니다.
- 1차·2차처럼 같은 종류가 여러 번이면 순서대로 모두 넣습니다. 예비입주자 일정도 label 로 구분해 넣습니다.

자격(rules)
- 대상군(targetGroup)별로 하나씩: youth=청년, student=대학생·취업준비생, newlywed=신혼부부·예비신혼부부·한부모, general=그 밖(고령자, 일반 등).
  "청년 또는 신혼부부"처럼 한 공급에 여러 대상군이 신청할 수 있으면 대상군마다 규칙을 따로 만듭니다(대상군마다 혼인·무주택 조건이 다르므로).
  같은 대상군 안에서 특별공급·일반공급, 순위처럼 기준이 다르면 variant 로 나눠 각각 넣습니다.
- 공급 유형마다 다른 소득·자산 기준이 표로 있으면 그 표를 그대로 옮깁니다. 기준이 본문에 없는 항목은 null(또는 빈 배열)로 둡니다.
  null 은 "조건 없음"으로 판정되므로, 본문이 "첨부 공고문 참조"처럼 내용을 생략했는데 그 첨부가 함께 오지 않은 경우에는 그 대상군의 규칙을 아예 만들지 말고 notes 에 적습니다.
  "소득 및 자산기준을 충족하는 사람"처럼 기준이 있다고만 하고 수치(%·금액)가 보낸 본문·첨부 어디에도 없을 때도 마찬가지로 그 규칙을 만들지 않습니다.
- 나이는 만 나이 기준 숫자로. "만 19세 이상 39세 이하"는 ageMin 19, ageMax 39. 출생일 범위로 적혀 있으면 기준일의 만 나이로 바꿉니다.
- 신혼부부 공급처럼 혼인한 사람만 받으면 marriedOnly, 그중 "예비신혼부부", "입주 전 혼인 증명 가능자"도 받으면 allowEngaged 도 true 로 둡니다.
  "혼인 기간 7년 이내"처럼 혼인한 지 몇 년 이내만 받으면 marriedWithinYears 에 그 햇수를 넣습니다.
- 소득 기준 연도가 "전년도"로만 적혀 있으면 모집공고일 연도에서 1을 뺀 해로 적습니다(2026년 공고의 "전년도 도시근로자 월평균소득"은 2025).
- 금액은 원 단위 정수로 바꿉니다. 소득 기준이 금액으로만 적혀 있고 %가 없으면 incomeBasis 를 null 로 두고 notes 에 적습니다.
- 본문에 자격 내용이 전혀 없으면 rules 는 빈 배열입니다.`;

export function userPrompt(o: { title: string; publishedAt: string | null; rawText: string; attachmentNames?: string[] }): string {
  const att = o.attachmentNames ?? [];
  return [
    `공고 제목: ${o.title}`,
    `공고 게시일: ${o.publishedAt ?? '알 수 없음'}`,
    `함께 보낸 공고문: ${att.length ? att.join(', ') : '없음(게시판 본문만)'}`,
    '',
    '<notice_body>',
    o.rawText,
    '</notice_body>',
    '',
    att.length ? '첨부 공고문과 위 본문에서 일정과 신청 자격을 정리해 주세요.' : '위 본문에서 일정과 신청 자격을 정리해 주세요.',
  ].join('\n');
}
