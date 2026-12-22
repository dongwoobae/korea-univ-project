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

## 학교 서버로 옮기면

이관은 2026-12-22 현재 학교와 협의하기 전이다. DB가 학교 내부로 들어가면 GitHub Actions가 접속하지 못할 수 있으므로, 백업을
**서버의 예약 작업(cron)** 으로 바꾼다. 앱 프로세스 안에는 넣지 않는다. 앱이 멈추면 백업도 멈추고, 앱에 DB 비밀번호와 백업
저장소의 키까지 주게 된다.

1. 이관 직전에 **Database backup**을 수동 실행해 마지막 덤프를 뜨고, 위 "복원" 절차로 새 DB에 되돌린다.
2. 서버의 cron이 매일 `scripts/dump-db-backup.sh`를 돌리게 한다. 접속 URL은 `SUPABASE_MIGRATION_DB_URL`로 받는다.
   `scripts/build-supabase-db-url.sh`는 클라우드 주소만 받으므로 쓰지 않는다.
3. 덤프를 **다른 장비**에 복사한다. 같은 서버에만 두면 디스크가 고장 날 때 함께 잃는다. 오래된 덤프를 지우는 규칙도 둔다.
4. 사진과 영상 파일도 매일 같이 복사한다. 이때부터는 학교 서버의 파일이 원본이다.
5. 실패를 알릴 방법을 정한다. cron은 GitHub처럼 메일을 보내 주지 않는다.
6. `scripts/restore-db-backup.sh`로 빈 DB에 되돌려 보는 시험을 정기적으로 한다.
7. 새 백업과 복원을 확인한 뒤 이 워크플로와 `BACKUP_R2_*` 시크릿, R2 토큰, `korea-univ-db-backup` 버킷을 지우고 이 문서를 고친다.
