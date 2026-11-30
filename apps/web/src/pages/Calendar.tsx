import type { NoticeVerdict } from '@yh/eligibility';
import type { CalendarItem, NoticeSummary } from '@yh/schema/constants';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { DiagnoseButton, Empty, ErrorState, FilterBar, KindLabel, Loading, SettingsLink, StatusBadge, VerdictBadge, WatchBadge } from '../components/ui';
import { addMonths, eachDate, fmtDate, fmtMonth, isMonth, monthGrid, todayKst } from '../lib/dates';
import { useFilter } from '../lib/filter';
import { fmtSchedule } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { hiddenByMine, useEligibility, type Judged } from '../profile/useEligibility';
import { hasWatchedHousing, useWatch, watchMarkOf, type WatchState } from '../watch/store';
import { NoticeCard } from './NoticeList';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
/** 달력 칸에는 접수 시작·마감만 건수로 적는다. 나머지 일정(공고·서류·발표 등)은 날짜를 누르면 나온다 */
const CELL_KINDS = [
  { kind: 'apply_start', label: '시작' },
  { kind: 'apply_end', label: '마감' },
] as const;

export function Calendar() {
  const today = todayKst();
  const [params, setParams] = useSearchParams();
  const month = isMonth(params.get('month')) ? params.get('month')! : today.slice(0, 7);
  const f = useFilter();
  const res = useAsync(s => api.calendar(month, f.filter, s), [month, f.key]);
  const el = useEligibility();
  const verdicts = el.status === 'ok' ? el.map : null;
  const mineOn = f.mine && el.status !== 'no-profile';
  const watch = useWatch();
  const watchOn = f.watchOnly;
  const hidden = (n: { id: string; complexIds?: string[] }) =>
    (mineOn && hiddenByMine(verdicts, n.id)) || (watchOn && !watchMarkOf(watch, n));

  // 날짜별 일정. 여러 날 일정(서류 제출 기간 등)은 걸친 날마다 넣는다
  const byDate = useMemo(() => {
    const m = new Map<string, CalendarItem[]>();
    for (const it of res.data?.items ?? []) {
      if (hidden({ id: it.noticeId, complexIds: it.complexIds })) continue;
      for (const d of eachDate(it.startDate, it.endDate)) {
        if (!d.startsWith(month)) continue;
        m.set(d, [...(m.get(d) ?? []), it]);
      }
    }
    return m;
  }, [res.data, month, mineOn, verdicts, watchOn, watch]);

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
          <button
            type="button"
            className="watch-toggle"
            aria-pressed={watchOn}
            title="관심 공고·관심 단지 공고만 보기"
            onClick={() => f.setWatchOnly(!watchOn)}
          >
            {watchOn ? '★' : '☆'} 관심만
          </button>
        </div>
        <div className="cal-grid" role="grid">
          {WEEK.map((w, i) => <div key={w} className={`cal-wd wd-${i}`} role="columnheader">{w}</div>)}
          {monthGrid(month).flat().map(({ date, inMonth }, i) => {
            const items = byDate.get(date) ?? [];
            const counts = CELL_KINDS.map(c => ({
              ...c, n: new Set(items.filter(it => it.kind === c.kind).map(it => it.noticeId)).size,
            }));
            const watched = !watchOn && items.some(it => watchMarkOf(watch, { id: it.noticeId, complexIds: it.complexIds }));
            return (
              <button
                key={date}
                type="button"
                role="gridcell"
                className={`cal-cell wd-${i % 7}${inMonth ? '' : ' out'}${date === today ? ' today' : ''}${watched ? ' has-watch' : ''}`}
                aria-selected={date === selected}
                aria-label={`${fmtDate(date)}${counts.map(c => (c.n ? ` 접수 ${c.label} ${c.n}건` : '')).join(',')} 일정 ${items.length}개${watched ? ', 관심 주택 일정 있음' : ''}`}
                disabled={!inMonth}
                onClick={() => go({ date: date === selected ? null : date })}
              >
                <span className="cal-day">{Number(date.slice(8))}</span>
                <span className="cal-tags" aria-hidden>
                  {counts.map(c => c.n > 0 && <span key={c.kind} className={`cal-tag kind-${c.kind}`}>{c.label} {c.n}</span>)}
                </span>
              </button>
            );
          })}
        </div>
        <Legend watchOn={watchOn} />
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
            <DayItems items={sortDay(byDate.get(selected) ?? [])} monthEmpty={byDate.size === 0} mine={mineOn} watchOn={watchOn} watch={watch} verdicts={verdicts} />
          )}
        </section>
      ) : (
        <Overview f={f} hidden={hidden} watchOn={watchOn} watch={watch} verdicts={verdicts} />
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
function Overview({ f, hidden, watchOn, watch, verdicts }: {
  f: ReturnType<typeof useFilter>; hidden: (n: NoticeSummary) => boolean; watchOn: boolean; watch: WatchState;
  verdicts: Map<string, Judged> | null;
}) {
  const res = useAsync(s => api.notices({ ...f.filter, status: [], limit: 50 }, s), [f.key]);
  const verdictOf = (n: NoticeSummary) => verdicts?.get(n.id)?.judgement.result;
  const byVerdict = (xs: NoticeSummary[]) => verdicts
    ? [...xs].sort((a, b) => VERDICT_ORDER[verdictOf(a) ?? 'none'] - VERDICT_ORDER[verdictOf(b) ?? 'none'])
    : xs;

  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <ErrorState error={res.error} onRetry={res.reload} />;
  if (watchOn && !hasWatchedHousing(watch)) return <NoWatch />;
  const items = res.data.items.filter(n => !hidden(n));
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
        {open.length ? list(open) : <Empty>지금 접수 중인 {watchOn ? '관심 ' : ''}공고가 없어요.</Empty>}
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

function DayItems({ items, monthEmpty, mine, watchOn, watch, verdicts }: {
  items: CalendarItem[]; monthEmpty: boolean; mine: boolean; watchOn: boolean; watch: WatchState;
  verdicts: Map<string, Judged> | null;
}) {
  if (watchOn && !hasWatchedHousing(watch)) return <NoWatch />;
  if (monthEmpty) return <Empty>이 달에는 {watchOn ? '관심 주택' : mine ? '내 조건으로 지원할 수 있는' : '조건에 맞는'} 일정이 없어요.</Empty>;
  if (items.length === 0) return <Empty>이 날은 일정이 없어요. 점이 있는 날을 눌러 보세요.</Empty>;
  return (
    <ul className="list">
      {items.map(it => {
        const mark = watchMarkOf(watch, { id: it.noticeId, complexIds: it.complexIds });
        return (
        <li key={it.scheduleId}>
          <Link to={`/notices/${it.noticeId}`} className={`list-item${mark ? ' watched' : ''}`}>
            <div className="row">
              {mark && <WatchBadge mark={mark} />}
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
        );
      })}
    </ul>
  );
}

function NoWatch() {
  return (
    <Empty>
      아직 담은 관심 주택이 없어요.<br />
      공고 화면의 ☆ 관심 공고, 단지 화면의 ☆ 관심 단지로 담으면 여기에 모여요.
    </Empty>
  );
}

function Legend({ watchOn }: { watchOn: boolean }) {
  return (
    <ul className="cal-legend" aria-label="달력 설명">
      <li><span className="cal-tag kind-apply_start">시작 3</span> 그날 접수를 시작하는 공고 3건</li>
      <li><span className="cal-tag kind-apply_end">마감 2</span> 그날 접수를 마감하는 공고 2건</li>
      {!watchOn && <li><span className="legend-star" aria-hidden>★</span> 관심 공고·관심 단지 일정이 있는 날</li>}
      <li className="muted">날짜를 누르면 공고일·서류 제출·당첨 발표 등 그날 일정을 모두 볼 수 있어요.</li>
    </ul>
  );
}
