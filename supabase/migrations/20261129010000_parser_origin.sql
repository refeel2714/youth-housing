-- 프롬프트 2026-11-29.2: 서울 추가모집 공고에 같은 단지 최초 모집공고문을 함께 읽힌다.
-- 다시 정리할 것은 "자격이 비어 있는 서울 추가모집 공고"뿐이므로, 나머지 파서 정리 공고는 새 버전으로 정리된 것으로 표시한다.
update notices n
set parsed_hash = n.content_hash || '@2026-11-29.2'
where n.parse_status in ('pending', 'llm_parsed')
  and n.parsed_hash = n.content_hash || '@2026-11-29.1'
  and not (
    n.source_id = (select id from sources where code = 'SEOUL_HOUSING')
    and (n.title ~ '추가\s*모집' or n.raw_text ~ '(^|\n)구분:[^\n]*추가')
    and not exists (select 1 from eligibility_rules r where r.notice_id = n.id)
  );
