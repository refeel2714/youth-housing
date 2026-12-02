// 개인정보처리방침·이용약관. 문구는 지금 실제로 하는 처리만 적는다(로그인·이메일 알림이 생기면 이 파일과 시행일을 같이 고친다).
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BackButton } from '../components/ui';
import { fmtDate } from '../lib/dates';
import { isDraft, LEGAL, PROCESSORS } from '../legal/info';

function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="page legal">
      <header className="page-head with-back">
        <BackButton fallback="/settings" />
        <h1>{title}</h1>
      </header>
      {isDraft() && (
        <p className="notice-box small">출시 전 초안이에요. 운영자 정보와 시행일이 아직 정해지지 않았어요.</p>
      )}
      {children}
      <p className="muted small legal-foot">
        시행일: {LEGAL.effectiveDate ? fmtDate(LEGAL.effectiveDate, true) : '미정'}
      </p>
    </main>
  );
}

const operator = () => LEGAL.operator ?? '(운영자 미정)';
const contact = () => LEGAL.contact
  ? <a className="link" href={`mailto:${LEGAL.contact}`}>{LEGAL.contact}</a>
  : '(문의처 미정)';

export function Privacy() {
  return (
    <LegalPage title="개인정보처리방침">
      <p className="lead">
        {operator()}(이하 ‘운영자’)는 {LEGAL.serviceName} 서비스를 운영하면서 개인정보를 가능한 한 적게 다뤄요.
        30초 자격 진단에 넣는 나이·소득·자산 같은 조건은 로그인해도 서버로 보내지 않고 이 기기에서만 판단해요.
      </p>

      <section className="legal-sec">
        <h2>1. 처리하는 정보와 목적</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>정보</th><th>저장 위치</th><th>목적</th></tr></thead>
            <tbody>
              <tr>
                <td>진단 조건: 출생연도·월, 사는 지역(시군구), 주택 보유, 세대주 여부, 가구원 수, 소득·총자산·자동차 가액(직접 넣은 금액 또는 구간), 학생·혼인 여부</td>
                <td>이 기기(브라우저 저장소)만</td>
                <td>공고별 지원 가능 여부 판단</td>
              </tr>
              <tr>
                <td>관심 공고, 관심 지역, 관심 단지, 화면 필터</td>
                <td>이 기기(로그인하면 관심 목록은 서버에도)</td>
                <td>관심 목록·필터 유지, 다른 기기에서 이어 보기</td>
              </tr>
              <tr>
                <td>계정 정보(카카오 로그인을 한 경우만): 카카오 회원번호, 닉네임, 이메일(카카오에서 제공에 동의한 경우), 가입·최근 로그인 시각, 로그인 유지용 값의 해시</td>
                <td>서버</td>
                <td>본인 확인, 관심 목록 저장, 공고 일정 알림 안내</td>
              </tr>
              <tr>
                <td>캘린더 구독 정보: 관심 공고·지역 목록, 알림 시점, 구독 주소, 수정용 비밀값의 해시, 마지막으로 받아 간 시각</td>
                <td>서버(구독을 켠 경우만)</td>
                <td>캘린더 앱에 일정 제공</td>
              </tr>
              <tr>
                <td>접속 기록: IP 주소, 접속 시각, 브라우저 정보</td>
                <td>서버 운영 업체의 로그</td>
                <td>서비스 운영, 오류·부정 이용 대응</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="small">
          로그인하지 않으면 이름, 연락처, 이메일처럼 사람을 알아볼 수 있는 정보는 받지 않아요. 로그인하면 카카오에서 위 계정 정보만
          받고, 주민등록번호나 전화번호는 받지 않아요. 진단 조건(직접 넣은 금액 포함)은 이 기기에만 저장하고 서버로 보내지 않아요.
        </p>
      </section>

      <section className="legal-sec">
        <h2>2. 보유 기간과 파기</h2>
        <ul>
          <li>기기에 저장된 정보는 <Link className="link" to="/settings">설정</Link>에서 직접 지우거나 브라우저 데이터를 지우면 바로 없어져요. 운영자는 이 정보를 볼 수 없어요.</li>
          <li>캘린더 구독 정보는 구독을 끊으면 서버에서 바로 지워요.</li>
          <li>계정 정보와 계정에 저장한 관심 목록은 탈퇴하면 바로 지워요. 로그인 유지 기간은 30일이에요.</li>
          <li>접속 기록은 서버 운영 업체의 로그 보관 기간이 지나면 자동으로 지워져요.</li>
          <li>지운 정보는 되살릴 수 없게 데이터베이스에서 삭제해요.</li>
        </ul>
      </section>

      <section className="legal-sec">
        <h2>3. 제3자 제공</h2>
        <p>운영자는 개인정보를 제3자에게 제공하지 않아요. 법령에 따라 수사기관 등이 요청하는 경우만 예외예요.</p>
      </section>

      <section className="legal-sec">
        <h2>4. 처리 위탁과 국외 이전</h2>
        <p>
          서비스 서버와 데이터베이스는 아래 업체에 맡겨 운영하고, 서버가 일본 도쿄에 있어 정보가 국외로 옮겨져요.
          서비스를 쓰는 동안 네트워크로 전송되며, 보유 기간은 2항과 같아요. 국외 이전을 원하지 않으면 캘린더 구독과 로그인을 쓰지 않거나
          서비스 이용을 멈추면 돼요. 이 경우 구독·로그인 기능만 쓸 수 없어요.
        </p>
        <div className="table-wrap">
          <table>
            <thead><tr><th>업체</th><th>국가</th><th>맡기는 일</th><th>옮겨지는 정보</th></tr></thead>
            <tbody>
              {PROCESSORS.map(p => (
                <tr key={p.company}><td>{p.company}</td><td>{p.country}</td><td>{p.work}</td><td>{p.items}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">
          공고 본문 자동 정리에 AI(Anthropic)를 쓰지만, 이때는 공공기관이 공개한 공고문만 보내고 이용자 정보는 보내지 않아요.
        </p>
      </section>

      <section className="legal-sec">
        <h2>5. 쿠키와 기기 저장소</h2>
        <p>
          로그인한 경우에만 로그인을 유지하는 쿠키 하나를 써요(30일, 로그아웃하면 지워짐). 진단 조건과 관심 목록은 브라우저 저장소(localStorage)에 두고,
          브라우저 설정에서 사이트 데이터를 지우면 함께 지워져요. 광고·분석용 추적 도구는 쓰지 않아요.
        </p>
      </section>

      <section className="legal-sec">
        <h2>6. 이용자의 권리</h2>
        <p>
          이용자는 언제든 자기 정보를 확인·수정·삭제할 수 있어요. 기기에 있는 정보는 진단·관심·설정 화면에서 바로 바꾸거나 지울 수 있고,
          서버에 있는 구독 정보는 관심 탭이나 설정에서 구독을 끊으면, 계정 정보는 설정에서 탈퇴하면 지워져요. 그 밖의 요청은 아래 문의처로 보내 주세요.
        </p>
      </section>

      <section className="legal-sec">
        <h2>7. 안전성 확보 조치</h2>
        <ul>
          <li>모든 통신은 HTTPS로 암호화해요.</li>
          <li>구독 수정용 비밀값과 로그인 유지용 값은 원문을 저장하지 않고 해시만 보관해요.</li>
          <li>데이터베이스는 서비스 서버만 접근할 수 있게 막아 두었어요.</li>
          <li>관리자 화면은 비밀번호로 보호하고 접근할 수 있는 사람을 최소로 해요.</li>
        </ul>
      </section>

      <section className="legal-sec">
        <h2>8. 개인정보 보호책임자</h2>
        <p>책임자: {operator()} · 문의: {contact()}</p>
        <p className="small">
          개인정보 침해 신고·상담은 개인정보침해신고센터(국번 없이 118, privacy.kisa.or.kr),
          개인정보분쟁조정위원회(1833-6972, kopico.go.kr)에도 할 수 있어요.
        </p>
      </section>

      <section className="legal-sec">
        <h2>9. 방침 변경</h2>
        <p>
          이메일 알림처럼 처리하는 정보가 늘어나는 기능을 더하면, 시행 7일 전까지 이 화면에 미리 알리고 방침을 고쳐요.
        </p>
      </section>
    </LegalPage>
  );
}

export function Terms() {
  return (
    <LegalPage title="이용약관">
      <section className="legal-sec">
        <h2>1. 목적</h2>
        <p>
          이 약관은 {operator()}(이하 ‘운영자’)가 제공하는 {LEGAL.serviceName}(이하 ‘서비스’)를 이용하는 조건과 절차를 정해요.
        </p>
      </section>

      <section className="legal-sec">
        <h2>2. 서비스 내용</h2>
        <p>
          서비스는 LH, 서울주거포털 등 공공기관이 공개한 청년 임대주택 공고를 모아 일정과 자격 요건을 보여 주고,
          이용자가 넣은 조건으로 지원 가능 여부를 참고용으로 알려 줘요. 무료이며 회원가입 없이 쓸 수 있어요.
        </p>
      </section>

      <section className="legal-sec">
        <h2>3. 정보의 정확성</h2>
        <ul>
          <li>일정과 자격은 공고문에서 옮기거나 자동으로 정리한 내용이라 원문과 다를 수 있어요. 신청 전에 반드시 공고 원문을 확인해 주세요.</li>
          <li>자격 진단 결과는 참고 정보이고 실제 당첨이나 자격을 보장하지 않아요. 최종 판단은 공고 기관이 해요.</li>
          <li>운영자는 서비스 정보만 믿고 신청 기한을 놓치거나 자격 판단이 달라져 생긴 손해에 대해, 운영자의 고의나 중대한 과실이 없으면 책임지지 않아요.</li>
        </ul>
      </section>

      <section className="legal-sec">
        <h2>4. 이용자의 의무</h2>
        <ul>
          <li>자동화 도구로 과도하게 요청하거나 서비스 운영을 방해하면 안 돼요.</li>
          <li>캘린더 구독 주소는 다른 사람과 공유하지 마세요. 주소를 아는 사람은 구독 내용을 볼 수 있어요.</li>
        </ul>
      </section>

      <section className="legal-sec">
        <h2>5. 서비스 변경과 중단</h2>
        <p>
          운영자는 공고 출처의 변경, 설비 점검 등으로 서비스의 전부나 일부를 바꾸거나 멈출 수 있어요.
          중요한 변경은 미리 이 화면에 알려요.
        </p>
      </section>

      <section className="legal-sec">
        <h2>6. 저작권</h2>
        <p>
          공고문과 첨부 자료의 권리는 각 공고 기관에 있어요. 서비스는 원문 링크를 함께 보여 주며, 서비스 화면 구성과 정리한 내용의 권리는 운영자에게 있어요.
        </p>
      </section>

      <section className="legal-sec">
        <h2>7. 약관 변경과 문의</h2>
        <p>
          약관을 바꾸면 시행 7일 전까지 이 화면에 알려요. 이용자에게 불리한 변경은 30일 전까지 알려요. 문의: {contact()}
        </p>
        <p className="small">이 약관은 대한민국 법을 따르며, 분쟁은 민사소송법상 관할 법원에서 다뤄요.</p>
      </section>
    </LegalPage>
  );
}
