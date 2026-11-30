import type { CheckResult, EligibilityRule, Profile, Verdict } from '../types.js';

type Item = { need: boolean | undefined; have: boolean | undefined; want: boolean; label: string };

/**
 * 혼인 N년 이내. 기준일(보통 모집공고일) 기준으로 혼인일이 N년 전 그날 이후면 충족.
 * 연도만 알면 그해 1월 1일~12월 31일, 월까지 알면 그달 1일~말일 중 어느 날이든 같은 결론일 때만 판정하고, 갈리면 unknown.
 */
export function checkMarriageYears(years: number, refDate: string, year: number | undefined, month: number | undefined):
  { v: Verdict; message: string } {
  if (year === undefined) return { v: 'unknown', message: `혼인 ${years}년 이내인지 보려면 혼인 연도 입력 필요` };
  const mm = month === undefined ? null : String(month).padStart(2, '0');
  const earliest = mm ? `${year}-${mm}-01` : `${year}-01-01`;
  const latest = mm ? `${year}-${mm}-31` : `${year}-12-31`;
  const cutoff = `${Number(refDate.slice(0, 4)) - years}${refDate.slice(4)}`;
  if (earliest > refDate) return { v: 'unknown', message: '혼인 연월이 기준일보다 늦음, 입력 확인 필요' };
  if (earliest >= cutoff) return { v: 'pass', message: `혼인 ${years}년 이내 충족` };
  if (latest < cutoff) return { v: 'fail', message: `혼인 ${years}년 초과` };
  return {
    v: 'unknown',
    message: mm ? `혼인 ${years}년 경계, 혼인신고일로 확인 필요` : `혼인 월을 넣으면 ${years}년 이내인지 알 수 있음`,
  };
}

export function checkExtra(rule: EligibilityRule, p: Profile, today: string): CheckResult {
  const e = rule.extra ?? {};
  const items: Item[] = [
    { need: e.studentOnly, have: p.isStudent, want: true, label: '학생' },
    { need: e.unmarriedOnly, have: p.isMarried, want: false, label: '미혼' },
    { need: e.marriedOnly, have: p.isMarried, want: true, label: '기혼' },
    { need: e.householderOnly, have: p.isHouseholder, want: true, label: '세대주' },
  ].filter(i => i.need === true);
  if (items.length === 0) return { check: 'extra', v: 'pass', message: null };

  let v: Verdict = 'pass';
  const parts: string[] = [];
  for (const i of items) {
    // 예비신혼부부도 받는 공고: 미혼이라도 입주 전에 혼인하면 되므로 탈락이 아니라 확인 필요
    if (i.label === '기혼' && e.allowEngaged && i.have === false) {
      if (v === 'pass') v = 'unknown';
      parts.push('예비신혼부부(입주 전 혼인 예정)면 신청 가능');
      continue;
    }
    if (i.have === undefined) { if (v === 'pass') v = 'unknown'; parts.push(`${i.label} 여부 입력 필요`); }
    else if (i.have !== i.want) { v = 'fail'; parts.push(`${i.label} 요건 미충족`); }
    else if (i.label === '기혼' && e.marriedWithinYears) {
      const m = checkMarriageYears(e.marriedWithinYears, rule.ageRefDate ?? today, p.marriageYear, p.marriageMonth);
      if (m.v === 'fail') v = 'fail';
      else if (m.v === 'unknown' && v === 'pass') v = 'unknown';
      parts.push(m.message);
    }
    else parts.push(`${i.label} 요건 충족`);
  }
  return { check: 'extra', v, message: `기타: ${parts.join(', ')}` };
}
