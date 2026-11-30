import {
  TARGET_GROUP_LABELS, type ComplexRef, type EligibilityRule, type NoticeDetail as Detail, type NoticeUnitView,
} from '@yh/schema/constants';
import { isAutoRule, judgeNotice, type JudgeResult, type Profile } from '@yh/eligibility';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { BackButton, Empty, ErrorState, ExternalButton, KindLabel, Loading, StatusBadge, TypeBadge, VerdictBadge } from '../components/ui';
import { daysUntil, ddayLabel, fmtDate, todayKst } from '../lib/dates';
import { fmtSchedule, fmtWon } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { commutes, stationsIn } from '../profile/near';
import { PLACE_LABELS, usePlaces, useProfile } from '../profile/store';
import { NEAR_MINUTES } from '@yh/subway';
import { subway } from '@yh/subway/data';
import { isWatched, toggleNotice, useWatch } from '../watch/store';

export function NoticeDetail() {
  const { id = '' } = useParams();
  const res = useAsync(s => api.notice(id, s), [id]);

  return (
    <main className="page detail">
      <header className="page-head with-back">
        <BackButton />
        <h1 className="sr-only">공고 상세</h1>
        {res.status === 'ok' && <WatchButton id={res.data.id} title={res.data.title} />}
      </header>
      {res.status === 'loading' && <Loading />}
      {res.status === 'error' && (
        res.error instanceof ApiError && res.error.status === 404
          ? <Empty>공고를 찾을 수 없어요. 삭제됐거나 아직 확인 중인 공고일 수 있어요.</Empty>
          : <ErrorState error={res.error} onRetry={res.reload} />
      )}
      {res.status === 'ok' && <Body d={res.data} />}
    </main>
  );
}

function WatchButton({ id, title }: { id: string; title: string }) {
  const on = isWatched(useWatch(), id);
  return (
    <button type="button" className={`watch-btn${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggleNotice({ id, title })}>
      <span aria-hidden>{on ? '★' : '☆'}</span> 관심
    </button>
  );
}

/** 주택 가까운 역과, 자주 가는 곳에서 지하철로 걸리는 시간(어림) */
function Commutes({ d }: { d: Detail }) {
  const places = usePlaces();
  const stations = stationsIn([...d.complexes.flatMap(c => [c.nearestStation && `${c.nearestStation.replace(/역$/, '')}역`, c.name]), d.title]);
  if (!stations.length) return null;
  const rows = commutes(places, stations);
  const names = stations.map(k => `${subway().station(k)!.name}역`).join(', ');
  return (
    <section className="card">
      <h3>지하철</h3>
      <p className="small">가까운 역: {names}</p>
      {rows.length > 0 ? (
        <>
          <ul className="commute">
            {rows.map(r => (
              <li key={r.place}>
                <span>{PLACE_LABELS[r.place]}({r.from}역) → {r.to}역</span>
                <span className={r.minutes !== null && r.minutes <= NEAR_MINUTES ? 'near' : 'muted'}>
                  {r.minutes === null ? '지하철로 못 가요' : r.minutes === 0 ? '같은 역' : `약 ${r.minutes}분`}
                </span>
              </li>
            ))}
          </ul>
          <p className="muted small">타는 시간과 갈아타기만 어림한 값이에요(기다리는 시간 제외). {NEAR_MINUTES}분 안이면 목록에 ‘추천’을 붙여요. 역 정보 © OpenStreetMap 기여자</p>
        </>
      ) : (
        <p className="muted small"><Link to="/diagnose" className="link">자격 진단에서 집·직장 역을 넣으면</Link> 걸리는 시간을 보여 드려요.</p>
      )}
    </section>
  );
}

/** 관심을 눌렀는데 아직 캘린더 구독을 안 했으면 한 줄 안내 */
function WatchHint({ id }: { id: string }) {
  const w = useWatch();
  if (!isWatched(w, id) || w.feed) return null;
  return (
    <p className="muted small">
      관심 공고에 담았어요. <Link to="/watch" className="link">관심 탭에서 일정을 내 캘린더로 받을 수 있어요</Link>
    </p>
  );
}

function Body({ d }: { d: Detail }) {
  const today = todayKst();
  const profile = useProfile();
  // 내 조건은 기기에만 있으므로 상세가 내려 준 규칙·기준표로 여기서 판정한다
  const mine = profile ? judgeNotice(d.rules, profile, { incomeStandards: d.incomeStandards, today }) : null;
  const target = d.status === 'open' ? d.applyEnd : d.status === 'upcoming' ? d.applyStart : null;
  const dday = target ? daysUntil(target.startDate, today) : null;

  return (
    <>
      <section className="detail-head">
        <div className="row">
          <StatusBadge status={d.status}>{dday !== null && dday >= 0 ? ` ${ddayLabel(dday)}` : ''}</StatusBadge>
          <TypeBadge type={d.housingType} />
        </div>
        <h2 className="detail-title">{d.title}</h2>
        <p className="muted small">
          {[d.regionNames.join(', '), d.sourceName, d.publishedAt && `${fmtDate(d.publishedAt, true)} 공고`].filter(Boolean).join(' · ')}
        </p>
        {!d.verified && (
          <p className="muted small">자동 수집된 공고예요. 일정이 원문과 다를 수 있으니 신청 전에 원문을 확인해 주세요.</p>
        )}
      </section>

      <div className="cta">
        {d.urlApply && d.status !== 'closed' && d.status !== 'cancelled' && (
          <ExternalButton href={d.urlApply} primary>신청하러 가기</ExternalButton>
        )}
        <ExternalButton href={d.urlOriginal} primary={!d.urlApply || d.status === 'closed'}>공고 원문 보기</ExternalButton>
      </div>
      <WatchHint id={d.id} />

      <section className="card">
        <h3>일정</h3>
        {d.schedules.length === 0 ? <Empty>아직 정리된 일정이 없어요. 공고 원문을 확인해 주세요.</Empty> : (
          <ol className="timeline">
            {d.schedules.map(s => {
              const past = s.endDate < today;
              return (
                <li key={s.id} className={`kind-${s.kind} ${past ? 'past' : s.startDate <= today ? 'now' : ''}`}>
                  <KindLabel kind={s.kind} seq={s.seq} />
                  <span className="when">{fmtSchedule(s)}</span>
                  {s.note && <span className="muted small note">{s.note}</span>}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {d.complexes.length > 0 && (
        <section className="card">
          <h3>단지</h3>
          <ul className="complex-links">
            {d.complexes.map(c => <li key={c.id}><ComplexLink c={c} /></li>)}
          </ul>
        </section>
      )}

      <Commutes d={d} />

      {d.units.length > 0 && (
        <section className="card">
          <h3>공급 세대</h3>
          <Units units={d.units} />
        </section>
      )}

      {d.rules.length > 0 && (
        <section className="card">
          <div className="card-head">
            <h3>신청 자격(요약)</h3>
            {mine && <VerdictBadge result={mine.result} />}
          </div>
          {d.rules.some(isAutoRule) && (
            <p className="muted small">공고 본문에서 자동으로 정리한 조건이에요. 틀릴 수 있으니 신청 전에 원문으로 확인해 주세요.</p>
          )}
          {mine
            ? mine.rules.map(j => <Rule key={`${j.rule.targetGroup}-${j.rule.variant}`} r={j.rule} mine={j} />)
            : d.rules.map(r => <Rule key={`${r.targetGroup}-${r.variant}`} r={r} />)}
          <MineFooter profile={profile} />
        </section>
      )}

      <p className="muted small disclaimer">
        일정과 자격은 공고문에서 옮긴 내용이에요. 신청 전에 꼭 공고 원문을 확인해 주세요.
      </p>
    </>
  );
}

function ComplexLink({ c }: { c: ComplexRef }) {
  const facts = [
    c.households && `${c.households.toLocaleString()}세대`,
    c.areaRange && `전용 ${c.areaRange}㎡`,
    c.moveIn && `입주 ${c.moveIn}`,
  ].filter(Boolean);
  return (
    <Link to={`/complexes/${c.id}`} className="list-item">
      <p className="title">{c.name}</p>
      {c.address && <p className="muted small">{c.address}</p>}
      {facts.length > 0 && <p className="small">{facts.join(' · ')}</p>}
      <p className="small link">이 단지 공고 모아 보기</p>
    </Link>
  );
}

function Units({ units }: { units: NoticeUnitView[] }) {
  const groups = new Map<string, NoticeUnitView[]>();
  for (const u of units) {
    const k = u.complex?.name ?? '단지 미정';
    groups.set(k, [...(groups.get(k) ?? []), u]);
  }
  return (
    <>
      {[...groups].map(([name, us]) => (
        <div key={name} className="units">
          <p className="unit-complex">
            {us[0]?.complex ? <Link to={`/complexes/${us[0].complex.id}`} className="link">{name}</Link> : name}
            {us[0]?.complex?.nearestStation && <span className="muted small"> · {us[0].complex.nearestStation}</span>}
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>대상</th><th>주택형</th><th>보증금</th><th>월 임대료</th><th>세대</th></tr>
              </thead>
              <tbody>
                {us.map(u => (
                  <tr key={u.id}>
                    <td>{TARGET_GROUP_LABELS[u.targetGroup]}</td>
                    <td>{u.unitType ?? '-'}{u.areaM2 ? <span className="muted"> {u.areaM2}㎡</span> : null}</td>
                    <td>{fmtWon(u.deposit)}</td>
                    <td>{fmtWon(u.monthlyRent)}</td>
                    <td>{u.supplyCount ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </>
  );
}

function MineFooter({ profile }: { profile: Profile | null }) {
  if (!profile) {
    return (
      <Link to="/diagnose" className="btn btn-secondary btn-block">30초 진단하고 내 자격 확인하기</Link>
    );
  }
  return (
    <p className="muted small">
      이 기기에 저장된 내 조건으로 판단했어요. <Link to="/diagnose" className="link">조건 수정</Link>
    </p>
  );
}

function Rule({ r, mine }: { r: EligibilityRule; mine?: JudgeResult }) {
  const lines: [string, string][] = [];
  if (r.ageMin !== null || r.ageMax !== null) {
    lines.push(['나이', `만 ${r.ageMin ?? ''}~${r.ageMax ?? ''}세${r.ageRefDate ? ` (${fmtDate(r.ageRefDate, true)} 기준)` : ''}`]);
  }
  if (r.homelessScope && r.homelessScope !== 'none') {
    lines.push(['무주택', r.homelessScope === 'household' ? '세대 구성원 전원 무주택' : '본인 무주택']);
  }
  if (r.incomeBasis && r.incomePctByHousehold) {
    const pcts = [...new Set(Object.values(r.incomePctByHousehold))];
    const basis = r.incomeBasis === 'median' ? '기준 중위소득' : '도시근로자 월평균소득';
    lines.push(['소득', pcts.length === 1 ? `${basis} ${pcts[0]}% 이하` : `${basis} 가구원수별 ${Math.min(...pcts)}~${Math.max(...pcts)}% 이하`]);
  }
  if (r.assetMax !== null) lines.push(['총자산', `${fmtWon(r.assetMax)} 이하`]);
  if (r.carValueMax !== null) lines.push(['자동차', `${fmtWon(r.carValueMax)} 이하`]);
  const extra = [
    r.extra.unmarriedOnly && '미혼',
    r.extra.marriedOnly && `${r.extra.allowEngaged ? '기혼·예비신혼부부' : '기혼'}${r.extra.marriedWithinYears ? `(혼인 ${r.extra.marriedWithinYears}년 이내)` : ''}`, r.extra.studentOnly && '대학생·취업준비생',
    r.extra.householderOnly && '세대주',
  ].filter(Boolean);
  if (extra.length) lines.push(['기타', extra.join(', ')]);

  return (
    <div className="rule">
      <p className="rule-group">
        {TARGET_GROUP_LABELS[r.targetGroup]}{r.variant ? ` · ${r.variant}` : ''}
        {mine && <VerdictBadge result={mine.result} />}
      </p>
      <dl>
        {lines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      {mine && (
        <ul className="checks">
          {mine.reasons.filter(x => x.message).map(x => (
            <li key={x.check} className={`v-${x.v}`}>{x.message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
