import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findDate, parseDate, toKstIso } from '../src/lib/dates.js';
import { htmlToText } from '../src/lib/html.js';
import { RegionResolver } from '../src/lib/regions.js';
import { extractSchedules } from '../src/lib/schedule-text.js';
import { parseSeedRegions } from '../src/lib/seed-regions.js';
import { statusFromSchedules } from '../src/lib/status.js';
import { datasets, detailToText, housingTypeOf, isYouthRelevant, schedulesFromDetail, toNotice as lhToNotice } from '../src/sources/lh-api.js';
import { addressOf, parseAttachments, toNotice, type SeoulListResponse } from '../src/sources/seoul-housing.js';
import { lhComplexes, seoulComplex, seoulComplexName } from '../src/lib/complex.js';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const seedSql = readFileSync(new URL('../../../supabase/seed.sql', import.meta.url), 'utf8');
const regions = new RegionResolver(parseSeedRegions(seedSql));
const seoulList = JSON.parse(fixture('seoul-list.json')) as SeoulListResponse;
const [priv, pub] = seoulList.resultList;

describe('dates', () => {
  it.each([
    ['2026-11-26', '2026-11-26', null],
    ['2026.07.31.(화)', '2026-07-31', null],
    ['2026. 08. 11. (화) 10:00', '2026-08-11', '10:00'],
    ['‘26. 11. 30. (월) 09:00', '2026-11-30', '09:00'],
    ["'26. 12. 01. (화) 16:00", '2026-12-01', '16:00'],
    ['20261126', '2026-11-26', null],
    ['2026년 3월 5일', '2026-03-05', null],
  ])('%s', (input, date, time) => {
    expect(parseDate(input)).toEqual({ date, time });
  });

  it('없는 날짜는 버린다', () => {
    expect(parseDate('2026.02.30')).toBeNull();
    expect(findDate('추후 개별 연락')).toBeNull();
  });

  it('KST ISO', () => {
    expect(toKstIso({ date: '2026-08-11', time: '10:00' })).toBe('2026-08-11T10:00:00+09:00');
    expect(toKstIso({ date: '2026-08-11', time: null })).toBe('2026-08-11T00:00:00+09:00');
  });
});

describe('htmlToText', () => {
  it('인라인 태그는 붙이고 블록 태그로 줄을 나눈다', () => {
    expect(htmlToText('<p><span>■ </span><span>청약</span><span>: 2026.</span></p><p>&nbsp;</p><p>둘째&amp;줄</p>'))
      .toBe('■ 청약: 2026.\n둘째&줄');
  });
});

describe('extractSchedules', () => {
  it('민간 공고: 같은 날 시간 범위, "추후 개별 연락"은 건너뜀', () => {
    const s = extractSchedules(htmlToText(priv!.content!));
    expect(s.map(x => [x.kind, x.start.date, x.start.time, x.end?.date ?? null, x.end?.time ?? null])).toEqual([
      ['announce', '2026-11-26', null, null, null],
      ['apply_start', '2026-11-30', '09:00', null, null],
      ['apply_end', '2026-11-30', '17:00', null, null],
      ['doc_result', '2026-12-01', '16:00', null, null],
    ]);
  });

  it('공공 공고: 접수 기간·서류제출 기간·당첨자 발표', () => {
    const s = extractSchedules(htmlToText(pub!.content!));
    expect(s.map(x => [x.kind, x.start.date, x.start.time, x.end?.date ?? null])).toEqual([
      ['announce', '2026-07-31', null, null],
      ['apply_start', '2026-08-11', '10:00', null],
      ['apply_end', '2026-08-13', '17:00', null],
      ['doc_result', '2026-08-21', null, null],
      ['doc_submit', '2026-08-31', null, '2026-09-02'],
      ['winner', '2026-12-11', null, null],
    ]);
  });
});

describe('regions', () => {
  it('시드에서 서울·경기·인천 시군구를 읽는다', () => {
    const rows = parseSeedRegions(seedSql);
    expect(rows.filter(r => r.sido === '서울특별시' && r.sigungu).length).toBe(25);
    expect(rows.filter(r => r.sido === '경기도' && r.sigungu).length).toBe(55);
    expect(rows.filter(r => r.sido === '인천광역시' && r.sigungu).length).toBe(11);
    expect(new Set(rows.map(r => r.code)).size).toBe(rows.length);
  });

  it.each([
    ['서울특별시 동대문구 망우로 46', undefined, ['11230', '11000']],
    ['동대문구 망우로 46', '서울특별시', ['11230', '11000']],
    ['경기도 수원시 장안구 파장동', undefined, ['41111', '41000']],
    ['경기 남양주시 별내동', undefined, ['41360', '41000']],
    ['경기도 양주시 옥정동', undefined, ['41630', '41000']],
    ['인천광역시 검단구 원당대로', undefined, ['28290', '28000']],
    ['경기도 어딘가', undefined, ['41000']],
  ])('%s', (addr, def, codes) => {
    expect(regions.resolveAddress(addr, def)).toEqual(codes);
  });
});

describe('서울주거포털', () => {
  const now = new Date('2026-11-26T12:00:00+09:00');

  it('민간 추가모집 공고', () => {
    const atts = parseAttachments(fixture('seoul-view-files.html'));
    const n = toNotice(priv!, atts, { regions, now });
    expect(n).toMatchObject({
      externalId: '6889',
      title: '[민간임대] 회기역 하트리움 추가모집공고',
      housingType: 'youth_safe_private',
      urlOriginal: 'https://soco.seoul.go.kr/youth/bbs/BMSR00015/view.do?boardId=6889&menuNo=400008',
      urlApply: 'https://www.doojin2030.co.kr/',
      publishedAt: '2026-11-26',
      status: 'upcoming',
      regionCodes: ['11000', '11230'],
    });
    expect(n.schedules.find(s => s.kind === 'apply_start')).toEqual({
      kind: 'apply_start', startsAt: '2026-11-30T09:00:00+09:00', endsAt: null, allDay: false, note: '청약신청',
    });
    expect(n.rawText).toContain('첨부파일:\n- 민간_261126_회기역_하트리움_청년안심주택 추가모집공고문.pdf https://soco.seoul.go.kr/coHouse/cmmn/file/fileDown.do?atchFileId=bc4bd28b5422432ebed557718c6263ab&fileSn=1');
    expect(atts).toHaveLength(1);
  });

  it('공공 모집공고: 위치가 없으면 서울 전체 코드, 접수 끝난 공고는 closed', () => {
    const n = toNotice(pub!, [], { regions, now });
    expect(n.housingType).toBe('youth_safe_public');
    expect(n.regionCodes).toEqual(['11000']);
    expect(n.status).toBe('closed');
    expect(n.urlApply).toBe('https://www.i-sh.co.kr/app/index.do');
    expect(toNotice(pub!, [], { regions, now: new Date('2026-08-12T09:00:00+09:00') }).status).toBe('open');
  });

  it('본문에 일정이 없으면 목록 칸(게시일·청약신청일)으로 채운다', () => {
    const n = toNotice({ ...priv!, content: '<p>첨부 공고문 참조</p>' }, [], { regions, now });
    expect(n.schedules.map(s => [s.kind, s.startsAt, s.allDay])).toEqual([
      ['announce', '2026-11-26T00:00:00+09:00', true],
      ['apply_start', '2026-11-30T00:00:00+09:00', true],
    ]);
  });
});

describe('status', () => {
  const sch = (kind: 'apply_start' | 'apply_end', startsAt: string, allDay: boolean) =>
    ({ kind, startsAt, endsAt: null, allDay, note: null });

  it('마감일만 날짜면 그날 끝까지 접수', () => {
    const s = [sch('apply_start', '2026-12-01T00:00:00+09:00', true), sch('apply_end', '2026-12-03T00:00:00+09:00', true)];
    expect(statusFromSchedules(s, new Date('2026-12-03T23:00:00+09:00'))).toBe('open');
    expect(statusFromSchedules(s, new Date('2026-12-04T00:00:00+09:00'))).toBe('closed');
    expect(statusFromSchedules(s, new Date('2026-11-30T23:59:00+09:00'))).toBe('upcoming');
  });

  it('접수 일정이 없으면 null', () => {
    expect(statusFromSchedules([], new Date())).toBeNull();
  });
});

describe('LH 응답 다루기', () => {
  it('데이터셋을 이름별로 모은다', () => {
    const ds = datasets([{ dsSch: [{ PAGE: '1' }] }, { dsList: [{ PAN_ID: 'A' }, { PAN_ID: 'B' }], resHeader: [{ SS_CODE: 'Y' }] }]);
    expect(ds.dsList).toHaveLength(2);
    expect(detailToText(ds)).toBe('[dsList #1]\nPAN_ID: A\n[dsList #2]\nPAN_ID: B');
  });

  it('청년 관련 유형만', () => {
    expect(isYouthRelevant({ AIS_TP_CD_NM: '행복주택', PAN_NM: '남양주별내 행복주택 입주자 모집' })).toBe(true);
    expect(isYouthRelevant({ AIS_TP_CD_NM: '국민임대', PAN_NM: '수원 국민임대 예비입주자 모집' })).toBe(false);
    expect(housingTypeOf({ AIS_TP_CD_NM: '행복주택', PAN_NM: 'x' })).toBe('happy_house');
    expect(housingTypeOf({ AIS_TP_CD_NM: '매입임대', PAN_NM: '2026년 청년 매입임대주택 입주자 모집' })).toBe('youth_purchase_rental');
  });
});

describe('LH 상세 일정(활용가이드 예제)', () => {
  const detail = JSON.parse(fixture('lh-detail-062.json'));
  const listRow = {
    PAN_SS: '접수중', RNUM: '1', PAN_NT_ST_DT: '2016.12.23', AIS_TP_CD: '07', SPL_INF_TP_CD: '062',
    CNP_CD_NM: '경기도', PAN_ID: '2015122300001155', UPP_AIS_TP_NM: '임대주택', AIS_TP_CD_NM: '행복주택',
    CLSG_DT: '2017.01.06', PAN_DT: '20161223', UPP_AIS_TP_CD: '06', PAN_NM: '오산세교 행복주택 입주자 모집',
    ALL_CNT: '1', DTL_URL: ' https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?panId=2015122300001155&mi=1026',
    CCR_CNNT_SYS_DS_CD: '03',
  };

  it('dsSplScdl → 일정. 같은 날이면 시각 있는 신청일시를 남기고, 단지별 중복은 합친다', () => {
    const ds = datasets(detail);
    expect(schedulesFromDetail(ds).map(s => [s.kind, s.startsAt, s.allDay])).toEqual([
      ['apply_start', '2017-01-02T00:00:00+09:00', true],
      ['apply_start', '2017-01-06T10:00:00+09:00', false],
      ['apply_end', '2017-01-06T16:00:00+09:00', false],
      ['winner', '2017-01-30T00:00:00+09:00', true],
    ]);
  });

  it('공고 하나로: 단지 주소로 지역, 라벨 표(…Nm)는 본문에서 뺀다', () => {
    const n = lhToNotice(listRow, detail, { regions, now: new Date('2026-11-26T12:00:00+09:00') });
    expect(n).toMatchObject({
      externalId: '2015122300001155',
      housingType: 'happy_house',
      publishedAt: '2016-12-23',
      status: 'closed',
      urlOriginal: 'https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?panId=2015122300001155&mi=1026',
    });
    // 오산시 + 경기도, 인천 "서구"는 2026-07 개편 전 이름이라 시도 코드만. 접수처(진주시)는 제외
    expect(n.regionCodes).toEqual(['28000', '41000', '41370']);
    expect(n.rawText).toContain('LGDN_ADR: 경기도 오산시 여계산로');
    expect(n.rawText).toContain('AHFL_URL: https://apply.lh.or.kr/lhapply/lhFile.do?fileid=26091001');
    expect(n.rawText).not.toContain('dsSbdNm');
    expect(n.schedules[0]).toMatchObject({ kind: 'announce', startsAt: '2016-12-23T00:00:00+09:00' });
  });

  it('상세가 비어도 목록 게시일·마감일로 일정', () => {
    const n = lhToNotice(listRow, [], { regions, now: new Date('2017-01-03T12:00:00+09:00') });
    expect(n.schedules.map(s => s.kind)).toEqual(['announce', 'apply_end']);
    expect(n.regionCodes).toEqual(['41000']);
  });
});

describe('단지', () => {
  it('LH 상세 dsSbd → 단지(주소로 시군구, 세대수·면적·입주 예정)', () => {
    const detail = JSON.parse(fixture('lh-detail-062.json'));
    const ds = datasets(detail);
    const cs = lhComplexes(ds.dsSbd ?? [], regions);
    expect(cs.map(c => [c.name, c.regionCode, c.households, c.areaRange, c.moveIn])).toEqual([
      ['오산세교 A-6BL 국민임대주택', regions.resolveAddress('경기도 오산시')[0], 736, '36.42~59.9', '2015.10'],
      ['인천청라 A25BL 국민임대', regions.resolveAddress('인천광역시 서구')[0], 1255, '36.66~59.95', '2011.09'],
    ]);
    expect(cs[0]!.address).toBe('경기도 오산시 여계산로 10 (금암마을휴먼시아7단지아파트)');
    expect(cs[0]!.nameNorm).toBe('오산세교a6bl국민임대주택');
  });

  it('LH 상세를 못 받으면 단지 연결을 건드리지 않는다(undefined)', () => {
    const row = { PAN_ID: '1', PAN_NM: '행복주택', AIS_TP_CD_NM: '행복주택', CNP_CD_NM: '서울특별시', PAN_DT: '20261101' };
    expect(lhToNotice(row, [], { regions, now: new Date('2026-11-30T00:00:00Z') }).complexes).toBeUndefined();
  });

  it('서울 제목 → 단지 이름, 공공 공고는 단지 없음', () => {
    expect(seoulComplexName('[민간임대] 가좌역 스타타워 입주자 추가모집공고')).toBe('가좌역 스타타워');
    expect(seoulComplexName('[민간임대] 천호역 천호한강청년주택 추가모집공고')).toBe('천호역 천호한강청년주택');
    expect(seoulComplexName('[민간임대] 동대문역사문화공원역 166타워 추가모집공고(수정)')).toBe('동대문역사문화공원역 166타워');
    expect(seoulComplexName('[민간임대] 태릉입구역 와이엔타워 예비자 추가모집공고')).toBe('태릉입구역 와이엔타워');
    expect(seoulComplexName('[민간임대] 종암경찰서역(예정) 라온프라이빗 종암 최초모집공고')).toBe('종암경찰서역(예정) 라온프라이빗 종암');
    expect(seoulComplexName('[공공임대] 2026년 2차 청년안심주택 모집공고')).toBeNull();
  });

  it('서울 민간 공고 → 단지(구 코드, 주소, 사업자, 역). 회차가 달라도 비교용 이름이 같다', () => {
    const n = toNotice(priv!, [], { regions, now: new Date('2026-11-30T00:00:00Z') });
    expect(n.complexes).toHaveLength(1);
    const c = n.complexes![0]!;
    expect(c).toMatchObject({ name: '회기역 하트리움', address: '서울특별시 동대문구 망우로 46', operator: '(주)두진', station: '회기역' });
    expect(c.regionCode).toBe(regions.resolveAddress('서울특별시 동대문구')[0]);
    expect(seoulComplex('[민간임대] 회기역 하트리움 최초모집공고', [c.regionCode], null, null)!.nameNorm).toBe(c.nameNorm);
    expect(toNotice(pub!, [], { regions, now: new Date('2026-11-30T00:00:00Z') }).complexes).toEqual([]);
  });

  it('위치 줄에서 주소만', () => {
    expect(addressOf('■주택위치 : 서울특별시 동대문구 망우로 46 (1호선 회기역)')).toBe('서울특별시 동대문구 망우로 46');
    expect(addressOf('위치: 역에서 5분')).toBeNull();
  });
});
