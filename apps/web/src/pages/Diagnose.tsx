// 30초 자격 진단: 판정에 쓰는 조건만 빠르게 고른다. 금액은 직접 넣거나 구간으로 고르고, 기기에만 저장한다.
import { ASSET_BANDS, CAR_BANDS, INCOME_BANDS, type Band, type Profile } from '@yh/eligibility';
import type { RegionView } from '@yh/schema/constants';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useFilter } from '../lib/filter';
import { useAsync } from '../lib/useAsync';
import { NEAR_MINUTES } from '@yh/subway';
import { subway } from '@yh/subway/data';
import { getPlaces, MAX_AMOUNT, OUTSIDE_METRO, PLACE_KINDS, PLACE_LABELS, saveProfile, getProfile, type PlaceKind, type Places } from '../profile/store';

const THIS_YEAR = Number(new Date().toISOString().slice(0, 4));
/** 만 16~50세 정도. 청년 주택은 대부분 만 19~39세 */
const YEARS = Array.from({ length: 35 }, (_, i) => THIS_YEAR - 16 - i);
/** 혼인 연도: 올해부터 30년 전까지 */
const MARRIAGE_YEARS = Array.from({ length: 31 }, (_, i) => THIS_YEAR - i);
const SIDOS = [
  { code: '11000', label: '서울' },
  { code: '41000', label: '경기' },
  { code: '28000', label: '인천' },
  { code: OUTSIDE_METRO, label: '그 외' },
];
const HOMELESS: { v: NonNullable<Profile['homelessScope']>; label: string; hint: string }[] = [
  { v: 'household', label: '우리 세대 모두 집 없어요', hint: '주민등록등본에 같이 오른 가족 모두 무주택' },
  { v: 'self', label: '나는 없고, 같이 사는 가족은 있어요', hint: '예: 부모님 명의 집에 같이 살아요' },
  { v: 'none', label: '내 명의 집이 있어요', hint: '분양권·입주권 포함' },
];

export function Diagnose() {
  const nav = useNavigate();
  const f = useFilter();
  const [p, setP] = useState<Profile>(() => getProfile() ?? {});
  const [places, setPlaces] = useState<Places>(() => getPlaces());
  const setPlace = (k: PlaceKind, v: string | undefined) =>
    setPlaces(prev => { const next = { ...prev }; if (v) next[k] = v; else delete next[k]; return next; });
  const set = <K extends keyof Profile>(k: K, v: Profile[K] | undefined) =>
    setP(prev => {
      const next = { ...prev };
      if (v === undefined) delete next[k]; else next[k] = v;
      return next;
    });
  const sido = p.regionCode ? (SIDOS.find(s => s.code.slice(0, 2) === p.regionCode!.slice(0, 2))?.code ?? '') : '';

  const submit = () => {
    saveProfile(p, places);
    f.setMine(true);
    nav('/diagnose/result');
  };

  return (
    <main className="page diagnose">
      <header className="page-head">
        <h1>30초 자격 진단</h1>
      </header>
      <p className="muted small lead">
        아는 것만 골라도 돼요. 비워 둔 항목은 ‘확인 필요’로 보여 드려요.
        입력한 조건은 이 기기에만 저장되고 서버로 보내지 않아요.
      </p>

      <form onSubmit={e => { e.preventDefault(); submit(); }}>
        <Field label="태어난 해">
          <div className="inline">
            <select
              aria-label="출생연도"
              value={p.birthYear ?? ''}
              onChange={e => set('birthYear', e.target.value ? Number(e.target.value) : undefined)}
            >
              <option value="">연도 선택</option>
              {YEARS.map(y => <option key={y} value={y}>{y}년</option>)}
            </select>
            <select
              aria-label="태어난 달(선택)"
              value={p.birthMonth ?? ''}
              onChange={e => set('birthMonth', e.target.value ? Number(e.target.value) : undefined)}
            >
              <option value="">월(선택)</option>
              {Array.from({ length: 12 }, (_, i) => i + 1).map(m => <option key={m} value={m}>{m}월</option>)}
            </select>
          </div>
          <Hint>달까지 넣으면 만 나이 경계(예: 만 39세)를 정확히 판단해요.</Hint>
        </Field>

        <Field label="사는 곳">
          <Chips
            label="시도"
            options={SIDOS.map(s => ({ v: s.code, label: s.label }))}
            value={sido || undefined}
            onChange={v => set('regionCode', v)}
          />
          {sido && sido !== OUTSIDE_METRO && (
            <SigunguSelect sido={sido} value={p.regionCode} onChange={v => set('regionCode', v)} />
          )}
          <Hint>주민등록상 주소 기준. 거주 요건이 있는 공고(예: 인천 거주자)를 가려요.</Hint>
        </Field>

        <Field label="집이 있나요?">
          <div className="options" role="group" aria-label="주택 보유">
            {HOMELESS.map(o => (
              <button
                key={o.v}
                type="button"
                className="option"
                aria-pressed={p.homelessScope === o.v}
                onClick={() => set('homelessScope', p.homelessScope === o.v ? undefined : o.v)}
              >
                <span>{o.label}</span>
                <span className="muted small">{o.hint}</span>
              </button>
            ))}
          </div>
          <Chips
            label="세대주 여부"
            options={[{ v: true, label: '세대주예요' }, { v: false, label: '세대원이에요' }]}
            value={p.isHouseholder}
            onChange={v => set('isHouseholder', v)}
          />
        </Field>

        <Field label="가구원 수 (나 포함)">
          <div className="stepper">
            <button type="button" aria-label="한 명 줄이기" disabled={!p.householdSize || p.householdSize <= 1}
              onClick={() => set('householdSize', Math.max(1, (p.householdSize ?? 1) - 1))}>−</button>
            <output aria-live="polite">{p.householdSize ? `${p.householdSize}명` : '선택'}</output>
            <button type="button" aria-label="한 명 늘리기" disabled={(p.householdSize ?? 0) >= 8}
              onClick={() => set('householdSize', Math.min(8, (p.householdSize ?? 0) + 1))}>+</button>
          </div>
          <Hint>주민등록등본에 같이 오른 사람 수예요. 혼자 살면 1명.</Hint>
        </Field>

        <Field label="연소득 (세전, 가구원 합산)">
          <MoneyInput label="연소득" p={p} set={set} amountKey="incomeAmount" bandKey="incomeBand" bands={INCOME_BANDS} />
          <Hint>월급만 있다면 월 세전 급여 × 12. 소득 기준은 가구원 수에 따라 달라져요.</Hint>
        </Field>

        <Field label="총자산">
          <MoneyInput label="총자산" p={p} set={set} amountKey="assetAmount" bandKey="assetBand" bands={ASSET_BANDS} />
          <Hint>예금·적금, 전월세 보증금, 주식, 부동산 등을 더한 금액(빚 빼기 전).</Hint>
        </Field>

        <Field label="자동차">
          <MoneyInput label="자동차 가액" p={p} set={set} amountKey="carAmount" bandKey="carBand" bands={CAR_BANDS} zeroLabel="차 없어요" />
          <Hint>보험 가입 때 정한 차량 가액이에요. 청년안심주택은 대개 4,542만 원 이하예요.</Hint>
        </Field>

        <Field label="나는">
          <Chips label="혼인 여부" options={[{ v: false, label: '미혼' }, { v: true, label: '기혼' }]}
            value={p.isMarried} onChange={v => {
              set('isMarried', v);
              // 기혼이 아니면 혼인 연월은 지운다(판정에 남지 않게)
              if (v !== true) { set('marriageYear', undefined); set('marriageMonth', undefined); }
            }} />
          {p.isMarried && (
            <>
              <div className="inline">
                <select
                  aria-label="혼인 신고 연도"
                  value={p.marriageYear ?? ''}
                  onChange={e => set('marriageYear', e.target.value ? Number(e.target.value) : undefined)}
                >
                  <option value="">혼인 연도</option>
                  {MARRIAGE_YEARS.map(y => <option key={y} value={y}>{y}년</option>)}
                </select>
                <select
                  aria-label="혼인 신고 월(선택)"
                  value={p.marriageMonth ?? ''}
                  onChange={e => set('marriageMonth', e.target.value ? Number(e.target.value) : undefined)}
                >
                  <option value="">월(선택)</option>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map(m => <option key={m} value={m}>{m}월</option>)}
                </select>
              </div>
              <Hint>혼인신고 기준이에요. 신혼부부 공급은 대개 ‘혼인 7년 이내’만 받아요.</Hint>
            </>
          )}
          <Chips label="학생 여부" options={[{ v: true, label: '대학생·취업준비생' }, { v: false, label: '학생 아님' }]}
            value={p.isStudent} onChange={v => set('isStudent', v)} />
        </Field>

        <Field label="자주 가는 곳 (선택)">
          <Hint>가까운 지하철역을 넣으면, 지하철로 {NEAR_MINUTES}분 안에 닿는 주택 공고에 ‘추천’을 붙여 드려요.</Hint>
          {PLACE_KINDS.map(k => (
            <StationPicker key={k} label={PLACE_LABELS[k]} value={places[k]} onChange={v => setPlace(k, v)} />
          ))}
        </Field>

        <div className="sticky-cta">
          <button type="submit" className="btn btn-primary btn-block" disabled={Object.keys(p).length === 0 && Object.keys(places).length === 0}>
            지원 가능한 공고 보기
          </button>
        </div>
      </form>
    </main>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="card field">
      <legend>{label}</legend>
      {children}
    </fieldset>
  );
}

type AmountKey = 'incomeAmount' | 'assetAmount' | 'carAmount';
type BandKey = 'incomeBand' | 'assetBand' | 'carBand';

/**
 * 금액 직접 입력(만 원 단위) + 잘 모를 때 고르는 구간.
 * 공고 기준이 구간 한가운데(예: 1인 소득 4,576만 원, 자산 2억 5,100만 원)에 걸리는 일이 많아서,
 * 금액을 넣으면 '확인 필요' 없이 바로 판정한다. 둘 중 하나만 남긴다.
 */
function MoneyInput({ label, p, set, amountKey, bandKey, bands, zeroLabel }: {
  label: string; p: Profile; amountKey: AmountKey; bandKey: BandKey; bands: Band[]; zeroLabel?: string;
  set: <K extends keyof Profile>(k: K, v: Profile[K] | undefined) => void;
}) {
  const amount = p[amountKey];
  const [text, setText] = useState(() => (amount !== undefined && amount > 0 ? (amount / 10_000).toLocaleString('ko-KR') : ''));
  const zero = amount === 0;
  const onText = (raw: string) => {
    const digits = raw.replace(/[^0-9]/g, '').slice(0, 8);
    const man = digits ? Number(digits) : undefined;
    setText(man === undefined ? '' : man.toLocaleString('ko-KR'));
    set(amountKey, man === undefined ? undefined : Math.min(man * 10_000, MAX_AMOUNT));
    if (man !== undefined) set(bandKey, undefined);
  };
  // 구간 칩: 0원 구간(차량 없음)은 zeroLabel 칩으로 따로 둔다
  const chipBands = zeroLabel ? bands.filter(b => b.min > 0) : bands;
  return (
    <div className="money">
      <div className="money-row">
        <label className="money-input">
          <input type="text" inputMode="numeric" aria-label={`${label}(만 원)`} placeholder="0"
            value={zero ? '' : text} onChange={e => onText(e.target.value)} />
          <span className="unit">만 원</span>
        </label>
        {zeroLabel && (
          <button type="button" className="chip" aria-pressed={zero || p[bandKey] === bands[0]!.code}
            onClick={() => {
              const on = zero || p[bandKey] === bands[0]!.code;
              setText('');
              set(bandKey, undefined);
              set(amountKey, on ? undefined : 0);
            }}>
            {zeroLabel}
          </button>
        )}
      </div>
      <p className="money-or muted small">정확히 모르면 구간으로 골라도 돼요</p>
      <Chips label={`${label} 구간`} options={chipBands.map(b => ({ v: b.code, label: b.label }))}
        value={p[bandKey]} onChange={v => { set(bandKey, v); if (v !== undefined) { set(amountKey, undefined); setText(''); } }} />
    </div>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="muted small hint">{children}</p>;
}

/** 하나만 고르는 칩. 고른 칩을 다시 누르면 비운다 */
function Chips<T extends string | boolean>({ label, options, value, onChange }: {
  label: string; options: { v: T; label: string }[]; value: T | undefined; onChange: (v: T | undefined) => void;
}) {
  return (
    <div className="chips wrap" role="group" aria-label={label}>
      {options.map(o => (
        <button key={String(o.v)} type="button" className="chip" aria-pressed={value === o.v}
          onClick={() => onChange(value === o.v ? undefined : o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** 지하철역 고르기: 이름을 치면 아래에 역이 뜨고, 누르면 고른다 */
function StationPicker({ label, value, onChange }: { label: string; value: string | undefined; onChange: (key: string | undefined) => void }) {
  const [q, setQ] = useState('');
  const net = subway();
  const picked = value ? net.station(value) : undefined;
  const id = `station-${label}`;
  if (picked) {
    return (
      <div className="station-picker">
        <label htmlFor={id}>{label}</label>
        <div className="station-picked">
          <span>{picked.name}역 <span className="lines">{picked.lines.join('·')}</span></span>
          <button id={id} type="button" className="text-btn" onClick={() => { onChange(undefined); setQ(''); }}>바꾸기</button>
        </div>
      </div>
    );
  }
  const hits = net.search(q, 6);
  return (
    <div className="station-picker">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="search" placeholder="역 이름 (예: 강남)" value={q} autoComplete="off"
        onChange={e => setQ(e.target.value)} />
      {q.trim() && (hits.length ? (
        <ul className="station-suggest">
          {hits.map(s => (
            <li key={s.key}>
              <button type="button" onClick={() => { onChange(s.key); setQ(''); }}>
                <span>{s.name}역</span><span className="lines">{s.lines.join('·')}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="muted small">찾는 역이 없어요. 수도권 전철역만 고를 수 있어요.</p>)}
    </div>
  );
}

function SigunguSelect({ sido, value, onChange }: { sido: string; value: string | undefined; onChange: (v: string) => void }) {
  const res = useAsync(s => api.regions(s), []);
  const items: RegionView[] = (res.data?.items ?? []).filter(r => r.sigungu && r.code.slice(0, 2) === sido.slice(0, 2));
  return (
    <select
      aria-label="시군구(선택)"
      value={value && value !== sido ? value : ''}
      onChange={e => onChange(e.target.value || sido)}
      disabled={res.status !== 'ok'}
    >
      <option value="">{res.status === 'loading' ? '불러오는 중…' : '구·시까지 고르기(선택)'}</option>
      {items.map(r => <option key={r.code} value={r.code}>{r.sigungu}</option>)}
    </select>
  );
}
