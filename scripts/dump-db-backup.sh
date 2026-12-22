#!/usr/bin/env bash

# 운영 DB를 복원에 필요한 파일로 나눠 뜬다. 짝: scripts/restore-db-backup.sh

set -euo pipefail

out="${1:?usage: dump-db-backup.sh <output dir>}"
db_url="${SUPABASE_MIGRATION_DB_URL:?Run scripts/build-supabase-db-url.sh first.}"

mkdir -p "$out"

dump() {
  supabase db dump --db-url "$db_url" "$@"
}

dump --role-only -f "$out/roles.sql"
dump -f "$out/schema.sql"
# 두 테이블은 postgres 역할로 되돌릴 수 없어 복원 전체를 실패시킨다(Supabase 백업 문서).
dump --data-only --use-copy \
  -x "storage.buckets_vectors" -x "storage.vector_indexes" \
  -f "$out/data.sql"
# 기본 덤프는 마이그레이션 이력을 뺀다. 없으면 복원한 DB에 CI가 모든 마이그레이션을 다시 적용하려 든다.
dump --schema supabase_migrations -f "$out/history-schema.sql"
dump --schema supabase_migrations --data-only --use-copy -f "$out/history-data.sql"

for file in roles schema data history-schema history-data; do
  if [[ ! -s "$out/$file.sql" ]]; then
    echo "::error::$file.sql is empty."
    exit 1
  fi
done
