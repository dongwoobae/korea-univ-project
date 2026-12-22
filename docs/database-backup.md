# 데이터베이스 백업과 복원

Supabase 무료 플랜에는 자동 백업이 없다. GitHub Actions의 **Database backup** 워크플로(`.github/workflows/db-backup.yml`)가
매일 새벽 운영 DB를 떠서 비공개 R2 버킷 `korea-univ-db-backup`에 올리고, 같은 덤프를 빈 DB에 되돌려 본다.

- 파일: `db/<UTC 시각>.tar.gz`. 버킷의 수명 주기 규칙이 30일 뒤 지운다.
- 덤프에는 관리자 이메일과 비밀번호 해시, 이용자가 보낸 글이 들어 있다. 이 저장소는 공개이므로 **커밋하거나 Actions 산출물로
  올리지 않는다.** 버킷에 공개 주소나 도메인을 연결하지 않는다.

## GitHub Secrets

Cloudflare 대시보드 **R2 → API 토큰 관리**에서 `korea-univ-db-backup` 버킷에만 **개체 읽기 및 쓰기** 권한이 있는 토큰을 만들어 등록한다.
영상 업로드용 토큰을 같이 쓰지 않는다. DB 접속 값은 `docs/database-migrations.md`의 것을 그대로 쓴다.

| 이름                          | 값                                                            |
| ----------------------------- | ------------------------------------------------------------- |
| `BACKUP_R2_ENDPOINT`          | `https://<계정 ID>.r2.cloudflarestorage.com` (버킷 이름 빼고) |
| `BACKUP_R2_ACCESS_KEY_ID`     | 토큰의 액세스 키 ID                                           |
| `BACKUP_R2_SECRET_ACCESS_KEY` | 토큰의 비밀 액세스 키                                         |

## 들어가지 않는 것

- **사진과 영상 파일.** Supabase Storage와 R2의 파일은 따로 복사해야 한다. DB에는 파일의 목록과 주소만 있다.
- Supabase 콘솔의 설정(Auth 설정, API 키)과 Vercel 환경변수.

## 복원

운영 DB에 바로 덮어쓰지 않는다. **빈** Supabase DB(새 프로젝트나 새로 설치한 서버)에 되돌린 뒤 앱의 접속 값을 바꾼다.

1. Cloudflare 대시보드에서 되돌릴 날의 파일을 받아 폴더에 푼다.
2. 저장소 루트에서 실행한다. `psql`이 필요하다. 전체가 한 트랜잭션이라 실패하면 아무것도 남지 않는다.

   ```bash
   RESTORE_VERBOSITY=default bash scripts/restore-db-backup.sh <푼 폴더> "<새 DB의 접속 URL>"
   ```

   `RESTORE_VERBOSITY=default`는 오류 내용을 모두 보여 준다. 행 내용이 찍힐 수 있어 공개되는 Actions에서는 쓰지 않는다.

3. 사진과 영상 파일을 옮긴다.

## 실패와 중단

- 실패하면 GitHub가 메일로 알린다. `Upload to private R2 bucket`까지 성공했으면 그날 덤프는 버킷에 있다.
- `Test restore`가 `42703`으로 실패하면 클라우드의 auth·storage 테이블이 CLI가 띄운 로컬 DB보다 앞선 것이다. 덤프가 깨진 것은
  아니지만, 그 상태가 이어지면 되돌릴 DB도 그만큼 새 버전이어야 한다.
- 공개 저장소에 60일 동안 활동이 없으면 GitHub가 예약 실행을 끈다. 개발을 멈춘 뒤에는 Actions에서 켜져 있는지 확인한다.
