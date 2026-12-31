-- 위치가 없어 공개 지도에 나오지 않는 시설을 요약 카드와 목록 필터가 함께 세게 한다.
-- 설계: docs/specs/2026-12-31-facility-location-required-design.md 2장
-- create or replace view는 with 옵션도 새로 정하므로 security_invoker를 다시 적는다. 컬럼은 맨 뒤에만 더할 수 있다.
create or replace view public.admin_building_flags
with (security_invoker = on)
as
  select
    building.id as building_id,
    not exists (
      select 1
      from public.building_facilities facility
      where facility.building_id = building.id
    ) as missing_facility,
    not exists (
      select 1
      from public.building_photos photo
      where photo.building_id = building.id
    ) as missing_photo,
    building.geojson is null as missing_location,
    (
      building.last_updated is null
      or building.last_updated < current_date - 365
    ) as stale_update,
    exists (
      select 1
      from public.building_facilities facility
      where facility.building_id = building.id
        and facility.translation_status <> 'translated'
    ) as translation_needed,
    exists (
      select 1
      from public.building_facilities facility
      where facility.building_id = building.id
        and (facility.lat is null or facility.lng is null)
    ) as unplaced_facility
  from public.buildings building
  where not coalesce(building.is_deleted, false);

-- 반환 컬럼을 늘리려면 지우고 다시 만들어야 하고, 지우면 권한도 사라진다.
drop function if exists public.get_admin_building_summary();

create function public.get_admin_building_summary()
returns table (
  registered_facility_count bigint,
  missing_facility_count bigint,
  missing_photo_count bigint,
  missing_location_count bigint,
  stale_update_count bigint,
  translation_needed_count bigint,
  translation_needed_building_count bigint,
  unplaced_facility_count bigint,
  unplaced_facility_building_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    (
      select count(*)
      from public.building_facilities facility
      join public.admin_building_flags flag
        on flag.building_id = facility.building_id
    ) as registered_facility_count,
    (
      select count(*)
      from public.admin_building_flags flag
      where flag.missing_facility
    ) as missing_facility_count,
    (
      select count(*)
      from public.admin_building_flags flag
      where flag.missing_photo
    ) as missing_photo_count,
    (
      select count(*)
      from public.admin_building_flags flag
      where flag.missing_location
    ) as missing_location_count,
    (
      select count(*)
      from public.admin_building_flags flag
      where flag.stale_update
    ) as stale_update_count,
    (
      select count(*)
      from public.building_facilities facility
      join public.admin_building_flags flag
        on flag.building_id = facility.building_id
      where facility.translation_status <> 'translated'
    ) as translation_needed_count,
    (
      select count(*)
      from public.admin_building_flags flag
      where flag.translation_needed
    ) as translation_needed_building_count,
    (
      select count(*)
      from public.building_facilities facility
      join public.admin_building_flags flag
        on flag.building_id = facility.building_id
      where facility.lat is null or facility.lng is null
    ) as unplaced_facility_count,
    (
      select count(*)
      from public.admin_building_flags flag
      where flag.unplaced_facility
    ) as unplaced_facility_building_count;
$$;

revoke execute on function public.get_admin_building_summary() from public;
grant execute on function public.get_admin_building_summary() to authenticated;
