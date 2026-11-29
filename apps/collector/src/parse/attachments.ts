// 본문(raw_text) 끝의 "첨부파일:" 목록에서 Claude 에 같이 보낼 모집공고문 PDF 를 고른다.
// 서울주거포털 공고는 자격 요건(나이·소득·자산 표)이 첨부 공고문에만 있는 경우가 많다.
// HWP·HWPX 는 Claude 가 읽지 못해 PDF 만 고른다.

export interface AttachmentRef {
  name: string;
  url: string;
}

/** 한 공고에서 보낼 PDF 개수·크기 상한(요청 한 번 32MB 제한 안쪽) */
export const MAX_PDFS = 2;
export const MAX_PDF_BYTES = 12 * 1024 * 1024;

/** 공고문이 아닌 첨부(서식·신청서·동의서 등) */
const NOT_NOTICE = /서식|신청서|양식|동의서|확인서|서약서|위임장|체크리스트|FAQ|Q&A|평면도|도면|배치도|조감도|안내도|홍보|리플릿|브로슈어/i;

/** raw_text 의 "첨부파일:" 아래 "- 이름 주소" 줄들 */
export function listAttachments(rawText: string): AttachmentRef[] {
  const at = rawText.lastIndexOf('\n첨부파일:');
  if (at < 0) return [];
  const out: AttachmentRef[] = [];
  for (const line of rawText.slice(at).split('\n').slice(1)) {
    const m = /^- (.+?) (https?:\/\/\S+)$/.exec(line.trim());
    if (m) out.push({ name: m[1]!.trim(), url: m[2]! });
  }
  return out;
}

/** 보낼 PDF: 이름에 "공고"가 있는 것을 앞에, 서식류는 빼고 최대 MAX_PDFS 개 */
export function pickNoticePdfs(rawText: string): AttachmentRef[] {
  const pdfs = listAttachments(rawText).filter(a => /\.pdf$/i.test(a.name) && !NOT_NOTICE.test(a.name));
  const score = (a: AttachmentRef) => (/모집\s*공고|공고문/.test(a.name) ? 0 : /공고/.test(a.name) ? 1 : 2);
  return [...pdfs].sort((a, b) => score(a) - score(b)).slice(0, MAX_PDFS);
}
