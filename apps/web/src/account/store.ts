// 로그인(웹: 카카오). 계정에는 관심 목록만 두고, 진단 조건은 계속 이 기기에만 둔다.
// - 이 기기의 관심 목록이 기준이다. 로그인하면 계정 목록을 기기에 합치고(더하기만), 합친 목록을 계정에 올린다.
// - 그 뒤로 기기에서 관심 목록이 바뀌면 계정에도 올린다.
// - 로그아웃해도 기기 목록은 그대로 남는다.
import { platform } from '@platform';
import type { MeUser } from '@yh/schema/constants';
import { useSyncExternalStore } from 'react';
import { api, ApiError } from '../api/client';
import { getWatch, mergeWatchFrom, selectionOf, subscribeWatch } from '../watch/store';

/** 이 기기에서 로그인한 적이 있다는 표시. 없으면 앱을 열 때 /api/me 를 부르지 않는다 */
const HINT = 'yh.account.v1';

export interface AccountState {
  /** unknown: 아직 서버에 안 물어봄 */
  status: 'unknown' | 'anon' | 'user';
  loginAvailable: boolean;
  user: MeUser | null;
  /** 계정에 아직 못 올린 변경이 있음 */
  pending: boolean;
}

let state: AccountState = { status: 'unknown', loginAvailable: false, user: null, pending: false };
const listeners = new Set<() => void>();
const set = (next: Partial<AccountState>) => { state = { ...state, ...next }; listeners.forEach(l => l()); };

export const getAccount = () => state;
export function useAccount(): AccountState {
  return useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l); }; }, getAccount);
}

const hint = (on: boolean) => platform.storage.set(HINT, on ? '1' : '');
const hasHint = () => platform.storage.get(HINT) === '1';

function signedOut(loginAvailable = state.loginAvailable) {
  hint(false);
  synced = '';
  set({ status: 'anon', user: null, loginAvailable, pending: false });
}

// ── 계정에 올리기 ─────────────────────────────────────
let timer: ReturnType<typeof setTimeout> | undefined;
let pushing: Promise<void> | null = null;
/** 계정에 마지막으로 올린 목록(같으면 다시 안 올림) */
let synced = '';
const keyOf = () => { const s = selectionOf(getWatch()); return JSON.stringify([s.noticeIds, s.regionCodes, s.complexIds]); };

function schedulePush(delay = 800) {
  if (state.status !== 'user' || keyOf() === synced) return;
  set({ pending: true });
  clearTimeout(timer);
  timer = setTimeout(() => { void pushNow(); }, delay);
}

async function pushNow(): Promise<void> {
  if (pushing) await pushing;
  if (state.status !== 'user') return;
  const { noticeIds, regionCodes, complexIds } = selectionOf(getWatch());
  const sent = keyOf();
  pushing = api.putMyWatches({ noticeIds, regionCodes, complexIds }).then(
    () => {
      synced = sent;
      // 올리는 사이에 또 바뀌었으면 다음 예약이 다시 올린다
      if (keyOf() === sent) set({ pending: false }); else schedulePush();
    },
    (e: unknown) => { if (e instanceof ApiError && e.status === 401) signedOut(); },
  ).finally(() => { pushing = null; });
  await pushing;
}

let unsubscribeWatch: (() => void) | null = null;

/** 서버에 로그인 상태를 묻고, 로그인돼 있으면 관심 목록을 합친다 */
export async function refreshAccount(): Promise<AccountState> {
  if (platform.name !== 'web') { set({ status: 'anon', loginAvailable: false }); return state; }
  try {
    const me = await api.me();
    if (!me.user || !me.watches) { signedOut(me.loginAvailable); return state; }
    hint(true);
    set({ status: 'user', user: me.user, loginAvailable: me.loginAvailable });
    mergeWatchFrom(me.watches);
    // 기기에만 있던 항목을 계정에 올린다(합친 결과가 계정과 같아도 한 번 맞춰 둔다)
    await pushNow();
    if (!unsubscribeWatch) unsubscribeWatch = subscribeWatch(() => schedulePush());
  } catch {
    // 오프라인 등: 상태를 모르는 채로 둔다
  }
  return state;
}

/** 앱을 열 때: 로그인한 적이 있는 기기만 서버에 묻는다 */
export function initAccount() {
  if (platform.name !== 'web') return;
  const justLoggedIn = new URLSearchParams(window.location.search).get('login') === 'ok';
  if (justLoggedIn || hasHint()) void refreshAccount();
}

export function login() {
  void platform.login();
}

export async function logout(): Promise<void> {
  if (state.pending) await pushNow().catch(() => {});
  await api.logout();
  clearTimeout(timer);
  signedOut();
}

/** 탈퇴: 계정과 계정의 관심 목록을 지운다. 이 기기의 목록은 남는다 */
export async function withdraw(): Promise<void> {
  await api.deleteMe();
  clearTimeout(timer);
  signedOut();
}
