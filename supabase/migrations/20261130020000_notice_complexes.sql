-- 공고 ↔ 단지 연결. 수집기가 LH 상세(dsSbd 단지정보)와 서울주거포털 민간 공고 제목으로 채운다.
-- 한 공고에 단지가 여럿일 수 있고(LH), 한 단지에 공고가 여러 번 난다(서울 추가모집).
-- 단지별 공급 정보(면적·세대수·입주 예정)는 공고마다 다를 수 있어 연결 행에 둔다.
create table notice_complexes (
  notice_id   uuid not null references notices(id) on delete cascade,
  complex_id  uuid not null references complexes(id) on delete cascade,
  area_range  text,          -- 전용면적(예: 36.42~59.9)
  households  int check (households >= 0),  -- 총세대수
  move_in     text,          -- 입주 예정(예: 2027.03)
  primary key (notice_id, complex_id)
);
create index notice_complexes_complex_idx on notice_complexes (complex_id);
alter table notice_complexes enable row level security;
