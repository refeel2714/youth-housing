// 개인정보처리방침·이용약관에 들어가는 운영자 정보. 값은 빌드할 때 루트 .env 의 VITE_* 로 넣는다.
// 비어 있으면 화면에 '출시 전 초안'으로 표시한다(운영 배포 전에 꼭 채울 것).
const env = (v: string | undefined) => (v && v.trim() ? v.trim() : null);

export const LEGAL = {
  serviceName: '청년알리미',
  /** 운영자(개인이면 이름, 사업자면 상호) */
  operator: env(import.meta.env.VITE_OPERATOR_NAME),
  /** 개인정보 보호책임자 겸 문의 이메일 */
  contact: env(import.meta.env.VITE_CONTACT_EMAIL),
  /** 시행일 YYYY-MM-DD */
  effectiveDate: /^\d{4}-\d{2}-\d{2}$/.test(import.meta.env.VITE_LEGAL_EFFECTIVE_DATE ?? '') ? import.meta.env.VITE_LEGAL_EFFECTIVE_DATE as string : null,
};

export const isDraft = () => !LEGAL.operator || !LEGAL.contact || !LEGAL.effectiveDate;

/**
 * 국외 이전·처리 위탁 업체. 서버(API·DB)가 일본 도쿄 리전에 있다(fly.toml primary_region=nrt, Supabase 도쿄).
 * 업체가 바뀌면 이 표와 방침 시행일을 같이 고친다.
 */
export const PROCESSORS = [
  {
    company: 'Fly.io, Inc.',
    country: '미국 법인, 서버는 일본(도쿄)',
    work: '서비스 서버 운영(화면·API 제공)',
    items: '접속 기록(IP 주소, 접속 시각, 브라우저 정보), 캘린더 구독 정보, 계정 정보·관심 목록(로그인한 경우)',
  },
  {
    company: 'Supabase, Inc.',
    country: '미국 법인, 서버는 일본(도쿄)',
    work: '데이터베이스 보관',
    items: '캘린더 구독 정보, 계정 정보·관심 목록(로그인한 경우)',
  },
] as const;
