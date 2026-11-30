// 단지 상세: 단지 정보 + 이 단지 공고 모아 보기(서울 청년안심주택은 같은 단지에서 추가모집이 자주 난다)
import { HOUSING_TYPE_LABELS, type ComplexDetail as Detail } from '@yh/schema/constants';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { BackButton, Empty, ErrorState, Loading } from '../components/ui';
import { useAsync } from '../lib/useAsync';
import { isComplexWatched, toggleComplex, useWatch } from '../watch/store';
import { NoticeCard } from './NoticeList';

export function ComplexDetail() {
  const { id = '' } = useParams();
  const res = useAsync(s => api.complex(id, s), [id]);

  return (
    <main className="page detail">
      <header className="page-head with-back">
        <BackButton />
        <h1 className="sr-only">단지 상세</h1>
        {res.status === 'ok' && <WatchButton id={res.data.id} name={res.data.name} />}
      </header>
      {res.status === 'loading' && <Loading />}
      {res.status === 'error' && (
        res.error instanceof ApiError && res.error.status === 404
          ? <Empty>단지를 찾을 수 없어요.</Empty>
          : <ErrorState error={res.error} onRetry={res.reload} />
      )}
      {res.status === 'ok' && <Body c={res.data} />}
    </main>
  );
}

function WatchButton({ id, name }: { id: string; name: string }) {
  const on = isComplexWatched(useWatch(), id);
  return (
    <button type="button" className={`watch-btn${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggleComplex({ id, name })}>
      <span aria-hidden>{on ? '★' : '☆'}</span> 관심 단지
    </button>
  );
}

/** 관심 단지에 담았는데 아직 캘린더 구독을 안 했으면 한 줄 안내 */
function WatchHint({ id }: { id: string }) {
  const w = useWatch();
  if (!isComplexWatched(w, id)) return null;
  return (
    <p className="muted small">
      관심 단지에 담았어요. 이 단지에 새 공고가 나면 {w.feed ? '캘린더 구독에 공고일과 접수 일정이 들어가요.' : (
        <Link to="/watch" className="link">관심 탭에서 캘린더로 받을 수 있어요.</Link>
      )}
    </p>
  );
}

function Body({ c }: { c: Detail }) {
  const facts: [string, string][] = [];
  if (c.address) facts.push(['주소', c.address]);
  if (c.nearestStation) facts.push(['가까운 역', c.nearestStation]);
  if (c.households) facts.push(['총세대', `${c.households.toLocaleString()}세대`]);
  if (c.areaRange) facts.push(['전용면적', `${c.areaRange}㎡`]);
  if (c.moveIn) facts.push(['입주 예정', c.moveIn]);
  if (c.operator) facts.push(['운영', c.operator]);
  const active = c.notices.filter(n => n.status === 'open' || n.status === 'upcoming');
  const past = c.notices.filter(n => !active.includes(n));

  return (
    <>
      <section className="detail-head">
        <p className="muted small">{[c.regionName, HOUSING_TYPE_LABELS[c.housingType]].join(' · ')}</p>
        <h2 className="detail-title">{c.name}</h2>
        <WatchHint id={c.id} />
      </section>

      {facts.length > 0 && (
        <section className="card">
          <h3>단지 정보</h3>
          <div className="rule">
            <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </div>
        </section>
      )}

      <section className="card">
        <h3>접수 중·예정 공고</h3>
        {active.length === 0
          ? <Empty>지금은 모집 중인 공고가 없어요.</Empty>
          : <ul className="list">{active.map(n => <li key={n.id}><NoticeCard n={n} /></li>)}</ul>}
      </section>

      {past.length > 0 && (
        <section className="card">
          <h3>지난 공고 {past.length}건</h3>
          <p className="muted small">추가모집이 얼마나 자주 나는지 볼 수 있어요.</p>
          <ul className="list">{past.map(n => <li key={n.id}><NoticeCard n={n} /></li>)}</ul>
        </section>
      )}
    </>
  );
}
