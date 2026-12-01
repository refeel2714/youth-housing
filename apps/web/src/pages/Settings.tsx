// 설정: 이 기기에 저장된 내 조건·관심·캘린더 구독을 확인하고 지우기, 약관·방침 보기.
// 웹은 카카오 로그인으로 관심 목록을 계정에 저장할 수 있다(진단 조건은 계속 기기에만).
import { platform } from '@platform';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { login, logout, refreshAccount, useAccount, withdraw } from '../account/store';
import { BackButton } from '../components/ui';
import { resetFilter } from '../lib/filter';
import { LEGAL } from '../legal/info';
import { clearProfile, useProfile } from '../profile/store';
import { clearWatch, unsubscribe, useWatch } from '../watch/store';

type Busy = null | 'profile' | 'feed' | 'watch' | 'all' | 'logout' | 'withdraw';

const LOGIN_RESULT: Record<string, { ok: boolean; text: string }> = {
  ok: { ok: true, text: '로그인했어요. 이 기기의 관심 목록을 계정에 저장했어요.' },
  cancel: { ok: false, text: '로그인을 취소했어요.' },
  fail: { ok: false, text: '로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요.' },
  off: { ok: false, text: '지금은 로그인을 쓸 수 없어요.' },
};

export function Settings() {
  const profile = useProfile();
  const w = useWatch();
  const [busy, setBusy] = useState<Busy>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const account = useAccount();
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    void refreshAccount();
    const result = params.get('login');
    if (result && LOGIN_RESULT[result]) {
      setMsg(LOGIN_RESULT[result]);
      setParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (kind: Exclude<Busy, null>, confirmText: string, fn: () => Promise<void> | void, done: string) => {
    if (!window.confirm(confirmText)) return;
    setBusy(kind);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: done });
    } catch {
      setMsg({ ok: false, text: kind === 'logout' || kind === 'withdraw'
        ? '서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
        : '서버에 연결하지 못했어요. 캘린더 구독은 그대로 있어요. 잠시 뒤 다시 시도해 주세요.' });
    } finally {
      setBusy(null);
    }
  };

  const hasWatch = w.notices.length > 0 || w.regions.length > 0 || w.complexes.length > 0 || !!w.feed;

  return (
    <main className="page settings">
      <header className="page-head with-back">
        <BackButton fallback="/" />
        <h1>설정</h1>
      </header>
      <p className="muted small lead">
        {account.status === 'user'
          ? '관심 목록은 계정에도 저장돼요. 진단 조건은 계속 이 기기에만 저장돼요.'
          : '로그인 없이 쓰는 동안 내 조건과 관심 목록은 이 기기에만 저장돼요.'}
      </p>

      {msg && <p className={`notice-box small${msg.ok ? '' : ' warn'}`} role="status">{msg.text}</p>}

      {platform.name === 'web' && (account.status === 'user' || account.loginAvailable) && (
        <section className="result-section" aria-labelledby="s-account">
          <h2 id="s-account">계정</h2>
          {account.status === 'user' && account.user ? (
            <ul className="settings-list">
              <li>
                <span>카카오 계정</span>
                <span className="muted">{account.user.displayName ?? '이름 없음'}</span>
              </li>
              <li>
                <span>이메일</span>
                <span className="muted small">{account.user.email ?? '받지 않음'}</span>
              </li>
              <li>
                <span>관심 목록 저장</span>
                <span className="muted">{account.pending ? '저장 중…' : '저장됨'}</span>
              </li>
              <li>
                <button
                  type="button" className="row-btn" disabled={busy !== null}
                  onClick={() => void run('logout', '로그아웃할까요? 이 기기의 관심 목록은 그대로 남아요.', logout, '로그아웃했어요.')}
                >
                  {busy === 'logout' ? '로그아웃 중…' : '로그아웃'}
                </button>
              </li>
              <li>
                <button
                  type="button" className="row-btn danger" disabled={busy !== null}
                  onClick={() => void run('withdraw', '탈퇴할까요? 계정과 계정에 저장된 관심 목록이 바로 지워지고 되돌릴 수 없어요. 이 기기의 목록은 남아요.', withdraw, '탈퇴했어요. 계정 정보를 모두 지웠어요.')}
                >
                  {busy === 'withdraw' ? '탈퇴하는 중…' : '탈퇴하기'}
                </button>
              </li>
            </ul>
          ) : (
            <>
              <p className="muted small">
                카카오로 로그인하면 관심 공고·지역·단지를 계정에 저장해 다른 기기에서도 이어서 볼 수 있어요.
                나이·소득·자산 같은 진단 조건은 로그인해도 서버에 보내지 않아요.
              </p>
              <button type="button" className="btn btn-kakao btn-block" onClick={login}>카카오로 로그인</button>
            </>
          )}
        </section>
      )}

      <section className="result-section" aria-labelledby="s-profile">
        <h2 id="s-profile">내 조건</h2>
        <ul className="settings-list">
          <li>
            <span>30초 진단 조건</span>
            <span className="muted">{profile ? '저장됨' : '없음'}</span>
          </li>
          <li><Link to="/diagnose" className="row-link">{profile ? '조건 수정하기' : '진단하러 가기'}<span aria-hidden>›</span></Link></li>
          {profile && (
            <li>
              <button
                type="button" className="row-btn danger" disabled={busy !== null}
                onClick={() => void run('profile', '이 기기에 저장된 진단 조건을 지울까요?', clearProfile, '진단 조건을 지웠어요.')}
              >
                진단 조건 지우기
              </button>
            </li>
          )}
        </ul>
      </section>

      <section className="result-section" aria-labelledby="s-watch">
        <h2 id="s-watch">관심·캘린더 구독</h2>
        <ul className="settings-list">
          <li><span>관심 공고</span><span className="muted">{w.notices.length}개</span></li>
          <li><span>관심 지역</span><span className="muted">{w.regions.length}곳</span></li>
          <li><span>관심 단지</span><span className="muted">{w.complexes.length}곳</span></li>
          <li><span>캘린더 구독</span><span className="muted">{w.feed ? '켜짐' : '꺼짐'}</span></li>
          <li><Link to="/watch" className="row-link">관심 탭에서 바꾸기<span aria-hidden>›</span></Link></li>
          {w.feed && (
            <li>
              <button
                type="button" className="row-btn danger" disabled={busy !== null}
                onClick={() => void run('feed', '캘린더 구독을 끊을까요? 캘린더 앱에 넣은 일정도 다음 새로 고침 때 사라져요.', unsubscribe, '캘린더 구독을 끊었어요.')}
              >
                {busy === 'feed' ? '끊는 중…' : '캘린더 구독 끊기'}
              </button>
            </li>
          )}
          {hasWatch && (
            <li>
              <button
                type="button" className="row-btn danger" disabled={busy !== null}
                onClick={() => void run('watch', '관심 공고·관심 지역을 모두 지우고 캘린더 구독도 끊을까요?', clearWatch, '관심 목록을 비웠어요.')}
              >
                {busy === 'watch' ? '지우는 중…' : '관심 목록 모두 지우기'}
              </button>
            </li>
          )}
        </ul>
      </section>

      <section className="result-section" aria-labelledby="s-device">
        <h2 id="s-device">이 기기 정보</h2>
        <p className="muted small">진단 조건, 관심 목록, 화면 필터, 캘린더 구독을 한 번에 지워요. 서버의 구독 정보도 함께 지워져요.</p>
        <button
          type="button" className="btn btn-secondary btn-block danger" disabled={busy !== null}
          onClick={() => void run('all', '이 기기에 저장된 정보를 모두 지울까요? 되돌릴 수 없어요.', async () => {
            await clearWatch();
            clearProfile();
            resetFilter();
          }, '이 기기에 저장된 정보를 모두 지웠어요.')}
        >
          {busy === 'all' ? '지우는 중…' : '이 기기 정보 모두 지우기'}
        </button>
      </section>

      <section className="result-section" aria-labelledby="s-about">
        <h2 id="s-about">서비스 정보</h2>
        <ul className="settings-list">
          <li><Link to="/terms" className="row-link">이용약관<span aria-hidden>›</span></Link></li>
          <li><Link to="/privacy" className="row-link"><strong>개인정보처리방침</strong><span aria-hidden>›</span></Link></li>
          {LEGAL.contact && (
            <li><a href={`mailto:${LEGAL.contact}`} className="row-link">문의하기<span className="muted small">{LEGAL.contact}</span></a></li>
          )}
          <li><span>공고 출처</span><span className="muted small">LH 청약플러스, 서울주거포털</span></li>
          <li><span>버전</span><span className="muted small">{import.meta.env.VITE_APP_VERSION || '개발판'} · {platform.name === 'toss' ? '토스' : '웹'}</span></li>
        </ul>
        <p className="muted small disclaimer">
          일정과 자격은 공고문에서 옮긴 참고 정보예요. 신청 전에 꼭 공고 원문을 확인해 주세요.
        </p>
      </section>
    </main>
  );
}
