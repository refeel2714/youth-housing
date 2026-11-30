import raw from '../data/subway.json';
import type { SubwayData } from './build';
import { SubwayNetwork } from './index';

/** 저장소에 넣어 둔 수도권 전철 데이터(© OpenStreetMap contributors, ODbL) */
export const SUBWAY_DATA = raw as unknown as SubwayData;

let net: SubwayNetwork | null = null;
/** 한 번 만들어 두고 같이 쓴다 */
export function subway(): SubwayNetwork {
  return (net ??= new SubwayNetwork(SUBWAY_DATA));
}
