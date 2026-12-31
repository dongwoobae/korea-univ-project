-- 설계: docs/specs/2026-12-31-facility-location-required-design.md 2장
begin;
select plan(3);

insert into public.buildings (id, name, is_deleted) values
  (900001, '핀 있는 건물', false),
  (900002, '위도 없는 건물', false),
  (900003, '경도 없는 건물', false),
  (900004, '삭제된 건물', true),
  (900005, '시설 없는 건물', false);
insert into public.building_facilities (building_id, name, lat, lng) values
  (900001, '핀 있는 시설', 37.5, 127.0),
  (900002, '위치 없는 시설 1', null, null),
  (900002, '위치 없는 시설 2', null, 127.0),
  (900002, '핀 있는 시설', 37.5, 127.0),
  (900003, '위치 없는 시설 3', 37.5, null),
  (900004, '삭제된 건물의 시설', null, null),
  (null, '건물 없는 시설', null, null);

select results_eq(
  $$select building_id from public.admin_building_flags
    where unplaced_facility and building_id between 900001 and 900005
    order by building_id$$,
  $$values (900002::bigint), (900003::bigint)$$,
  '위도나 경도가 없는 시설을 가진, 지우지 않은 건물만 걸린다');

select is(
  (select unplaced_facility_building_count from public.get_admin_building_summary()),
  (select count(*) from public.admin_building_flags where unplaced_facility),
  '요약의 건물 수는 뷰에 걸린 건물 수와 같다');

select is(
  (select unplaced_facility_count from public.get_admin_building_summary()),
  3::bigint,
  '요약의 시설 수는 지우지 않은 건물의 위치 없는 시설만 센다');

select * from finish();
rollback;
