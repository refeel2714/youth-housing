// OpenStreetMap(Overpass) 노선 데이터 → 수도권 전철 역·구간 표.
// 역 순서와 좌표만 OSM 에서 가져오고, 구간 시간은 역 사이 직선거리로 어림한다.
// 데이터 출처 표기: © OpenStreetMap contributors (ODbL)

/** Overpass 질의. 수도권을 덮는 사각형 안의 전철 노선(relation)과 정차역(node) */
export const OVERPASS_QUERY = `[out:json][timeout:180];
rel["type"="route"]["route"~"^(subway|light_rail|train|monorail)$"](36.9,126.3,38.0,127.7);
out body;
node(r:"stop");
out;`;

export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  members?: { type: string; ref: number; role: string }[];
}
export interface OverpassResult { osm3s?: { timestamp_osm_base?: string }; elements: OsmElement[] }

export interface SubwayData {
  /** OSM 기준 시각 */
  osmBase: string | null;
  /** 노선 이름(1, 2, …, 수인·분당, 신분당 …) */
  lines: string[];
  /** [역 이름('역' 없이), 위도, 경도, 노선 번호들]. 배열 위치가 역 번호 */
  stations: [string, number, number, number[]][];
  /** [노선 번호, 역 a, 역 b, 걸리는 시간(0.1분 단위)]. 양방향 */
  links: [number, number, number, number][];
}

/** 같은 이름이라도 이만큼 떨어져 있으면 다른 역(5호선 양평 ↔ 경의·중앙선 양평) */
const SAME_STATION_KM = 2;

// 일반 열차·관광 열차·북한 노선은 뺀다. train 중에서는 수도권 전철만 쓴다
const METRO_TRAIN = /수도권|수인·분당|신분당|경의·중앙|공항철도 일반|GTX/;
const EXCLUDE = /KTX|ITX|무궁화|새마을|교외선|월미|셔틀트레인|자기부상|직통|Pyongyang|Sinuiju|임시승강장/;

export function isMetroRoute(tags: Record<string, string>): boolean {
  const name = tags.name ?? '';
  if (EXCLUDE.test(name) || !tags.route) return false;
  if (tags.route === 'train') return METRO_TRAIN.test(name);
  return ['subway', 'light_rail', 'monorail'].includes(tags.route);
}

/** '서울 지하철 2호선: 내선순환' → '2'. ref 가 없으면 이름 앞부분 */
export function lineKey(tags: Record<string, string>): string {
  const ref = tags.ref?.trim();
  if (ref) return ref === 'AREX' ? '공항철도' : ref;
  const head = (tags.name ?? '').split(':')[0]!.trim();
  return head.replace(/^(수도권 전철|서울 지하철|서울 경전철|수도권 광역급행철도)\s*/, '').replace(/\s*급행$/, '');
}

/** '서울역' → '서울', '총신대입구(이수)' → '총신대입구', 'Seoul' 같은 영문만 있으면 그대로 */
export function stationName(raw: string): string {
  let s = raw.replace(/\s*\(.*?\)\s*/g, '').trim();
  if (s.length > 1 && s.endsWith('역')) s = s.slice(0, -1);
  return s;
}

export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * 역 사이 걸리는 시간(분). 정차·가감속 0.6분 + 직선 1km 당 1.3분.
 * 2호선 한 바퀴(43개 역)가 약 83분으로 실제(약 88분)와 비슷하다. 광역급행(GTX)은 1km 당 0.6분.
 */
export function hopMinutes(km: number, line: string): number {
  return line === 'GTX-A' || line.startsWith('GTX') ? 1 + km * 0.6 : 0.6 + km * 1.3;
}

export function buildNetwork(osm: OverpassResult): SubwayData {
  const nodes = new Map<number, OsmElement>();
  for (const e of osm.elements) if (e.type === 'node') nodes.set(e.id, e);

  const lines: string[] = [];
  const lineIdx = (k: string) => { let i = lines.indexOf(k); if (i < 0) { i = lines.length; lines.push(k); } return i; };

  const stations: { name: string; lat: number; lon: number; n: number; lines: Set<number> }[] = [];
  const byName = new Map<string, number[]>();
  const stationOf = (node: OsmElement): number | null => {
    const raw = node.tags?.name;
    if (!raw || node.lat == null || node.lon == null) return null;
    const name = stationName(raw);
    const here = { lat: node.lat, lon: node.lon };
    for (const i of byName.get(name) ?? []) {
      const s = stations[i]!;
      if (distanceKm(s, here) <= SAME_STATION_KM) {
        // 좌표는 정차 위치들의 평균
        s.lat = (s.lat * s.n + here.lat) / (s.n + 1); s.lon = (s.lon * s.n + here.lon) / (s.n + 1); s.n++;
        return i;
      }
    }
    stations.push({ name, ...here, n: 1, lines: new Set() });
    byName.set(name, [...(byName.get(name) ?? []), stations.length - 1]);
    return stations.length - 1;
  };

  const best = new Map<string, number>();
  const relations = osm.elements
    .filter(e => e.type === 'relation' && e.tags && isMetroRoute(e.tags))
    .sort((a, b) => a.id - b.id);
  for (const rel of relations) {
    const l = lineIdx(lineKey(rel.tags!));
    const stops: number[] = [];
    for (const m of rel.members ?? []) {
      if (m.type !== 'node' || !m.role.startsWith('stop')) continue;
      const node = nodes.get(m.ref);
      const s = node ? stationOf(node) : null;
      if (s != null && stops[stops.length - 1] !== s) stops.push(s);
    }
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1]!, b = stops[i]!;
      stations[a]!.lines.add(l); stations[b]!.lines.add(l);
      const key = `${l}:${Math.min(a, b)}:${Math.max(a, b)}`;
      const t = Math.round(hopMinutes(distanceKm(stations[a]!, stations[b]!), lines[l]!) * 10);
      if (t < (best.get(key) ?? Infinity)) best.set(key, t);
    }
  }

  // 노선에 실제로 쓰인 역만 남기고 번호를 다시 매긴다
  const used = stations.map((s, i) => [s, i] as const).filter(([s]) => s.lines.size > 0);
  const renum = new Map(used.map(([, old], i) => [old, i]));
  return {
    osmBase: osm.osm3s?.timestamp_osm_base ?? null,
    lines,
    stations: used.map(([s]) => [s.name, round4(s.lat), round4(s.lon), [...s.lines].sort((x, y) => x - y)]),
    links: [...best.entries()].map(([k, t]) => {
      const [l, a, b] = k.split(':').map(Number) as [number, number, number];
      return [l, renum.get(a)!, renum.get(b)!, t] as [number, number, number, number];
    }).sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]),
  };
}

const round4 = (x: number) => Math.round(x * 1e4) / 1e4;
