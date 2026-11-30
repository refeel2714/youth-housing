-- 프롬프트 2026-11-30.2: 신혼부부 규칙에 "혼인 N년 이내"(extra.marriedWithinYears)를 함께 뽑는다.
-- 다시 정리할 것은 (1) 기혼만·신혼부부 규칙이 있는 공고, (2) 자격이 비어 있는 서울 추가모집 공고뿐이다.
-- 나머지 파서 정리 공고는 새 판으로 정리된 것으로 표시해 API 비용이 다시 들지 않게 한다.
-- (이전 마이그레이션 20261130000000_parser_engaged.sql 을 아직 안 돌렸어도 이것만 돌리면 된다)
update notices n
set parsed_hash = n.content_hash || '@2026-11-30.2'
where n.parse_status in ('pending', 'llm_parsed')
  and n.parsed_hash in (
    n.content_hash || '@2026-11-29.1', n.content_hash || '@2026-11-29.2', n.content_hash || '@2026-11-30.1'
  )
  and not exists (
    select 1 from eligibility_rules r
     where r.notice_id = n.id and ((r.extra ->> 'marriedOnly') = 'true' or r.target_group = 'newlywed')
  )
  and not (
    n.source_id = (select id from sources where code = 'SEOUL_HOUSING')
    and (n.title ~ '추가\s*모집' or n.raw_text ~ '(^|\n)구분:[^\n]*추가')
    and not exists (select 1 from eligibility_rules r where r.notice_id = n.id)
  );
