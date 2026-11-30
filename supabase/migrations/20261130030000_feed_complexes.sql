-- 캘린더 구독에 관심 단지 추가: 그 단지에 나는 공고(추가모집 포함)의 공고일·접수 시작·마감이 구독에 들어간다.
alter table calendar_feeds
  add column complex_ids uuid[] not null default '{}',
  add constraint calendar_feeds_complex_ids_max check (cardinality(complex_ids) <= 50);
