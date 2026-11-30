// 자주 가는 곳(집·직장·선호 위치) 지하철역에서 주택 가까운 역까지 최소 이동 시간으로 '추천'을 붙인다.
import { NEAR_MINUTES } from '@yh/subway';
import { subway } from '@yh/subway/data';
import { PLACE_KINDS, type PlaceKind, type Places } from './store';

export interface Near {
  place: PlaceKind;
  /** 주택 쪽 역 이름 */
  station: string;
  minutes: number;
}

/** 가장 가까운 곳 하나. 20분이 넘으면 null */
export function nearOf(places: Places, stations: string[], limit = NEAR_MINUTES): Near | null {
  const net = subway();
  let best: Near | null = null;
  for (const place of PLACE_KINDS) {
    const from = places[place];
    if (!from) continue;
    for (const to of stations) {
      const m = net.minutes(from, to);
      if (m === null || m > limit) continue;
      if (!best || m < best.minutes) best = { place, station: net.station(to)!.name, minutes: m };
    }
  }
  return best;
}

export const hasPlaces = (places: Places) => PLACE_KINDS.some(k => places[k]);

/** 단지 이름·가까운 역·제목에서 역 키를 찾는다(서버 eligibility 묶음과 같은 규칙) */
export function stationsIn(texts: (string | null | undefined)[]): string[] {
  const net = subway();
  const keys = new Set<string>();
  for (const t of texts) if (t) for (const s of net.mentioned(t)) keys.add(s.key);
  return [...keys];
}

export interface Commute { place: PlaceKind; from: string; to: string; minutes: number | null }

/** 자주 가는 곳마다 주택 역 중 가장 빠른 곳 */
export function commutes(places: Places, stations: string[]): Commute[] {
  const net = subway();
  const out: Commute[] = [];
  for (const place of PLACE_KINDS) {
    const from = places[place];
    if (!from || !stations.length) continue;
    let best: Commute | null = null;
    for (const to of stations) {
      const m = net.minutes(from, to);
      if (!best || (m !== null && (best.minutes === null || m < best.minutes))) {
        best = { place, from: net.station(from)!.name, to: net.station(to)!.name, minutes: m };
      }
    }
    out.push(best!);
  }
  return out;
}
