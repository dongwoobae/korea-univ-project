# DB 자동 백업을 켠다

백업 워크플로는 `feat/db-backup` 브랜치에 있다. 덤프와 복원은 운영 DB로 시험했고 행 수가 모두 맞았다. **R2에 올리는 단계만
시험하지 못했다.** 병합하기 전에는 예약 실행이 돌지 않는다.

이미 해 둔 것: 비공개 버킷 `korea-univ-db-backup`(공개 주소 꺼짐, `db/` 아래 파일은 30일 뒤 삭제).

## 할 일

웹 화면만으로 끝낼 수 있다.

### 1. Cloudflare에서 R2 토큰 만들기

1. <https://dash.cloudflare.com>에서 버킷이 있는 계정으로 들어가 **R2 → API 토큰 관리(Manage API Tokens)** 를 연다.
2. 토큰을 새로 만든다.
   - 권한: **개체 읽기 및 쓰기(Object Read & Write)**
   - 대상: 특정 버킷만, `korea-univ-db-backup` 하나
3. 만든 뒤 나오는 세 값을 2번에서 쓴다. 비밀 액세스 키는 이때 한 번만 보인다.

### 2. GitHub에 시크릿 3개 등록하기

<https://github.com/dongwoobae/korea-univ-project/settings/secrets/actions>에서 **New repository secret**을 세 번 누른다.

| Name                          | Secret                                                             |
| ----------------------------- | ------------------------------------------------------------------ |
| `BACKUP_R2_ACCESS_KEY_ID`     | 액세스 키 ID                                                       |
| `BACKUP_R2_SECRET_ACCESS_KEY` | 비밀 액세스 키                                                     |
| `BACKUP_R2_ENDPOINT`          | `https://<계정 ID>.r2.cloudflarestorage.com` (뒤에 버킷 이름 없이) |

### 3. PR을 열고 병합하기

`feat/db-backup` → `main`. 시크릿보다 먼저 병합하면 매일 새벽 실패 메일이 온다.

### 4. 첫 백업 확인하기

1. **Actions → Database backup → Run workflow**를 누른다. 몇 분 걸린다.
2. 모든 단계가 초록인지 본다.
3. Cloudflare의 `korea-univ-db-backup` 버킷 `db/`에 `.tar.gz` 파일이 생겼는지 본다.
4. 다음 날 아침 예약 실행으로 파일이 하나 더 생겼는지 본다.
5. 다 되면 이 파일을 지운다. 운영 방법은 `docs/database-backup.md`에 있다.

## 막힌 이유

R2 토큰은 계정 주인이 대시보드에서 만들어야 한다.

## 트리거

없음. 바로 할 수 있다. 켜기 전까지 운영 DB에는 자동 백업이 없다.

## 착수 시 정할 것

- **사진과 영상 파일의 백업.** 이 백업은 DB만 담는다. 파일을 주 1회쯤 다른 곳에 복사할지, 학교 서버로 옮길 때 한 번에 옮길지 정한다.

## 출처

2026-12-22 — DB 백업 워크플로를 만들면서 남긴다.
