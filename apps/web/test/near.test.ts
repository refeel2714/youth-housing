import { describe, expect, it } from 'vitest';
import { commutes, hasPlaces, nearOf, stationsIn } from '../src/profile/near';
import { sanitizePlaces } from '../src/profile/store';

describe('자주 가는 곳 → 가까운 주택', () => {
  it('없는 역·이상한 값은 버린다', () => {
    expect(sanitizePlaces({ home: '강남', work: '없는역', prefer: 3 })).toEqual({ home: '강남' });
    expect(sanitizePlaces(null)).toEqual({});
    expect(hasPlaces({})).toBe(false);
  });

  it('같은 역이면 0분, 20분 넘으면 추천 없음', () => {
    expect(nearOf({ work: '천호' }, ['천호'])).toEqual({ place: 'work', station: '천호', minutes: 0 });
    expect(nearOf({ home: '노원' }, ['강남'])).toBeNull();
    expect(nearOf({}, ['강남'])).toBeNull();
    expect(nearOf({ home: '강남' }, [])).toBeNull();
  });

  it('여러 곳 중 가장 가까운 곳으로', () => {
    const n = nearOf({ home: '노원', work: '잠실' }, ['천호']);
    expect(n?.place).toBe('work');
    expect(n!.minutes).toBeLessThanOrEqual(20);
  });

  it('단지 이름·제목에서 역 찾기, 장소마다 걸리는 시간', () => {
    const st = stationsIn(['회기역', '회기역 하트리움', null, '[역세권 청년주택] 회기역 하트리움 추가모집']);
    expect(st).toEqual(['회기']);
    const c = commutes({ home: '노원', prefer: '청량리' }, st);
    expect(c.map(x => [x.place, x.to])).toEqual([['home', '회기'], ['prefer', '회기']]);
    expect(c[1]!.minutes).toBeLessThanOrEqual(5);
  });
});
