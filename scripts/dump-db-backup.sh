#!/usr/bin/env bash

# 운영 DB를 복원에 필요한 파일로 나눠 뜬다. 짝: scripts/restore-db-backup.sh

set -euo pipefail

out="${1:?usage: dump-db-backup.sh <output dir>}"
db_url="${SUPABASE_MIGRATION_DB_URL:?Run scripts/build-supabase-db-url.sh first.}"

mkdir -p "$out"

dump() {
  supabase db dump --remote="$db_url" "$@"
}

dump --role-only -f "$out/roles.sql"
# Supabase가 관리하는 역할이라 postgres 역할로는 고칠 수 없고, 남기면 복원 전체가 실패한다.
sed -i '/^ALTER ROLE "supabase_admin" /d' "$out/roles.sql"
dump -f "$out/schema.sql"
# 두 테이블은 postgres 역할로 되돌릴 수 없어 복원 전체를 실패시킨다(Supabase 백업 문서).
dump --data-only --use-copy \
  -x "storage.buckets_vectors" -x "storage.vector_indexes" \
  -f "$out/data.sql"
# 기본 덤프는 마이그레이션 이력을 뺀다. 없으면 복원한 DB에 CI가 모든 마이그레이션을 다시 적용하려 든다.
dump --schema supabase_migrations -f "$out/history-schema.sql"
dump --schema supabase_migrations --data-only --use-copy -f "$out/history-data.sql"

# 기본 덤프는 storage 스키마의 정의를 빼서, 콘솔에서 만든 접근 정책이 사라진다.
psql "$db_url" --no-psqlrc --quiet --no-align --tuples-only -v ON_ERROR_STOP=1 \
  --command "set search_path = ''" \
  --command "
    select format(
      'create policy %I on %I.%I as %s for %s to %s%s%s;',
      policyname, schemaname, tablename, permissive, cmd,
      (select string_agg(quote_ident(role), ', ') from unnest(roles) role),
      ' using (' || qual || ')',
      ' with check (' || with_check || ')'
    )
    from pg_policies where schemaname = 'storage' order by tablename, policyname
  " > "$out/storage-policies.sql"

for file in roles schema data history-schema history-data; do
  if [[ ! -s "$out/$file.sql" ]]; then
    echo "::error::$file.sql is empty."
    exit 1
  fi
done
