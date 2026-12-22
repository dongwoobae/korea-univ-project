#!/usr/bin/env bash

# 백업을 빈 Supabase DB에 되돌린다. 매일 백업 워크플로의 복원 시험과 실제 복구가 같이 쓴다.
# 절차: docs/database-backup.md

set -euo pipefail

backup="${1:?usage: restore-db-backup.sh <backup dir> <db url>}"
db_url="${2:?usage: restore-db-backup.sh <backup dir> <db url>}"

# sqlstate: 공개 저장소라 Actions 로그도 공개된다. 기본 오류 메시지에는 행 내용(이메일 등)이 찍힌다.
psql "$db_url" --quiet --no-psqlrc --single-transaction \
  -v ON_ERROR_STOP=1 -v VERBOSITY="${RESTORE_VERBOSITY:-sqlstate}" \
  --file "$backup/roles.sql" \
  --file "$backup/schema.sql" \
  --file "$backup/history-schema.sql" \
  --command "set session_replication_role = replica" \
  --file "$backup/data.sql" \
  --file "$backup/history-data.sql" \
  --file "$backup/storage-policies.sql" \
  >/dev/null

# 내용이 빈 덤프도 오류 없이 복원된다.
for table in public.buildings public.building_facilities public.slope_segments \
  auth.users supabase_migrations.schema_migrations; do
  filled="$(psql "$db_url" --no-psqlrc --no-align --tuples-only \
    --command "select exists (select 1 from $table)")"
  if [[ "$filled" != "t" ]]; then
    echo "::error::$table is empty after restore."
    exit 1
  fi
done
echo "Restore succeeded."
