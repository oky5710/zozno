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

수집 후 아래 Next.js 로컬 조회 화면을 실행한다. `uv run python main.py view`는 JSON을 갱신하고 실행 중인 로컬 서버를 브라우저에서 연다.

언급량 분석의 고유 문서 탭은 URL별 대표 문서를 표시한다. 채널과 검색어별로 필터링하고 제목·요약을 검색할 수 있다. 추가 수집 후에는 페이지를 새로고침한다.

띄어 쓴 검색어 `조 준호 가수`는 신규 수집과 기존 데이터 조회·분석에서 제외한다. 붙여 쓴 `조준호 가수`는 유지한다. 제목과 요약에 준호와 2PM 또는 투피엠이 함께 있으면 조회와 분석에서 제외한다. ZOZNO 또는 좋아서하는밴드가 명시된 글은 이 규칙에서 예외로 둔다. 기존 원본은 유지한다.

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
uv run python main.py snapshot
cd frontend
npm ci
npm run dev
```

http://127.0.0.1:3000 에 접속한다. 이후에는 frontend에서 npm run dev만 실행한다. Python이 SQLite에서 분석한 결과를 `data/naver/dashboard.json`과 `data/naver/lyrics.json`으로 저장한다. Next.js 서버는 요청마다 해당 JSON을 읽고 React 컴포넌트로 표시한다. 데이터 갱신에는 프론트엔드 재빌드가 필요 없다. JSON에는 수집 문서의 제목과 요약이 포함되므로 공개 범위에 주의한다. 종료하려면 Ctrl+C를 누른다.

### 월별·일별·연도별 언급량

현재 필터에 맞는 결과에서 URL마다 게시일이 있는 최신 수집 건을 골라 선택한 단위로 센다. 수집일 필터를 써도 가로축은 게시일 기준이다. 목록의 중복 보기 모드와 무관하게 고유 문서 기준이며, 게시일 미상은 별도 표시한다. 화살표로 12개월, 14일 또는 10년씩 이동한다. 일별 공연 표시는 날짜가 명확한 기록만 포함한다. 0건은 해당 기간에 수집된 표본에서 게시물을 찾지 못했다는 뜻이다.

### 공연 일정과 기간별 문서 보기

막대를 누르면 차트는 유지되고 연관 키워드와 언급량 분석 목록은 선택 기간에 게시된 고유 문서로 좁혀진다. 같은 막대를 다시 누르면 선택이 해제된다. 상단의 전체 기간 버튼은 날짜 필터도 함께 초기화한다. 주황색 숫자는 해당 기간에 시작하는 전체 활동 기록 수다. 누르면 일시·활동명·장소와 출처가 열린다. 일정은 네이버 검색 필터와 독립적이다.

[공연 일정 표](docs/events.csv)는 [공식 공연 페이지](https://zozno.kr/live), [5seats](https://zozno.kr/archive/5seats), [서점 투어](https://zozno.kr/archive/sofa)의 고정 자료다. 340건 중 282건을 공연으로 분류했다. 차트와 일정 표에 예정 공연과 방송·영상·강연 등을 기본으로 포함한다. 회차별 장소가 없는 5seats는 시리즈 소개 기준으로 표시했다. 원문에 없는 시각은 생략하고 추정일과 기간은 그대로 두었다. 기간은 시작 월에 한 번만 센다.

Python이 CSV에서 일정을 읽어 JSON에 포함한다. SQLite에도 복사하려면 프로젝트 루트에서 `uv run python main.py init-db`를 실행하면 된다. live_events 테이블을 추가하며 네이버 원본은 유지한다.

## 키워드와 곡별 반응

메인에서 연관 키워드를 확인하고 사이드바의 **곡별 반응**(`/songs`)에서 곡별 언급 문서와 유튜브 조회수를 확인한다. 곡별 반응은 전체 기간을 사용하며 다른 페이지의 기간·채널·검색 조건을 이어받지 않는다.

Next.js 화면을 새로고침하거나 프로젝트 루트에서 `uv run python main.py view`를 실행한다. 웹 메인의 채널별 수집 건수 카드를 누르면 해당 채널의 전체 수집 탭이 열린다. 막대를 선택하고 메뉴의 **언급량 분석**(`/mentions`)을 누르면 선택한 기간과 채널이 유지된다. 고유 문서, 전체 수집, URL 중복, 내용 중복 후보는 이 페이지에서 확인한다. 왼쪽 메뉴(모바일에서는 상단)의 **가사 분석**을 누르면 별도 페이지 `/lyrics`가 열린다.

### 화면 갱신

- Docker 수집기 시작 시와 개별 수집 성공 후 Python이 문서별 키워드와 곡 정보를 미리 계산해 저장한다. 일일 작업은 플랫폼별 수집을 마친 뒤 한 번만 화면을 만든다. 일부 수집이 실패해도 저장된 데이터까지 반영한다.
- 페이지 요청 시 Python이나 SQLite를 실행하지 않는다. 브라우저는 저장된 문서별 결과를 현재 필터에 맞춰 집계하고 차트를 그린다.
- 기존 DB로 처음 화면을 만들거나 검색 조건과 가사 통계를 변경한 뒤에는 `uv run python main.py snapshot`을 실행한다. Docker에서는 `docker compose exec collector .venv/bin/python main.py snapshot`을 사용한다. 외부 API를 호출하지 않는다.
- 각 파일은 작성이 끝나면 교체한다. 분석에 실패하면 직전 결과가 남는다. 초기 파일이 없을 때는 JSON 생성 방법을 화면에 표시한다.

- 기간·채널·검색어·선택한 막대에 해당하는 문서 중 관련성 규칙을 통과한 URL별 한 건을 사용한다. 중복 확인 모드는 분석에 영향을 주지 않는다.
- 두 글자 이상 명사와 외국어에서 검색 대상 이름과 불용어를 빼고 상위 50개를 표시한다. search.toml의 dictionary와 stop으로 조정한다. 횟수는 반복을 포함하며 문서 수는 같은 글에서 한 번만 센다. 선택한 지표가 워드클라우드의 크기를 결정한다.
- [공식 전곡 듣기](https://zozno.kr/music) 12곡의 곡명이 제목·요약에 나타난 문서를 센다. 일반명사와 동명곡은 오탐이 가능하고 요약에 없는 언급은 누락된다. 건수를 눌러 표본을 확인한다.
- 선택 사항으로 Google Cloud에서 YouTube Data API v3를 활성화하고 프로젝트 루트 .env에 YOUTUBE_API_KEY를 추가한다. `uv run python main.py youtube-views` 후 새로고침한다. 등록된 영상별 공개 누적 조회수를 data/naver/video-views.json에 저장한다. 기간별 재생수나 전체 스트리밍 수가 아니며, 조회되지 않은 값은 비워 둔다.
- `uv run python main.py analyze`는 화면 필터와 별개로 전체 분석 대상의 keywords.csv, songs.csv, cloud.png 및 월별 결과를 data/naver에 저장한다. macOS에서는 설정한 폰트가 없으면 시스템 한글 폰트를 찾는다.

## 가사 속 단어

기본 범위는 벅스 작사란에서 [조준호(ZOZNO)](https://music.bugs.co.kr/artist/80059341)로 연결되는 19곡이다. 단독작사 18곡과 공동작사 1곡으로 나눠 볼 수 있다. 공동작사곡은 작사가별 구절 구분이 없어 가사 전체를 센다. 확인된 표본이며 전체 작품 목록은 아니다.

- 기존 공식 목록 12곡 중 11곡을 포함했다. ko.yo 작사인 Oasis는 기존 목록에서만 조회한다.
- 좋아서하는밴드의 신문배달, 유통기한, 딸꾹질, 도도, 여행의 시작, 옥탑방에서, 취해나 보겠어요와 공동작사곡 우린 함께 할 거야를 추가했다. 중복 버전은 한 번만 세며 내레이션 없는 버전을 우선했다.

Kiwi로 형태소를 분석하고 ‘라라라’처럼 라가 세 번 이상 반복되는 구음은 제거한다. 화면에서 곡과 품사를 선택하고 단어를 눌러 곡별 횟수와 벅스 출처를 확인한다. 가사에 적힌 후렴 반복과 한 글자 단어를 포함한다. 명사(NNG·NNP), 동사(VV), 형용사(VA), 외국어(SL)를 세며 동사·형용사는 기본형으로 합친다. 조사, 어미, 대명사 등은 제외한다. 자동 분석이라 동음이의어나 구어체가 잘못 분류될 수 있다.

저장소에는 원문 없이 곡 정보와 작사 구분은 lyrics-tracks.json에, 집계 결과는 lyrics-stats.json에 저장한다. 집계 갱신이 필요하면 사용 권한이 있는 가사를 data/lyrics/트랙ID.txt에 UTF-8로 준비한 뒤 `uv run python lyrics.py`를 실행한다.

## Instagram 언급량

루트 .env에 Facebook 사용자 토큰을 INSTAGRAM_ACCESS_TOKEN으로, 연결된 Instagram 프로페셔널 계정 ID를 INSTAGRAM_USER_ID로 저장한다. 토큰이 노출됐다면 기존 권한을 취소하고 새 토큰으로 교체한다.

```sh
uv run python main.py instagram --pages 2
uv run python main.py view
```

Next.js를 사용 중이면 수집 후 새로고침한다. 기본 태그는 search.toml의 [instagram] tags에서 바꾼다. 한 번만 다른 태그를 수집하려면 `uv run python main.py instagram --tags zozno 좋아밴`처럼 입력한다. Graph API v27.0에서 태그별 recent_media와 top_media를 각각 최대 --pages 페이지까지 요청한다. 기본은 1페이지다. 빈 응답은 0건으로 처리한다. 중간 실패 시 앞서 완료한 태그는 유지한다. 자동 실행은 아래 macOS 예약 설정을 사용한다.

- data/naver/mentions.db 안의 ig_posts에는 게시물 ID별 최신 정보, ig_matches에는 발견한 태그와 조회 경로를 저장한다. 수집일은 마지막으로 관측한 날짜이며 게시일은 한국 시간 기준이다. 인기·최신 표본이라 과거 전체 언급량을 나타내지 않는다.
- 인스타그램 채널을 누르면 조건 편집기가 열린다. 쉼표로 나눈 단어를 한 줄 안에서 AND 또는 OR로 연결한다. 포함 줄끼리도 AND 또는 OR를 선택한다. 포함 줄이 비면 모두 허용하고, 제외 줄은 하나라도 충족하면 제외한다. 예를 들어 포함 AND ‘조준호, 공연’과 포함 OR ‘zozno, 좋아밴’을 OR로 묶고 제외 OR ‘유도, 조준현’을 추가할 수 있다.
- 캡션과 수집 태그에서 공백·대소문자를 무시한 부분 일치로 검사한다. 조건 변경은 저장된 Instagram 표본에만 적용한다. 새 태그 수집은 위 명령을 사용한다. 조건 일치 건수는 기간 및 일반 검색 필터 적용 전이다.
- ‘조건 적용’은 현재 화면에, ‘적용 후 기본값 저장’은 현재 브라우저에 반영한다. ‘프로젝트 기본값 복원’은 search.toml의 join과 rules로 저장값을 덮어쓴다. 일반 초기화는 Instagram 규칙을 유지한다. 기존 analyze 명령의 CSV는 네이버 전용이다.

Explorer에서 성공하지만 수집 중 Meta 오류 190이 발생하면 터미널에서
`uv run python main.py instagram --tags zozno --prompt-token`을 실행한다.
Explorer의 Facebook 사용자 토큰을 숨김 입력하면 현재 설정과 같은지 표시하고 이번 수집에만 사용한다.
.env는 변경하지 않는다. 오류에는 실패한 API 단계와 하위 코드가 표시된다. 토큰은 채팅이나 명령줄 인수로 공유하지 않는다.

## 유튜브 곡별 조회수

프로젝트 루트에서 처음 수집하거나 새 영상을 찾을 때는 `uv run python main.py youtube-search`, 이미 찾은 영상의 조회수만 갱신할 때는 `uv run python main.py youtube-views`를 실행한다. 새로고침 후 **곡별 반응**에서 확인한다.

- 12곡의 한글 곡명에 조준호·좋아서하는밴드·ZOZNO를 각각 조합하고 영문 곡명은 ZOZNO와 검색한다. 기본 검색은 최대 48회, 각 50개 결과다. `--pages`를 늘리면 API 할당량을 추가 사용한다.
- 검색 영상은 제목에서 한 곡만 식별되고 제목·채널명에 아티스트 단서가 있거나 @Zozno 채널인 경우 포함한다. 동명이인 후보를 걸러도 오분류와 누락이 가능하다. Oasis와 오아시스는 같은 곡이다.
- 홈페이지 연결 영상과 @Zozno 채널은 공식으로 분류한다. 기타 채널에는 비공식·출처 미확인 영상이 포함된다. 제목 등을 기준으로 음원·뮤직비디오·라이브·직캠·커버·기타를 추정한다.
- 조회수는 확인된 영상 ID별로 한 번만 합산한다. 곡명을 눌러 영상별 조회수와 기록을 확인하고 제외·복원할 수 있다. 제외 설정은 해당 브라우저에 저장하며 터미널 집계에는 적용되지 않는다.
- 수집 시각별 기록은 data/naver/video-views.json에 유지한다. 현재 합산한 영상의 직전 기록이 모두 있을 때 증감을 표시한다. 수집 전 기록은 복원할 수 없다. 검색 표본이므로 전체 유튜브 재생량을 의미하지 않는다.

## Mac에서 매일 자동 수집

프로젝트 폴더에서 아래 명령으로 사용자 launchd 예약을 등록한다. 재등록하면 시간이 변경된다.

```bash
uv run python daily.py install --time 09:00
uv run python daily.py run
uv run python daily.py status
```

- Mac 현지 시간 기준 네이버와 Instagram 각 2페이지, YouTube 기존 영상 조회수를 매일 갱신한다. 최초 실행과 매주 월요일에는 관련 영상 검색도 수행한다. 예약은 설치 후 다음 지정 시각부터 실행되며 run은 오늘 분을 즉시 실행한다.
- API 키는 기존 .env에 둔다. 터미널과 Next.js는 꺼도 된다. 사용자가 로그인한 상태여야 하며 잠자기 중 놓친 예약은 깨울 때 실행될 수 있다. 전원 종료 또는 로그아웃 시 누락될 수 있다.
- 예약 로그는 data/daily/daily.log에 남는다. 같은 날 run을 다시 실행하면 성공한 작업은 건너뛴다. 수동 run 결과는 터미널에 표시된다. 플랫폼 하나가 실패해도 나머지는 진행된다. Instagram 토큰 만료 시 교체 후 run을 실행한다.
- 브라우저를 새로고침하면 갱신된 데이터를 볼 수 있다. 예약 해제는 `uv run python daily.py remove`로 한다. 다른 Mac에는 자동으로 설치되지 않는다.

## Docker Compose로 개인용 배포

Docker Desktop 또는 Linux의 Docker Engine과 Compose v2를 사용한다. 프로젝트 루트에 기존 .env와 data 폴더를 둔다. 다른 서버로 옮길 때는 수집을 멈춘 뒤 data 전체를 백업·복사하고 .env는 별도로 안전하게 전달한다. 클론만 하면 두 항목 모두 빠진다.

```bash
mkdir -p data/naver
docker compose up -d --build
docker compose ps
docker compose logs --tail 30 collector
```

- http://127.0.0.1:3000 에 접속한다. 기존 개발 서버를 종료하거나 .env에 ZOZNO_PORT=3100을 지정한다. Linux에서 data 쓰기 권한 오류가 나면 소유자의 숫자 UID와 GID를 각각 ZOZNO_UID, ZOZNO_GID로 .env에 지정한다. 기본값은 둘 다 1000이다.
- web은 읽기 전용으로 결과를 조회하고 collector만 .env의 키를 받는다. 키나 수집 자료는 이미지에 포함하지 않는다. .env 변경은 `docker compose up -d --force-recreate collector`로 적용한다. SQLite를 쓰므로 한 서버에서 수집기는 하나만 운영한다.
- 매일 한국 시간 09:00에 실행한다. 09시 이후 시작하면 당일 미완료 작업을 실행한다. 즉시 실행 또는 실패 재시도는 `docker compose exec collector .venv/bin/python daily.py run`을 사용한다. Mac 예약을 이미 설치했다면 `uv run python daily.py remove`로 중복 예약을 해제한다. 예약에는 전원이 켜진 호스트와 실행 중인 Docker가 필요하다.
- 소스·search.toml 변경 후에는 `docker compose up -d --build --force-recreate`를 실행한다. 종료는 `docker compose down`이며 호스트의 data는 유지된다.
- 로그인 기능이 없어 포트를 외부로 공개하지 않는다. 원격 서버에서는 내 컴퓨터에서 `ssh -N -L 3100:127.0.0.1:3000 사용자@서버주소`로 터널을 연 후 http://127.0.0.1:3100 에 접속한다.
