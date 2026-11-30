// 공고 → 단지(complexes) 정보. LH 는 상세 응답 dsSbd(단지정보), 서울주거포털은 민간 공고 제목에서.
import type { RegionResolver } from './regions.js';
import type { CollectedComplex } from '../sources/types.js';
import { complexKey } from '../sources/seoul-origin.js';

/** 비교용 단지 이름: 괄호 안·공백·구두점을 빼고 소문자로 */
export function normComplexName(name: string): string {
  return name.replace(/\([^)]*\)/g, '').replace(/[\s·.,\-_/]/g, '').toLowerCase();
}

/** 주소 → 단지 지역 코드(가장 구체적인 시군구, 없으면 시도) */
export function complexRegion(regions: RegionResolver, address: string, defaultSido?: string): string | null {
  const codes = regions.resolveAddress(address, defaultSido);
  return codes[0] ?? null;
}

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());

/** LH 상세 dsSbd 행들 → 단지. 주소로 지역을 못 찾은 단지는 뺀다 */
export function lhComplexes(rows: Record<string, unknown>[], regions: RegionResolver): CollectedComplex[] {
  const out = new Map<string, CollectedComplex>();
  for (const row of rows) {
    const name = str(row.LCC_NT_NM) || str(row.SBD_LGO_NM);
    const addr = str(row.LGDN_ADR);
    if (!name || !addr) continue;
    const regionCode = complexRegion(regions, addr);
    const nameNorm = normComplexName(name);
    if (!regionCode || nameNorm.length < 2) continue;
    const households = Number(str(row.HSH_CNT).replace(/,/g, ''));
    const key = `${regionCode}|${nameNorm}`;
    if (out.has(key)) continue;
    out.set(key, {
      name, nameNorm, regionCode,
      address: [addr, str(row.LGDN_DTL_ADR)].filter(Boolean).join(' '),
      operator: 'LH',
      areaRange: str(row.DDO_AR) || null,
      households: Number.isInteger(households) && households > 0 ? households : null,
      moveIn: str(row.MVIN_XPC_YM) || null,
      station: null,
    });
    if (out.size >= 30) break;
  }
  return [...out.values()];
}

/**
 * 서울주거포털 제목 → 단지 이름. "[민간임대] 가좌역 스타타워 입주자 추가모집공고" → "가좌역 스타타워".
 * 공공임대 공고(여러 단지를 한 번에 모집)와 단지 이름이 안 남는 제목은 null.
 */
export function seoulComplexName(title: string): string | null {
  if (/^\s*\[공공/.test(title)) return null;
  const name = title
    .replace(/^\s*(\[[^\]]*\]\s*)+/, '')
    .replace(/\s*(청년안심주택|역세권\s*청년주택)?\s*(\d+\s*차\s*)?(입주자\s*|예비자\s*)?(최초|추가|재)?\s*(입주자\s*)?모집\s*공고문?.*$/, '')
    .trim();
  return complexKey(title).length >= 3 && name.length >= 2 ? name : null;
}

/** 서울주거포털 민간 공고의 단지. 비교용 이름은 최초 공고 찾기와 같은 complexKey(회차마다 같은 단지로 묶이게) */
export function seoulComplex(
  title: string, regionCodes: string[], address: string | null, operator: string | null,
): CollectedComplex | null {
  const name = seoulComplexName(title);
  const regionCode = regionCodes.find(c => !c.endsWith('000')) ?? null;
  if (!name || !regionCode) return null;
  return {
    name, nameNorm: complexKey(title).toLowerCase(), regionCode, address, operator,
    areaRange: null, households: null, moveIn: null,
    station: /^(\S+역)(\(예정\))?\s/.exec(name)?.[1] ?? null,
  };
}
