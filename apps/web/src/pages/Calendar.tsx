import type { NoticeVerdict } from '@yh/eligibility';
import type { CalendarItem, NoticeSummary } from '@yh/schema/constants';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { DiagnoseButton, Empty, ErrorState, FilterBar, KindDot, KindLabel, Loading, SettingsLink, StatusBadge, VerdictBadge } from '../components/ui';
import { addMonths, eachDate, fmtDate, fmtMonth, isMonth, monthGrid, todayKst } from '../lib/dates';
import { useFilter } from '../lib/filter';
import { fmtSchedule } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { hiddenByMine, useEligibility, type Judged } from '../profile/useEligibility';
import { NoticeCard } from './NoticeList';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const MAX_DOTS = 3;

export function Calendar() {
  const today = todayKst();
  const [params, setParams] = useSearchParams();
  const month = isMonth(params.get('month')) ? params.get('month')! : today.slice(0, 7);
  const f = useFilter();
  const res = useAsync(s => api.calendar(month, f.filter, s), [month, f.key]);
  const el = useEligibility();
  const verdicts = el.status === 'ok' ? el.map : null;
  const mineOn = f.mine && el.status !== 'no-profile';

  // 날짜별 일정. 여러 날 일정(서류 제출 기간 등)은 걸친 날마다 넣는다
  const byDate = useMemo(() => {
    const m = new Map<string, CalendarItem[]>();
    for (const it of res.data?.items ?? []) {
      if (mineOn && hiddenByMine(verdicts, it.noticeId)) continue;
      for (const d of eachDate(it.startDate, it.endDate)) {
        if (!d.startsWith(month)) continue;
        m.set(d, [...(m.get(d) ?? []), it]);
      }
    }
    return m;
  }, [res.data, month, mineOn, verdicts]);

  // 날짜를 누르기 전에는 달력 아래에 '지금 기준' 공고 목록(접수 중 → 예정 → 지난 공고)을 보여 준다
  const selectedParam = params.get('date');
  const selected = selectedParam?.startsWith(month) ? selectedParam : null;

  const go = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) (v === null ? p.delete(k) : p.set(k, v));
    setParams(p, { replace: true });
  };
  const moveMonth = (n: number) => go({ month: addMonths(month, n), date: null });

  return (
    <main className="page">
      <header className="page-head">
        <h1>청년주택 일정</h1>
        <SettingsLink />
      </header>
      <DiagnoseButton />
      <FilterBar f={f} />

      <section className="card calendar" aria-label={`${fmtMonth(month)} 달력`}>
        <div className="cal-nav">
          <button type="button" className="icon-btn" aria-label="이전 달" onClick={() => moveMonth(-1)}>‹</button>
          <h2>{fmtMonth(month)}</h2>
          <button type="button" className="icon-btn" aria-label="다음 달" onClick={() => moveMonth(1)}>›</button>
          {!today.startsWith(month) && (
            <button type="button" className="today-btn" onClick={() => go({ month: today.slice(0, 7), date: null })}>오늘</button>
          )}
        </div>
        <div className="cal-grid" role="grid">
          {WEEK.map((w, i) => <div key={w} className={`cal-wd wd-${i}`} role="columnheader">{w}</div>)}
          {monthGrid(month).flat().map(({ date, inMonth }, i) => {
            const items = byDate.get(date) ?? [];
            const kinds = [...new Set(items.map(it => it.kind))];
            return (
              <button
                key={date}
                type="button"
                role="gridcell"
                className={`cal-cell wd-${i % 7}${inMonth ? '' : ' out'}${date === today ? ' today' : ''}`}
                aria-selected={date === selected}
                aria-label={`${fmtDate(date)} 일정 ${items.length}개`}
                disabled={!inMonth}
                onClick={() => go({ date: date === selected ? null : date })}
              >
                <span className="cal-day">{Number(date.slice(8))}</span>
                <span className="cal-dots">
                  {kinds.slice(0, MAX_DOTS).map(k => <KindDot key={k} kind={k} />)}
                  {kinds.length > MAX_DOTS && <span className="more">+</span>}
                </span>
              </button>
            );
          })}
        </div>
        <Legend />
      </section>

      {selected ? (
        <section className="day-list" aria-live="polite">
          <div className="day-head">
            <h2>{fmtDate(selected)}{selected === today ? ' · 오늘' : ''}</h2>
            <button type="button" className="head-link" onClick={() => go({ date: null })}>전체 공고 보기</button>
          </div>
          {res.status === 'loading' && <div className="state" aria-busy="true">불러오는 중…</div>}
          {res.status === 'error' && <ErrorState error={res.error} onRetry={res.reload} />}
          {res.status === 'ok' && (
            <DayItems items={sortDay(byDate.get(selected) ?? [])} monthEmpty={byDate.size === 0} mine={mineOn} verdicts={verdicts} />
          )}
        </section>
      ) : (
        <Overview f={f} mine={mineOn} verdicts={verdicts} />
      )}
    </main>
  );
}

const STATUS_ORDER: Record<string, number> = { open: 0, upcoming: 1, closed: 2, cancelled: 3 };
/** 같은 날 일정도 접수 중·예정 공고를 먼저, 마감된 공고는 아래로 */
const sortDay = (items: CalendarItem[]) =>
  [...items].sort((a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9));

const VERDICT_ORDER: Record<NoticeVerdict, number> = { pass: 0, unknown: 1, none: 2, fail: 3 };
const CLOSED_SHOWN = 10;

/**
 * 오늘 기준 공고 목록. 서버가 접수 중(마감 임박 순) → 예정(시작 빠른 순) → 마감(최근 순)으로 준다.
 * 진단했으면 같은 묶음 안에서 지원 가능한 공고를 먼저 둔다. 지난 공고는 접어서 맨 아래에.
 */
function Overview({ f, mine, verdicts }: {
  f: ReturnType<typeof useFilter>; mine: boolean; verdicts: Map<string, Judged> | null;
}) {
  const res = useAsync(s => api.notices({ ...f.filter, status: [], limit: 50 }, s), [f.key]);
  const verdictOf = (n: NoticeSummary) => verdicts?.get(n.id)?.judgement.result;
  const byVerdict = (xs: NoticeSummary[]) => verdicts
    ? [...xs].sort((a, b) => VERDICT_ORDER[verdictOf(a) ?? 'none'] - VERDICT_ORDER[verdictOf(b) ?? 'none'])
    : xs;

  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <ErrorState error={res.error} onRetry={res.reload} />;
  const items = mine ? res.data.items.filter(n => !hiddenByMine(verdicts, n.id)) : res.data.items;
  const open = byVerdict(items.filter(n => n.status === 'open'));
  const upcoming = byVerdict(items.filter(n => n.status === 'upcoming'));
  const past = items.filter(n => n.status === 'closed' || n.status === 'cancelled').slice(0, CLOSED_SHOWN);
  const list = (xs: NoticeSummary[]) => (
    <ul className="list">{xs.map(n => <li key={n.id}><NoticeCard n={n} verdict={verdictOf(n)} /></li>)}</ul>
  );

  return (
    <div className="cal-overview">
      <section className="result-section">
        <h2>지금 접수할 수 있어요 {open.length}</h2>
        {open.length ? list(open) : <Empty>지금 접수 중인 공고가 없어요.</Empty>}
      </section>
      {upcoming.length > 0 && (
        <section className="result-section">
          <h2>곧 접수 시작 {upcoming.length}</h2>
          {list(upcoming)}
        </section>
      )}
      {past.length > 0 && (
        <section className="result-section past">
          <details>
            <summary><h2>지난 공고 {past.length}</h2></summary>
            {list(past)}
          </details>
        </section>
      )}
      <p className="muted small center">달력에서 날짜를 누르면 그날 일정만 볼 수 있어요.</p>
    </div>
  );
}

function DayItems({ items, monthEmpty, mine, verdicts }: {
  items: CalendarItem[]; monthEmpty: boolean; mine: boolean; verdicts: Map<string, Judged> | null;
}) {
  if (monthEmpty) return <Empty>이 달에는 {mine ? '내 조건으로 지원할 수 있는' : '조건에 맞는'} 일정이 없어요.</Empty>;
  if (items.length === 0) return <Empty>이 날은 일정이 없어요. 점이 있는 날을 눌러 보세요.</Empty>;
  return (
    <ul className="list">
      {items.map(it => (
        <li key={it.scheduleId}>
          <Link to={`/notices/${it.noticeId}`} className="list-item">
            <div className="row">
              <KindLabel kind={it.kind} seq={it.seq} />
              <span className="when">{fmtSchedule(it)}</span>
            </div>
            <p className="title">{it.title}</p>
            <div className="row">
              {verdicts?.get(it.noticeId) && <VerdictBadge result={verdicts.get(it.noticeId)!.judgement.result} />}
              <StatusBadge status={it.status} />
              {it.note && <span className="muted small">{it.note}</span>}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Legend() {
  const kinds = ['apply_start', 'apply_end', 'doc_submit', 'winner', 'contract', 'announce'] as const;
  return (
    <ul className="legend" aria-label="범례">
      {kinds.map(k => <li key={k}><KindLabel kind={k} /></li>)}
    </ul>
  );
}
