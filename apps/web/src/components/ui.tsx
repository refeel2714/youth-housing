import { platform } from '@platform';
import {
  HOUSING_TYPE_LABELS, NOTICE_STATUS_LABELS, SCHEDULE_KIND_LABELS,
  type HousingType, type NoticeStatus, type ScheduleKind,
} from '@yh/schema/constants';
import type { NoticeVerdict } from '@yh/eligibility';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { SIDO_OPTIONS, TYPE_CHIPS, type useFilter } from '../lib/filter';
import type { Near } from '../profile/near';
import { PLACE_LABELS, useProfile } from '../profile/store';

export function KindLabel({ kind, seq = 1 }: { kind: ScheduleKind; seq?: number }) {
  return (
    <span className={`kind-label kind-${kind}`}>
      {SCHEDULE_KIND_LABELS[kind]}{seq > 1 ? ` ${seq}차` : ''}
    </span>
  );
}

export function StatusBadge({ status, children }: { status: NoticeStatus; children?: ReactNode }) {
  return <span className={`badge status-${status}`}>{NOTICE_STATUS_LABELS[status]}{children}</span>;
}

export function TypeBadge({ type }: { type: HousingType }) {
  return <span className="badge type">{HOUSING_TYPE_LABELS[type]}</span>;
}

export function FilterBar({ f }: { f: ReturnType<typeof useFilter> }) {
  return (
    <div className="filters">
      <div className="segmented" role="group" aria-label="지역">
        {SIDO_OPTIONS.map(o => (
          <button key={o.code} type="button" aria-pressed={f.sido === o.code} onClick={() => f.setSido(o.code)}>
            {o.label}
          </button>
        ))}
      </div>
      <div className="chips" role="group" aria-label="주택 유형">
        <MineChip f={f} />
        {TYPE_CHIPS.map(c => (
          <button key={c.label} type="button" className="chip" aria-pressed={f.hasTypes(c.types)} onClick={() => f.toggleTypes(c.types)}>
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** 30초 진단을 했으면 '내 조건 맞춤' 켜고 끄기. 진단 전이면 칩을 두지 않는다(진단은 DiagnoseButton) */
function MineChip({ f }: { f: ReturnType<typeof useFilter> }) {
  const profile = useProfile();
  if (!profile) return null;
  return (
    <button type="button" className="chip chip-mine" aria-pressed={f.mine} onClick={() => f.setMine(!f.mine)}>
      {f.mine ? '✓ ' : ''}내 조건 맞춤
    </button>
  );
}

/** 조회 조건(필터)과 따로 두는 30초 자격 진단 버튼. 진단했으면 결과로 간다 */
export function DiagnoseButton() {
  const profile = useProfile();
  return (
    <Link to={profile ? '/diagnose/result' : '/diagnose'} className="diagnose-btn">
      <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" /><path d="m15.5 11.5 1.5 1.5 3-3" /></svg>
      <span className="diagnose-btn-text">
        <strong>{profile ? '내 자격 진단 결과' : '30초 자격 진단'}</strong>
        <span>{profile ? '내 조건으로 지원할 수 있는 공고 보기' : '나이·소득·자산으로 지원할 수 있는 공고 찾기'}</span>
      </span>
      <span aria-hidden className="chev">›</span>
    </Link>
  );
}

export const VERDICT_LABELS: Record<NoticeVerdict, string> = {
  pass: '지원 가능',
  unknown: '확인 필요',
  fail: '지원 어려움',
  none: '자격 정리 중',
};

export function VerdictBadge({ result }: { result: NoticeVerdict }) {
  return <span className={`badge verdict-${result}`}>{VERDICT_LABELS[result]}</span>;
}

/** 자주 가는 곳에서 지하철 20분 안인 주택 */
export function NearBadge({ near }: { near: Near }) {
  return (
    <span className="badge near" title={`${PLACE_LABELS[near.place]}에서 ${near.station}역까지 지하철 약 ${near.minutes}분`}>
      추천 · {PLACE_LABELS[near.place]} {near.minutes === 0 ? '같은 역' : `${near.minutes}분`}
    </span>
  );
}

/** 관심 공고·관심 단지 공고 표시(목록 줄 맨 앞) */
export function WatchBadge({ mark }: { mark: 'notice' | 'complex' }) {
  return <span className="badge watch">★ {mark === 'notice' ? '관심 공고' : '관심 단지'}</span>;
}

export function ExternalButton({ href, primary, children }: { href: string; primary?: boolean; children: ReactNode }) {
  return (
    <a
      className={`btn ${primary ? 'btn-primary' : 'btn-secondary'}`}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={e => { e.preventDefault(); platform.openExternal(href); }}
    >
      {children}
    </a>
  );
}

export function BackButton({ fallback = '/notices' }: { fallback?: string }) {
  const nav = useNavigate();
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label="뒤로"
      onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav(fallback))}
    >
      ‹
    </button>
  );
}

/** 화면 머리 오른쪽 설정(톱니) 버튼 */
export function SettingsLink() {
  return (
    <Link to="/settings" className="icon-btn settings-link" aria-label="설정">
      <svg viewBox="0 0 24 24" aria-hidden>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
      </svg>
    </Link>
  );
}

export function Loading() {
  return <div className="state" aria-busy="true">불러오는 중…</div>;
}

export function ErrorState({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div className="state">
      <p>{error.message}</p>
      {onRetry && <button type="button" className="btn btn-secondary" onClick={onRetry}>다시 시도</button>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="state muted">{children}</div>;
}
