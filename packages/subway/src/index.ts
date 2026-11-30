// 수도권 전철 최소 이동 시간(어림). 역·구간은 data/subway.json(OpenStreetMap, build.ts 로 만듦).
// 대기 시간은 빼고 타는 시간 + 갈아타기만 센다. 실제 앱 길찾기와 몇 분 차이 날 수 있다.
import type { SubwayData } from './build';

export type { SubwayData } from './build';

/** 갈아타기 한 번에 드는 시간(걷기 + 기다리기 어림), 분 */
export const TRANSFER_MINUTES = 5;
/** '가깝다'의 기준, 분 */
export const NEAR_MINUTES = 20;

const LINE_LABELS: Record<string, string> = {
  '수인·분당': '수인분당선', '경의·중앙': '경의중앙선', 신분당: '신분당선', 경강: '경강선', 경춘: '경춘선', 서해: '서해선',
  공항철도: '공항철도', 용인: '에버라인', I2: '인천2호선', 인천1: '인천1호선', U: '의정부경전철', W: '우이신설선',
  Silim: '신림선', '김포 골드라인': '김포골드라인', 'GTX-A': 'GTX-A',
};
export const lineLabel = (key: string) => LINE_LABELS[key] ?? (/^\d+$/.test(key) ? `${key}호선` : key);

/** OSM 에서 이름이 달라 다른 역이 된 같은 환승역 */
const SAME_STATIONS: [string, string][] = [['총신대입구', '이수']];

export interface Station {
  /** 저장용 키. 이름이 하나뿐이면 이름, 같은 이름이 여럿이면 '이름|첫 노선' */
  key: string;
  name: string;
  lines: string[];
  lat: number;
  lon: number;
}

export class SubwayNetwork {
  readonly stations: Station[];
  private readonly byKey = new Map<string, number>();
  private readonly byName = new Map<string, number[]>();
  /** 상태 = (역, 노선). adj[state] = [다음 state, 분][] */
  private readonly stateOf: Map<number, number>[];
  private readonly stateStation: number[] = [];
  private readonly adj: [number, number][][] = [];
  private readonly cache = new Map<number, Float64Array>();

  constructor(data: SubwayData) {
    const count = new Map<string, number>();
    for (const [name] of data.stations) count.set(name, (count.get(name) ?? 0) + 1);
    this.stations = data.stations.map(([name, lat, lon, lines]) => {
      const labels = lines.map(l => lineLabel(data.lines[l]!));
      return { key: count.get(name)! > 1 ? `${name}|${labels[0]}` : name, name, lines: labels, lat, lon };
    });
    this.stations.forEach((s, i) => {
      this.byKey.set(s.key, i);
      this.byName.set(s.name, [...(this.byName.get(s.name) ?? []), i]);
    });

    this.stateOf = data.stations.map(() => new Map());
    const state = (station: number, line: number) => {
      let id = this.stateOf[station]!.get(line);
      if (id === undefined) {
        id = this.adj.length;
        this.adj.push([]);
        this.stateStation.push(station);
        this.stateOf[station]!.set(line, id);
      }
      return id;
    };
    for (const [l, a, b, t] of data.links) {
      const sa = state(a, l), sb = state(b, l);
      this.adj[sa]!.push([sb, t / 10]);
      this.adj[sb]!.push([sa, t / 10]);
    }
    // 같은 역 안에서 노선 갈아타기
    for (const states of this.stateOf) {
      const ids = [...states.values()];
      for (const x of ids) for (const y of ids) if (x !== y) this.adj[x]!.push([y, TRANSFER_MINUTES]);
    }
    for (const [a, b] of SAME_STATIONS) {
      for (const i of this.byName.get(a) ?? []) for (const j of this.byName.get(b) ?? []) {
        for (const x of this.stateOf[i]!.values()) for (const y of this.stateOf[j]!.values()) {
          this.adj[x]!.push([y, TRANSFER_MINUTES]);
          this.adj[y]!.push([x, TRANSFER_MINUTES]);
        }
      }
    }
  }

  station(key: string): Station | undefined {
    const i = this.byKey.get(key);
    return i === undefined ? undefined : this.stations[i];
  }

  /** 이름('역' 있어도 됨)으로 찾기. 같은 이름 역이 여럿이면 모두 */
  named(name: string): Station[] {
    const n = name.trim().replace(/역$/, '');
    return (this.byName.get(n) ?? []).map(i => this.stations[i]!);
  }

  /** 입력창 자동완성. 앞부분이 맞는 역 먼저, 그다음 중간에 들어간 역 */
  search(query: string, limit = 8): Station[] {
    const q = query.trim().replace(/\s/g, '').replace(/역$/, '');
    if (!q) return [];
    const head: Station[] = [], mid: Station[] = [];
    for (const s of this.stations) {
      if (s.name.startsWith(q)) head.push(s);
      else if (s.name.includes(q)) mid.push(s);
    }
    const byLen = (a: Station, b: Station) => a.name.length - b.name.length || a.name.localeCompare(b.name, 'ko');
    return [...head.sort(byLen), ...mid.sort(byLen)].slice(0, limit);
  }

  /** from 역에서 모든 역까지 최소 시간(분). 못 가면 Infinity */
  minutesFrom(fromKey: string): Float64Array | null {
    const from = this.byKey.get(fromKey);
    if (from === undefined) return null;
    const hit = this.cache.get(from);
    if (hit) return hit;
    const dist = new Float64Array(this.adj.length).fill(Infinity);
    const heap = new MinHeap();
    for (const s of this.stateOf[from]!.values()) { dist[s] = 0; heap.push(0, s); }
    while (heap.size) {
      const [d, s] = heap.pop()!;
      if (d > dist[s]!) continue;
      for (const [n, w] of this.adj[s]!) {
        const nd = d + w;
        if (nd < dist[n]!) { dist[n] = nd; heap.push(nd, n); }
      }
    }
    const out = new Float64Array(this.stations.length).fill(Infinity);
    dist.forEach((d, s) => { const st = this.stateStation[s]!; if (d < out[st]!) out[st] = d; });
    this.cache.set(from, out);
    return out;
  }

  /** 두 역 사이 최소 시간(분, 반올림). 모르는 역이면 null */
  minutes(fromKey: string, toKey: string): number | null {
    const to = this.byKey.get(toKey);
    const all = this.minutesFrom(fromKey);
    if (to === undefined || !all) return null;
    const m = all[to]!;
    return Number.isFinite(m) ? Math.round(m) : null;
  }

  /**
   * 글에서 'OO역'으로 적힌 역을 찾는다. '동대문구회기역' 처럼 앞에 붙은 말은 떼고 가장 긴 역 이름을 고른다.
   * 단지 이름·가까운 역·공고 제목에서 단지 역을 찾을 때 쓴다.
   */
  mentioned(text: string): Station[] {
    const found = new Map<string, Station>();
    for (const m of text.matchAll(/([가-힣0-9·]+)역/g)) {
      const token = m[1]!;
      for (let i = 0; i <= token.length - 2; i++) {
        const hits = this.named(token.slice(i));
        if (hits.length) { for (const s of hits) found.set(s.key, s); break; }
      }
    }
    return [...found.values()];
  }
}

class MinHeap {
  private d: number[] = [];
  private v: number[] = [];
  get size() { return this.d.length; }
  push(d: number, v: number) {
    this.d.push(d); this.v.push(v);
    let i = this.d.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.d[p]! <= this.d[i]!) break;
      this.swap(i, p); i = p;
    }
  }
  pop(): [number, number] | undefined {
    if (!this.d.length) return undefined;
    const top: [number, number] = [this.d[0]!, this.v[0]!];
    const ld = this.d.pop()!, lv = this.v.pop()!;
    if (this.d.length) {
      this.d[0] = ld; this.v[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < this.d.length && this.d[l]! < this.d[m]!) m = l;
        if (r < this.d.length && this.d[r]! < this.d[m]!) m = r;
        if (m === i) break;
        this.swap(i, m); i = m;
      }
    }
    return top;
  }
  private swap(a: number, b: number) {
    [this.d[a], this.d[b]] = [this.d[b]!, this.d[a]!];
    [this.v[a], this.v[b]] = [this.v[b]!, this.v[a]!];
  }
}
