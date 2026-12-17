# ZOZNO Analytics

조준호의 네이버 블로그·뉴스·웹 문서 검색 결과에서 제목과 요약에 나타난 언급을 분석한다. 인터넷 전체 언급량이나 본문 전체를 대표하지 않는다.
[프로젝트 기획안과 단계별 체크리스트](docs/project-plan.md)

## 처음 실행

Python 3.12 이상과 uv를 사용한다. zozno 디렉터리에서 실행한다.

```bash
uv sync --locked
cp -n .env.example .env
uv run python main.py demo
uv run python -m unittest
```

한글 폰트가 다른 위치에 있다면 .env의 FONT_PATH를 수정한다. 예제는 data/demo에만 저장한다.

## 실제 수집

[NAVER API HUB](https://api.ncloud-docs.com/docs/naver-api-hub-overview)에서 블로그·뉴스·웹 문서를 같은 앱에 등록하고 .env에 NAVER_CLIENT_ID와 NAVER_CLIENT_SECRET을 입력한다. 채팅이나 Git에 키를 공유하지 않는다. 수집 전에 API 이용 조건과 저장·재배포 허용 범위를 확인한다.

```bash
uv run python main.py collect --pages 1
uv run python main.py analyze
```

**수집만 하려면 첫 번째 명령만 실행한다.** `collect`는 한글 폰트 없이 실행할 수 있다. 완료하면 블로그·뉴스·웹 문서별 건수(중복 포함)와 파일 경로가 표시된다. `data/naver/raw-*.csv`에서 제목(title), 요약(description), 링크(link), 게시일(published)을 확인한다. 게시일이 없으면 빈칸으로 둔다. 원본 JSON은 item 열에 보존한다.

`analyze`는 API를 호출하지 않고 저장된 전체 원본에 현재 필터를 다시 적용한다. 정제 테이블과 분석 결과는 이때 갱신된다.

 기본 5개 질의 × 3종 검색으로 최대 15회 요청한다(재시도 제외). 각 질의당 100건씩 최대 10페이지까지 설정할 수 있다. 재실행 시 원본은 누적된다. 요청 실패 시 해당 실행의 DB 변경은 취소되며 CSV는 불완전할 수 있다.

- search.toml에서 이름, 문맥, 별칭, 추가 질의, 제외어, 불용어를 관리한다. 별칭은 단독으로 통과한다. 그 외에는 이름과 문맥이 함께 있고 제외어가 없어야 한다. 공백과 대소문자를 무시한다. 동명이인은 규칙 기반이므로 표본 검수가 필요하다.
- data/naver/raw-*.csv 및 mentions.db의 raw 뷰에서 조회할 수 있도록 검색어, 정책, 수집 시각, 원본 JSON을 보존한다. 원본은 외부에 공개하지 않는다.
- documents에는 관련성 필터를 통과한 정규화 URL별 최신 수집 한 건을 저장한다. fingerprint는 제목과 요약의 SHA-256 해시이며 둘 중 하나라도 비면 후보 판정을 건너뛴다.
- keywords.csv와 cloud.png는 Kiwi 명사·외국어 빈도 상위 최대 50개를 사용한다. 키워드가 없으면 워드클라우드는 생성하지 않는다.
- monthly.csv와 monthly.png는 게시월(한국 시간) 기준이다. 날짜가 없는 웹 문서 등은 키워드 분석에만 포함한다.

## 다음 단계

실제 결과에서 동명이인 오분류와 검색 누락을 점검하고 공식·팬 콘텐츠 분류, TF-IDF와 감성 검증을 진행한다. 이후 YouTube와 SNS, 자동 수집, PostgreSQL, Next.js와 D3 대시보드로 확장한다.

## SQLite 저장소

프로젝트 폴더에서 `uv run python main.py init-db`를 실행하면 API 호출 없이 `data/naver/mentions.db`를 준비하고 무결성을 검사한다. 성공하면 경로와 `ok`가 표시된다. 별도 DB 서버는 필요 없다.

| 테이블 | 저장 내용 |
| --- | --- |
| collection_runs | 실행 시각, 수집 정책, 요청 페이지 수, 상태, 저장 건수, 실패 유형 |
| search_queries | 결과가 있는 검색 채널·검색어·정책 조합 |
| raw_documents | 실행과 검색 조건에 연결된 원본 JSON과 수집 시각 |
| documents | analyze가 갱신하는 중복 제거 결과와 원본 ID |

기존 DB는 처음 열 때 한 번 자동 전환된다. 전환 전에 DB를 닫고 파일을 복사해 두면 이전 버전으로 복구할 수 있다. 과거 실행은 구분할 수 없어 legacy 한 건으로 묶는다. 기존 정제 문서의 원본 ID는 다음 분석에서 채워진다. raw 뷰에서 검색어와 원본을 함께 조회할 수 있다. 수집 오류 시 해당 실행의 원본 저장을 취소하고 실패 이력을 남긴다.

SQLite Viewer에서 DB를 열거나 SQL 편집기에서 최근 실행을 확인할 수 있다.

```sql
SELECT id, started_at, status, row_count, error
FROM collection_runs ORDER BY id DESC LIMIT 10;
```

## 네이버 인증 진단

`uv run python main.py check-api`는 NAVER API HUB 방식(naverapihub.apigw.ntruss.com)으로 블로그·뉴스·웹 문서에 각각 한 번씩 검색 요청을 보낸다. DB와 CSV는 변경하지 않는다. 401 발생 시 같은 앱에서 발급된 ID와 Secret인지, 앱에 해당 검색 권한이 있는지, 발급처 가이드의 요청 주소와 헤더가 코드와 일치하는지 확인한다. 터미널에 이미 설정한 환경변수가 .env보다 우선한다. 인증키와 .env 파일은 공유하지 않는다.

## 수집 결과 화면

게시일 또는 수집일(한국 시간)을 기준으로 시작일과 종료일을 포함해 조회한다. 한쪽만 입력할 수도 있다. 게시일로 기간을 지정하면 게시일 미상 문서는 제외된다. 전체 기간 버튼은 날짜만 지운다. 기간 필터는 조회 화면의 집계에만 적용된다.

수집 후 `uv run python main.py view`를 실행하면 로컬 SQLite를 읽어 기본 브라우저에서 결과를 연다. 자동으로 열리지 않으면 `data/naver/results.html`을 직접 연다. 별도 서버나 Node.js 설치는 필요 없다.

기본 화면은 URL별 고유 문서를 표시한다. 채널과 검색어별로 필터링하고 제목·요약을 검색할 수 있다. 추가 수집 후에는 view를 다시 실행한다. HTML 파일에 수집 내용이 포함되므로 공유에 주의한다.

띄어 쓴 검색어 `조 준호 가수`는 신규 수집과 기존 데이터 조회·분석에서 제외한다. 붙여 쓴 `조준호 가수`는 유지한다. 제목과 요약에 준호와 2PM 또는 투피엠이 함께 있으면 조회 기본값과 분석에서 제외한다. ZOZNO 또는 좋아서하는밴드가 명시된 글은 이 규칙에서 예외로 둔다. 기존 원본은 유지하며 화면에서 ‘2PM 준호 후보 포함’을 선택하면 다시 볼 수 있다.

### 중복 확인

`uv run python main.py view`로 기존 DB에서 화면을 다시 만든다. 수집 원본은 그대로 유지된다. 채널 카드와 검색어 목록은 중복을 포함한 수집 건수를 표시하며, 선택한 조건 안에서 아래 수치를 다시 계산한다.

- **고유 문서**는 정규화 URL별로 마지막에 저장한 한 건이다. URL이 없는 행은 개별 표시하고 분석에서는 제외한다.
- **전체 수집**은 대표 문서와 반복 수집 행을 모두 포함한다.
- **URL 중복**은 대표 문서를 뺀 나머지 행이다. 네이버 블로그 모바일·PC·PostView 게시물 주소를 통합하고 추적 매개변수와 앵커를 제거한다.
- **내용 중복 후보**는 주소가 다른 대표 문서끼리 제목과 요약이 모두 일치한 경우다. 공백, 문장부호, 대소문자 차이를 무시한다. 그룹의 모든 문서를 표시하며 분석에도 각각 포함한다. 본문 유사도는 평가하지 않는다.

카드 하단을 펼치면 같은 주소의 검색어·수집 시각과 내용이 일치하는 다른 원문 링크를 볼 수 있다. 기존 분석 결과는 `uv run python main.py analyze`로 다시 계산한다. 이때 SQLite 스키마가 버전 2로 자동 전환된다.

## Next.js 로컬 조회 화면

Node.js 22 또는 24와 기존 Python 환경(프로젝트 루트에서 `uv sync`)이 필요하다. 이미 수집한 데이터는 그대로 사용한다.

```bash
cd frontend
npm ci
npm run dev
```

http://127.0.0.1:3000 에 접속한다. 이후에는 frontend에서 npm run dev만 실행한다. 새로고침할 때마다 서버가 Python 조회 화면을 다시 생성해 표시한다. 로컬 SQLite 원본이 포함되므로 외부에 공개하지 않는다. 종료하려면 Ctrl+C를 누른다.
