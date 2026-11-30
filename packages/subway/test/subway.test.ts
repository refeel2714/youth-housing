import { describe, expect, it } from 'vitest';
import { buildNetwork, lineKey, stationName, type OverpassResult } from '../src/build';
import { subway } from '../src/data';
import { lineLabel, SubwayNetwork, TRANSFER_MINUTES } from '../src/index';

describe('build', () => {
  it('역 이름에서 "역"·괄호를 떼고, 노선 키를 ref 로', () => {
    expect(stationName('서울역')).toBe('서울');
    expect(stationName('총신대입구(이수)')).toBe('총신대입구');
    expect(stationName('역')).toBe('역');
    expect(lineKey({ ref: '2', name: '서울 지하철 2호선: 내선순환' })).toBe('2');
    expect(lineKey({ name: '서울 경전철 신림선: 샛강 → 관악산' })).toBe('신림선');
  });

  it('노선 relation 의 정차역 순서로 구간을 만들고, 같은 이름 가까운 정차 위치는 한 역으로', () => {
    const osm: OverpassResult = {
      elements: [
        { type: 'relation', id: 1, tags: { type: 'route', route: 'subway', ref: '1', name: '1호선: A → C' },
          members: [{ type: 'node', ref: 11, role: 'stop' }, { type: 'node', ref: 12, role: 'stop' }, { type: 'node', ref: 13, role: 'stop' }] },
        { type: 'relation', id: 2, tags: { type: 'route', route: 'subway', ref: '2', name: '2호선: B → D' },
          members: [{ type: 'node', ref: 22, role: 'stop' }, { type: 'node', ref: 24, role: 'stop' }] },
        { type: 'relation', id: 3, tags: { type: 'route', route: 'train', name: '경부선 KTX: 서울 → 부산' },
          members: [{ type: 'node', ref: 11, role: 'stop' }, { type: 'node', ref: 24, role: 'stop' }] },
        { type: 'node', id: 11, lat: 37.50, lon: 127.00, tags: { name: 'A역' } },
        { type: 'node', id: 12, lat: 37.51, lon: 127.00, tags: { name: 'B' } },
        { type: 'node', id: 13, lat: 37.52, lon: 127.00, tags: { name: 'C' } },
        { type: 'node', id: 22, lat: 37.5101, lon: 127.0001, tags: { name: 'B역' } },
        { type: 'node', id: 24, lat: 37.51, lon: 127.02, tags: { name: 'D' } },
      ],
    };
    const d = buildNetwork(osm);
    expect(d.lines).toEqual(['1', '2']);
    expect(d.stations.map(s => s[0])).toEqual(['A', 'B', 'C', 'D']);
    expect(d.stations[1]![3]).toEqual([0, 1]);
    expect(d.links.map(l => l.slice(0, 3))).toEqual([[0, 0, 1], [0, 1, 2], [1, 1, 3]]);
    const net = new SubwayNetwork(d);
    // A→B 1.1km ≈ 2분, B 에서 갈아타기 5분, B→D 1.8km ≈ 3분
    expect(net.minutes('A', 'D')).toBe(Math.round((d.links[0]![3] + d.links[2]![3]) / 10 + TRANSFER_MINUTES));
  });
});

describe('수도권 데이터', () => {
  const net = subway();

  it('같은 이름의 다른 역(양평)은 노선으로 구분한 키', () => {
    expect(net.named('양평').map(s => s.key).sort()).toEqual(['양평|5호선', '양평|경의중앙선']);
    expect(net.station('강남')?.lines).toEqual(['2호선', '신분당선']);
    expect(lineLabel('Silim')).toBe('신림선');
  });

  it('이동 시간이 실제와 비슷하다(±5분)', () => {
    const near = (a: string, b: string, real: number) => {
      const m = net.minutes(a, b)!;
      expect(Math.abs(m - real), `${a}→${b} ${m}분 (실제 약 ${real}분)`).toBeLessThanOrEqual(5);
    };
    near('강남', '홍대입구', 35);
    near('강남', '잠실', 14);
    near('노원', '강남', 45);
    near('수서', '동탄', 20);
    near('신림', '여의도', 15);
    expect(net.minutes('강남', '강남')).toBe(0);
  });

  it('총신대입구와 이수는 갈아타는 같은 역', () => {
    expect(net.minutes('총신대입구', '이수')).toBe(TRANSFER_MINUTES);
  });

  it('글에서 OO역 찾기: 앞에 붙은 말은 떼고, 역세권 같은 말은 무시', () => {
    expect(net.mentioned('[역세권 청년주택] 천호역 한강 리슈빌').map(s => s.name)).toEqual(['천호']);
    expect(net.mentioned('동대문구회기역 하트리움').map(s => s.name)).toEqual(['회기']);
    expect(net.mentioned('고양장항 A-4 행복주택')).toEqual([]);
  });

  it('검색: 앞부분이 맞는 역 먼저', () => {
    expect(net.search('강남').slice(0, 3).map(s => s.name)).toEqual(['강남', '강남대', '강남구청']);
    expect(net.search('역')).toEqual([]);
  });
});
