import Link from 'next/link';
import { notFound } from 'next/navigation';
import CommunityWordmark from '../../../components/CommunityWordmark';
import { loopOperator } from '../../../public/loop-site-operator.mjs';
import '../../../public/loop-site-info.css';

const pages = [
  ['terms', '이용약관'],
  ['privacy', '개인정보처리방침'],
  ['guidelines', '운영정책'],
  ['contact', '고객센터·문의'],
] as const;

type Props = { params: Promise<{ page: string }> };

export function generateStaticParams() {
  return pages.map(([page]) => ({ page }));
}

export async function generateMetadata({ params }: Props) {
  const { page } = await params;
  const title = pages.find(([key]) => key === page)?.[1];
  return { title: title ? { absolute: `${title} · 위버비아` } : undefined, alternates: { canonical: `/info/${page}` } };
}

function ContactLinks() {
  return <><a href={`mailto:${loopOperator.email}`}>{loopOperator.email}</a>{' · '}<a href={`tel:${loopOperator.phone}`}>{loopOperator.phone}</a></>;
}

function Terms() {
  return <>
    <h2>서비스와 이용 범위</h2>
    <p>{loopOperator.name}이 운영하는 위버비아는 육아와 부업을 주제로 글과 댓글을 나누는 온라인 커뮤니티입니다. 공개 게시판에서 글·댓글을 작성하고 공감할 수 있으며, 이용 조건은 게시판별로 안내합니다.</p>
    <h2>게시물의 권리와 공개 범위</h2>
    <p>게시물의 권리는 작성자에게 있습니다. 위버비아는 서비스에 게시물을 표시하고 공유 주소 및 사이트맵을 제공하는 데 필요한 범위에서 공개 게시물을 취급합니다. 검색서비스가 공개 글을 수집할 수 있으며, 삭제 후에도 해당 서비스의 저장본이 일정 기간 보일 수 있습니다.</p>
    <h2>이용자의 책임과 게시물 조치</h2>
    <p>다른 사람의 개인정보나 권리를 침해하거나 게시판 이용을 방해하는 내용은 <Link href="/info/guidelines">운영정책</Link>에 따라 게시가 제한되거나 숨김·삭제될 수 있습니다. 조치에 문의하거나 이의를 제기하려면 <Link href="/info/contact">고객센터</Link>를 이용해 주세요.</p>
    <h2>광고와 외부 링크</h2>
    <p>위버비아는 커뮤니티 운영과 광고 게재를 제공하며 사이트에서 상품을 판매하거나 결제를 받지 않습니다. 광고와 외부 링크를 통해 연결된 거래는 해당 판매자와 이용자 사이에서 이루어집니다. 법령에 따른 책임은 관련 규정을 따릅니다.</p>
    <h2>변경 안내</h2>
    <p>약관이 변경되면 시행일, 주요 변경 내용과 적용 범위를 알립니다. 사전 고지나 동의가 필요한 변경에는 관련 절차를 적용합니다.</p>
  </>;
}

function Privacy() {
  return <>
    <h2>서비스에서 처리하는 정보</h2>
    <ul>
      <li>공개 글의 제목, 본문, 해시태그, 첨부와 링크, 게시 시각 및 댓글·답글·공감 정보는 게시판 제공과 관리에 사용합니다.</li>
      <li>댓글에 입력한 닉네임과 내용은 공개됩니다. 닉네임을 비워 두면 ‘익명’으로 표시됩니다.</li>
      <li>체험 계정에 입력한 아이디·닉네임·테스트 이메일과 비밀번호 확인 정보는 해당 페이지가 열려 있는 동안 사용합니다. 편집한 닉네임과 프로필 사진, 활동 일부, 로그인 표시와 알림 읽음 상태는 브라우저 저장소에 저장됩니다.</li>
      <li>작성자 확인에는 글 편집 인증 정보와 무작위 방문자 식별값을 사용합니다. 고객 문의에 제공한 이메일과 내용은 해당 문의에 답변하고 필요한 조치를 하는 데 사용합니다.</li>
    </ul>
    <h2>쿠키와 광고</h2>
    <p>댓글의 작성자를 확인하고 공감 상태를 구분하기 위해 무작위 방문자 식별 쿠키를 사용합니다. 이 쿠키의 설정 기간은 발급 후 최대 1년입니다. 브라우저에서 쿠키나 사이트 데이터를 삭제하면 이전 댓글의 수정·삭제 권한과 브라우저에 저장된 설정을 잃을 수 있습니다.</p>
    <p>외부 광고가 로드되거나 외부 링크를 열면 해당 서비스가 자체 쿠키나 접속 정보를 처리할 수 있습니다. 광고는 게시판 활동과 구분해 표시합니다.</p>
    <p>쇼츠 추천 카드에는 YouTube 썸네일을 표시합니다. 영상을 선택하면 개인정보 보호 강화 모드의 YouTube 플레이어가 로드되며, 재생에 필요한 접속 및 기기 정보가 YouTube에 전달될 수 있습니다. <a href="https://policies.google.com/privacy?hl=ko">Google 개인정보처리방침</a>에서 자세한 내용을 확인할 수 있습니다.</p>
    <h2>처리위탁과 국외 이전</h2>
    <p>사이트 호스팅과 공개 게시물 저장을 위해 Netlify, Inc.에 처리를 위탁합니다. 공개 글·첨부·댓글과 작성자 확인 및 공감에 필요한 서버 기록은 해당 기능을 이용할 때 네트워크를 통해 미국 오하이오 리전의 Netlify Blobs에 저장됩니다. 이 저장 처리에 적용되는 게시물의 보관 기준은 아래에서 확인할 수 있습니다.</p>
    <p>수탁 서비스의 개인정보 연락처는 <a href="mailto:privacy@netlify.com">privacy@netlify.com</a>입니다. 저장 위치는 <a href="https://docs.netlify.com/build/data-and-storage/netlify-blobs/#regions">Netlify Blobs 문서</a>에서 확인할 수 있습니다. 국외 저장을 원하지 않으면 공개 글과 댓글의 등록을 하지 않을 수 있으며, 기존 등록 정보의 처리에 관해서는 위버비아 개인정보 문의처로 문의할 수 있습니다.</p>
    <h2>제3자 제공</h2>
    <p>공개로 작성한 정보는 방문자와 검색서비스가 열람할 수 있습니다. 그 외 개인정보는 정보주체의 동의나 법령상 근거가 있을 때 해당 범위에서 제공할 수 있습니다.</p>
    <h2>보관과 삭제</h2>
    <p>공개 글과 댓글은 작성자 또는 운영자가 삭제할 때까지 보관합니다. 글을 삭제하면 공개 본문과 첨부에 대한 접근이 종료되며, 삭제된 댓글은 공개 본문과 닉네임을 지웁니다. 답글의 연결을 유지하기 위한 최소한의 식별 기록과 법령에 따른 보관 대상은 필요한 범위에서 별도로 관리합니다.</p>
    <p>브라우저에 저장된 프로필 정보는 프로필 편집 또는 브라우저의 사이트 데이터 설정에서 관리할 수 있습니다. 브라우저의 데이터를 지워도 서버에 등록된 공개 글과 댓글은 남을 수 있습니다. 작성자 권한으로 삭제하거나 <Link href="/info/contact#data-requests">개인정보·삭제 요청</Link>을 통해 문의할 수 있습니다.</p>
    <h2>안전하게 관리하는 방법</h2>
    <p>사이트와의 통신에는 HTTPS를 사용합니다. 글을 편집할 수 있는 인증 정보와 댓글 작성자를 확인하는 방문자 식별값은 서버에서 해시 형태로 비교합니다.</p>
    <h2>열람·정정·삭제 요청과 개인정보 보호 문의</h2>
    <p>{loopOperator.name} · 개인정보 보호 담당 {loopOperator.privacyOfficer} · <ContactLinks /></p>
    <p>본인 정보의 열람·정정·삭제 또는 처리 정지를 요청할 수 있습니다. 방침을 변경하면 공개일과 변경 내용을 이 페이지 또는 사이트 공지로 안내합니다.</p>
  </>;
}

function Guidelines() {
  return <>
    <h2>글과 댓글 작성</h2>
    <ul>
      <li>게시판 주제에 맞게 글을 작성하고 제목에 글의 내용을 담아 주세요.</li>
      <li>혐오·괴롭힘, 사칭, 개인정보 노출, 저작권 침해, 불법 거래와 반복 도배는 게시를 제한할 수 있습니다.</li>
      <li>광고, 협찬, 제휴 링크 등 경제적 이해관계가 있는 글은 독자가 알아볼 수 있게 표시해 주세요.</li>
    </ul>
    <h2 id="youth">청소년 보호</h2>
    <p>아동·청소년의 개인정보나 사생활을 노출하는 게시물, 아동·청소년을 대상으로 한 성적 착취 또는 유해 정보는 게시를 금지합니다. 자녀 관련 글에는 얼굴, 학교, 주소 등 식별 가능한 정보를 포함하지 않도록 주의해 주세요.</p>
    <h2>신고와 이의제기</h2>
    <p>신고할 글이나 댓글의 주소와 사유를 <Link href="/info/contact">고객센터</Link>에 알려 주세요. 필요한 경우 게시물을 숨기거나 삭제할 수 있으며, 조치에 이의가 있으면 같은 경로로 문의할 수 있습니다.</p>
  </>;
}

function Contact() {
  return <>
    <h2>고객 문의</h2>
    <dl className="loop-info-details">
      <dt>운영자</dt><dd>{loopOperator.name}</dd>
      <dt>사업자등록번호</dt><dd>{loopOperator.businessNumber}</dd>
      <dt>이용·광고 문의와 게시물 신고</dt><dd><ContactLinks /></dd>
    </dl>
    <p>게시물 신고나 이용 문의에는 해당 글의 주소와 문의 내용을 적어 주세요.</p>
    <h2 id="data-requests">개인정보·삭제 요청</h2>
    <p>개인정보 열람·정정·삭제, 처리 정지 또는 공개 게시물의 삭제를 요청하려면 대상 정보나 게시물 주소와 요청 내용을 알려 주세요. 비밀번호나 주민등록번호 같은 정보는 첨부하지 마세요.</p>
    <p>{loopOperator.privacyOfficer} · <ContactLinks /></p>
  </>;
}

export default async function Page({ params }: Props) {
  const { page } = await params;
  const title = pages.find(([key]) => key === page)?.[1];
  if (!title) notFound();
  return <div className="loop-info-shell">
    <header className="loop-info-nav"><div className="loop-footer-inner"><CommunityWordmark href="/loop.html" /></div></header>
    <main className="loop-info-main">
      <h1>{title}</h1>
      {(page === 'terms' || page === 'privacy') && <p className="loop-info-note">공개일 {loopOperator.publishedOn}</p>}
      {page === 'terms' ? <Terms /> : page === 'privacy' ? <Privacy /> : page === 'guidelines' ? <Guidelines /> : <Contact />}
    </main>
    <footer className="loop-site-footer">
      <div className="loop-footer-inner">
        <nav aria-label="사이트 정보">
          {pages.map(([key,label]) => <Link key={key} href={`/info/${key}`} aria-current={key === page ? 'page' : undefined} className={key === 'privacy' ? 'loop-privacy-link' : undefined}>{label}</Link>)}
          <Link href="/info/guidelines#youth">청소년 보호</Link>
          <Link href="/info/contact#data-requests">개인정보·삭제 요청</Link>
        </nav>
        <div className="loop-footer-bottom"><span>{loopOperator.name} · 사업자등록번호 {loopOperator.businessNumber}</span><ContactLinks /></div>
      </div>
    </footer>
  </div>;
}
