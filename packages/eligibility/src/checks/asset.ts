import { ASSET_BANDS, CAR_BANDS, compareBandToMax, findBand, formatWon, type Band } from '../bands.js';
import type { CheckName, CheckResult, EligibilityRule, Profile } from '../types.js';

/** 구간에 걸쳐 판정을 못 할 때 덧붙이는 안내 */
export const EXACT_HINT = '정확한 금액을 넣으면 바로 알 수 있어요';

function bandCheck(check: CheckName, label: string, bands: Band[], code: string | undefined, amount: number | undefined, max: number | null): CheckResult {
  if (max === null) return { check, v: 'pass', message: null };
  const limit = `기준 ${formatWon(max)} 이하`;
  // 정확한 금액이 있으면 구간보다 먼저 쓴다(경계에 걸쳐 '확인 필요'가 되는 일이 없다)
  if (amount !== undefined) {
    const ok = amount <= max;
    return { check, v: ok ? 'pass' : 'fail', message: `${label}: ${amount === 0 ? '없음' : formatWon(amount)} → ${limit} ${ok ? '충족' : '초과'}` };
  }
  const band = findBand(bands, code);
  if (!band) return { check, v: 'unknown', message: `${label}: 금액을 입력하면 확인할 수 있어요 (${limit})` };
  const v = compareBandToMax(band, max);
  const verdict = v === 'pass' ? '충족' : v === 'fail' ? '초과' : `구간에 걸쳐 있어 확인 필요. ${EXACT_HINT}`;
  return { check, v, message: `${label}: ${band.label} → ${limit} ${verdict}` };
}

export const checkAsset = (rule: EligibilityRule, p: Profile) =>
  bandCheck('asset', '자산', ASSET_BANDS, p.assetBand, p.assetAmount, rule.assetMax);

export const checkCar = (rule: EligibilityRule, p: Profile) =>
  bandCheck('car', '자동차', CAR_BANDS, p.carBand, p.carAmount, rule.carValueMax);
