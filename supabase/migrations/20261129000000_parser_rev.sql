-- 자동 정리 표시에 프롬프트 판을 붙인다.
-- 파서가 정리한 공고: parsed_hash = '<content_hash>@<PROMPT_VERSION>'
-- 관리자가 검수 화면에서 저장한 공고: parsed_hash = '<content_hash>' (본문이 바뀌기 전까지 파서가 덮지 않음)
-- 프롬프트가 바뀌면(첨부 공고문 PDF 읽기 추가 등) 파서가 정리했던 공고만 다시 정리된다.
-- 이미 첫 판(2026-11-26.1)으로 정리된 공고를 파서 표시로 바꿔 둔다.
update notices n
   set parsed_hash = n.content_hash || '@2026-11-26.1'
 where n.parse_status in ('pending', 'llm_parsed')
   and n.parsed_hash = n.content_hash
   and exists (select 1 from notice_parses p where p.notice_id = n.id and p.prompt_version = '2026-11-26.1');
