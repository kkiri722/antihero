# anti-hero 피벗 기획서: 온라인 창작물 장례식장 & 염라대왕(404 고양이) 지옥 배정소

* **문서 목적**: `anti-hero` 6주 피벗 MVP 개발 착수 및 Google Antigravity(`agy`) 코딩 핸드오프 기준서
* **기준 서비스**: `https://anti-hero.onrender.com/`
* **핵심 컨셉**: 완성하지 못했거나, 버려졌거나, 아무도 안 봐주는 창작물(사이드 프로젝트·레포·웹사이트·아이디어)을 30초 저승 심판 컷신으로 애도하고 지옥 방에 안치하는 **온라인 창작물 장례식장**
* **개발 제약**: 1인 개발 · 6주 MVP · 인프라 비용 0원(무료 티어) · 로그인/설치 0개 · 기존 비주얼 자산 최대 재활용

---

## 1. 프로젝트 개요 & 방향 전환

### 1.1 왜 피벗하는가

기존 `anti-hero`는 하드코어 보안 QA / 취약점 스캐너 / MCP 연동이라는 진입장벽이 높은 방향을 가리키고 있었다. 이는 일반 창작자·인디 개발자가 재미로 써보기엔 무겁고, 보안 전문성·신뢰도 요구치가 높아 1인 운영으로 지속하기 어렵다.

이번 피벗은 정체성을 \*\*"온라인 창작물 장례식장 & 염라대왕(404 고양이) 지옥 배정소"\*\*로 재정의한다.

* **전환 전 (AS-IS)**: "당신의 사이트 보안 결함을 지적하는 엄격한 QA/스캐너 도구"
* **전환 후 (TO-BE)**: "당신이 애써 만들다 묻어둔 창작물을 대신 울어주고 웃으며 성불·배정해 주는 404 고양이 염라대왕"

### 1.2 유지하는 브랜드 자산 & 톤앤매너

* **마스코트**: 기존 검은 고양이 저승사자 / 404 부적 캐릭터 유지 (염라대왕/판관 역할)
* **비주얼 무드**: 다크 배경 + 앰버(호박색) / 레드(인주색) 포인트 컬러 유지
* **기본 입력 폼**: 기존 URL / GitHub 레포 URL 입력 흐름 유지 (+ 한 줄 창작물/아이디어 입력 확장)
* **보이스 & 톤**:
  * 오싹하지만 귀엽고 웃긴 **저승 블랙코미디**
  * 평가하거나 가르치려 들지 않는 **오만함 0%의 공감**
  * 무거운 보안 지식 없이 누구나 30초 만에 이해하고 즐길 수 있는 **낮은 진입장벽**
  * 다른 사람이 없어도 혼자서 100% 완결되는 **솔로 30초 심판 경험** + 가볍게 들러 공감 흔적만 남기는 **공유 지옥 갤러리**

---

## 2. 핵심 영감 공식 (`산사` & `꼬리별` 반영)

온라인 사찰 `산사`와 추모 서비스 `꼬리별`에서 확인된 저피로·고공감 소셜 공식을 제품 원칙으로 고정한다.

| 원칙 | 구현 방식 | 배제할 것 |
| --- | --- | --- |
| **조용한 동석** | 실시간 접속자 수(`지금 지옥에 N명 배회 중`)와 국화 헌화 토스트만 조용히 표시 | 채팅, 댓글창, 팔로우, DM, 복잡한 관계망 |
| **로그인·설치 0개, 1클릭 진입** | 접속 즉시 랜덤 저승 방문객 칭호 부여(예: `떠도는 커밋꾼`, `지나가는 404 망령`), 바로 입관 또는 지옥 구경 진입 | 회원가입, 소셜 로그인, 앱 설치, 온보딩 튜토리얼 |
| **공간당 의례 1\~2개** | 심판장: **길게 눌러 부적 도장 찍기** / 갤러리: **국화 1송이 놓기 · 404 부적 붙이기** | 좋아요·북마크·공유·리액션 이모지 등 다중 버튼 남발 |
| **애도·공감 포인트** | 실패한 사이드 프로젝트를 "버린 쓰레기"가 아니라 \*\*"한때 진심이었던 망령"\*\*으로 존중하는 유언·판결문 문구 | 조롱, 점수 줄세우기, 냉소적 평가 멘트 |

---

## 3. 30초 인터랙티브 장례식/심판 루프

전체 제품 비중은 \*\*게임 맛(심판 컷신 & 의례) 30% + 웹 갤러리(구경 & 애도) 70%\*\*로 설계한다. 모바일 세로 화면에서도 엄지 하나로 끝까지 진행되어야 한다.

### Step 1. 입관 (0\~5초)

* **입력 유형 선택 (탭 또는 자동 판별)**:
  1. `배포 URL` (예: `https://my-side-project.vercel.app`)
  2. `GitHub URL` (예: `https://github.com/user/repo`)
  3. `아이디어/창작물 한 줄` (비개발자·미배포 창작물용, URL 없이 진입 가능)
* **선택 입력**:
  * `고인(작품) 이름` (미입력 시 URL/레포명 또는 첫 구절로 자동 채움)
  * `한 줄 유언` (최대 80자, 예: *"디자인만 다 하고 백엔드는 내일 하려 했습니다"*)
  * `지옥 방 안치 동의` 체크박스 (기본 체크, 해제 시 갤러리 공개 없이 공유 카드만 발급)
* **CTA 버튼**: `입관하고 심판받기`

### Step 2. 20\~30초 저승 심판 컷신 (5\~30초)

컷신 중 백엔드 분석을 병렬 호출해 실제 대기 시간을 연출 속에 녹인다. 분석이 먼저 끝나도 최소 12\~15초의 호흡은 유지하되, `스킵(결과 바로 보기)` 작은 텍스트 버튼을 우측 상단에 두어 재방문자 피로를 줄인다.

| 구간 | 연출 / 인터랙션 | 사운드 (기본 음소거 토글 포함) | 기술 동작 |
| --- | --- | --- | --- |
| **도입 (0\~4초)** | 화면 암전, 안개 페이드인, 404 고양이 염라대왕 등장 | 빗소리 + 낮은 징 울림 | 입력 검증 및 `/api/judge` 비동기 요청 시작 |
| **스캔 (4\~12초)** | 저승 명부 두루마리가 펼쳐지며 GitHub API/URL 점검 항목이 1줄씩 타이핑 출력 (예: *마지막 숨결(커밋) 확인 중...*, *생존 신호(HTTP 응답) 측정 중...*) | 목탁 규칙 타격 (틱-틱) | 실제 응답 수신, 실패 시 타임아웃/폴백 판정 |
| **심문 (12\~18초)** | 404 고양이의 1줄 심문: **"아직도 미련이 남았나?"** 선택지 2개 제공 (`아직 못 놓겠다` vs `이제 보내주겠다`) | 빗소리 잔잔하게 감쇠 | **지박령 톤** vs **성불 톤** 분기 플래그 저장 |
| **의례 (18\~24초)** | 화면 중앙 **붉은 인주 부적 도장**을 1.2초간 길게 누르기 (모바일 햅틱 `navigator.vibrate` 지원 시 진동) | 묵직한 도장 찍기 + 징 | 게이지 100% 도달 시 컷신 피날레 트리거 |
| **선고 (24\~30초)** | 부적 섬광과 함께 최종 배정 지옥명 & 판결문 2\~3줄 공개 | 짧은 목탁 + 종소리 | 결과 상태 확정, 공유 카드 렌더링 준비 |

* **분기에 따른 톤 변화**:
  * `아직 못 놓겠다 (지박령 톤)`: *"그렇군. 언젠가 다시 숨을 불어넣을 날까지, 이 방에서 잠깐 쉬고 있거라."* (다크 레드 액센트, 미련 부적 문구)
  * `이제 보내주겠다 (성불 톤)`: *"충분히 애썼다. 이젠 무거운 탭을 닫고 편히 쉬어라."* (앰버 골드 액센트, 해탈 부적 문구)

### Step 3. 판결문 / 404 부적 공유 카드 PNG + 안치

* **공유 카드 PNG (1클릭 저장 & SNS 공유)**:
  * 비율: `1080 × 1350` (인스타 피드/스레드 최적 4:5) 또는 `1080 × 1080` 선택 가능(MVP는 4:5 단일 규격 권장)
  * 포함 요소: 404 고양이 일러스트, 배정된 지옥 인장, 작품명, 1줄 유언, 염라대왕 판결문 2줄, 성불/지박령 배지, `anti-hero` 워터마크
  * 동작: `이미지 저장`(다운로드), `링크 복사`(Web Share API 지원 시 네이티브 공유 시트)
* **지옥 방 자동 안치**:
  * 입관 시 안치에 동의한 경우 Supabase `graves` 테이블에 저장하고 고유 상세 URL(`/grave/:slug`) 생성
  * 즉시 해당 지옥 방 구경 버튼(`내가 떨어진 지옥 둘러보기`) 노출

### Step 4. 지옥 구경 갤러리

* **전 지옥 자유 열람**: 극락(성불) 통과자를 포함한 모든 방문객이 6개 구역을 모두 둘러볼 수 있다.
* **UI 구조**: 상단 지옥 필터 탭(전체 / 나태 / 404 무간 / 무명 / 거울 / 독방 / 극락) + 우측 상단 조용한 접속자 배지(`지금 N명 배회 중`) + 묘비/부적 카드 그리드
* **카드 당 노출 정보**: 작품명, 배정 지옥 배지, 한 줄 유언(또는 요약), 국화 수, 부적 수, 등록 상대 시간(예: `3시간 전`)
* **허용되는 의례 (딱 2개)**:
  * `국화 1송이 놓기` (꽃 아이콘 탭 → 즉시 +1 낙관적 업데이트 + 조용한 토스트)
  * `404 부적 붙이기` (부적 아이콘 탭 → 즉시 +1 낙관적 업데이트)
* **방명록·댓글 없음**: 텍스트 입력 기반 상호작용을 아예 제거해 모더레이션 부담과 소셜 피로를 동시에 없앤다.

---

## 4. 지옥 분류 체계 (MVP 6종)

> **원칙**: 초반에는 **러프하고 명확한 자동 판정 규칙**으로 빠르게 출시한다. 완벽한 정량 분석보다 "읽었을 때 무릎을 치고 웃게 되는 납득감"이 우선이다. 추후 운영 데이터를 보며 임계값과 지옥을 확장한다.

### 4.1 지옥 목록 & 러프한 자동 판정 규칙

| 우선순위 | 지옥명 | 핵심 콘셉트 | 러프한 자동 판정 규칙 (MVP) | 대표 판결 톤(예시) |
| --- | --- | --- | --- | --- |
| 1 | **404 무간지옥** | 세상에서 사라진 링크 | 배포 URL HTTP 상태 코드 `4xx`/`5xx`, DNS 오류, 연결 실패 또는 타임아웃(5초 초과) | *"문은 있었으나 여는 이가 없고, 이제는 문짝조차 사라졌도다."* |
| 2 | **나태지옥** | 방치된 레포와 미뤄둔 커밋 | GitHub API 기준 마지막 커밋일이 **90일(3개월) 이상** 경과 | *"‘주말에 마저 해야지’라는 말이 가장 오래된 유언이었다."* |
| 3 | **무명지옥(백지)** | 설명 없이 떠도는 창작물 | GitHub `README.md` 미존재 또는 본문 **100자 미만**(공백·제목만 있는 부실 상태) | *"이름은 남겼으나 무슨 뜻으로 태어났는지 아무도 모른다."* |
| 4 | **거울지옥** | AI 티가 너무 진한 복제품 | **기존 `anti-hero` AI 티 체크 로직 재활용**: 과한 보라/네온 그라데이션, 뻔한 AI 홍보 문구(예: 혁신/올인원/차세대 등 반복 패턴), 템플릿 흔적 임계치 초과 | *"수많은 거울 속에 네 얼굴이 있으나, 진짜 네 목소리는 어디 있느냐."* |
| 5 | **독방지옥** | 혼자만 열심히 쌓아 올린 고독 | GitHub 기준 `stargazers_count === 0` (또는 외부 반응·포크·이슈 모두 0) **AND** 커밋 수 `>= 5` | *"아무도 박수치지 않는 방에서 혼자 벽돌을 쌓은 죄, 아니… 공로다."* |
| 6 | **극락(성불)** | 모든 시련을 버틴 기적 | 위 1\~5번 지옥 조건에 **하나도 해당하지 않음** | *"놀랍구나. 이승에서 끝까지 숨을 붙인 자, 지옥을 구경할 자격을 주노라."* |

### 4.2 우선순위 및 예외(Tie-break) 규칙

1. **복수 조건 동시 충족 시**: 위 표의 **우선순위 번호(1 → 5)가 낮은 지옥**을 대표 배정 지옥으로 삼고, 나머지 해당 조건은 판결문 하단 `추가 죄목 태그`로 1\~2개만 가볍게 표시한다.
   * 예: 6개월 방치 + 스타 0 + README 없음 → 대표 배정: **나태지옥**, 추가 태그: `#무명`, `#독방`
2. **아이디어/창작물 한 줄 입력 (URL 없음)**:
   * 외부 API 스캔이 불가능하므로 기본 `스캔` 연출은 텍스트 길이·키워드 기반 경량 휴리스틱으로 처리하고, 아래 기준을 적용한다.
   * 빈약한 한 줄(15자 미만) → **무명지옥(백지)**
   * *"언젠가"*, *"만들려고"*, *"미뤄둔"*, *"하다 만"* 등 방치 키워드 포함 → **나태지옥**
   * AI/프롬프트/자동화/복붙 등 키워드 포함 → **거울지옥**
   * 그 외 → 심문 선택지 및 텍스트 해시 기반으로 **독방지옥** 또는 **404 무간지옥**에 고르게 배정
3. **GitHub API Rate Limit / 비공개 레포 / URL 차단 시 폴백**:
   * 에러 화면으로 튕기지 않고 *"저승 장부에 접근이 막혔다"* 연출과 함께 **404 무간지옥**(접근 불가) 또는 **무명지옥**(정보 미상)으로 자연스럽게 귀결한다.
4. **확장 여지 (Post-MVP 지옥 후보)**:
   * `무한로딩지옥`(TTFB/응답 지연 3초+), `과몰입지옥`(커밋 500+인데 배포 URL 없음), `도메인만료지옥`(WHOIS/SSL 만료 임박)

---

## 5. 기존 `anti-hero` 자산 재활용 vs. 제거/보류

### 5.1 재활용 / 제거 / 보류 매트릭스

| 구분 | 항목 | 처리 계획 |
| --- | --- | --- |
| **재활용** | 로고 & 404 검은 고양이 저승사자 일러스트 | 염라대왕·판관 메인 캐릭터로 그대로 승격 |
| **재활용** | 다크 배경 + 앰버/레드 UI 컬러 토큰 | 저승 명부·인주 부적 콘셉트와 일치하므로 유지 |
| **재활용** | 기존 URL / GitHub 입력 폼 | Step 1 입관 폼으로 확장(탭/유언 필드만 추가) |
| **재활용** | 기존 AI 티 점검 로직 | **거울지옥** 자동 판정 엔진으로 직결 재활용 |
| **재활용** | 공유 이미지 생성/저장 로직 | Step 3 판결문 / 404 부적 PNG 카드 템플릿으로 교체 |
| **제거** | 과한 보안/취약점 스캐너 간판 및 문구 | 전면 제거하고 "온라인 창작물 장례식장" 카피로 교체 |
| **보류** | MCP 서버 연동 | MVP 범위 제외. 추후 별도 실험 기능(옵션)으로 백로그 보관 |
| **보류** | 로그인·계정·대시보드·히스토리 관리 | "로그인 0개" 원칙을 위해 MVP에서 완전히 배제 |

### 5.2 알려진 기존 버그 수정 체크리스트 (Week 1 선행 필수)

`agy` 리팩토링 시 가장 먼저 정리하고 테스트로 잠가야 하는 기존 결함 목록이다.

* \[ \] **`127.0.0.1:10000` 루프백 노출 제거**: 프론트엔드 요청·OG 메타·에러 로그·공유 링크 어디에도 로컬 바인딩 주소(`127.0.0.1:10000`)가 노출되지 않도록 환경변수(`PUBLIC_BASE_URL`, `API_BASE_URL`)로 일원화
* \[ \] **`통과 11건 중 19건 실패` 집계 모순 수정**: 통과/실패/전체 건수가 서로 다른 카운터에서 합산되는 버그 수정. 단일 `checks[]` 배열에서 `total = checks.length`, `passed = checks.filter(c => c.ok).length`, `failed = total - passed`로 파생 계산
* \[ \] **`og:image HTTP 200` 오류 문구 수정**: 정상 응답(HTTP 200)을 실패/경고 문구로 잘못 출력하는 조건문 분기 수정 (`status >= 200 && status < 400` 정상 처리)
* \[ \] **슬라이더 스케일 정상화**: 결과 UI에 쓰이는 게이지/슬라이더의 `min`/`max`/퍼센트 매핑이 깨지지 않도록 `clamp(value, 0, 100)` 유틸리티 적용 및 모바일 뷰포트 오버플로우 점검

---

## 6. 0원 무료 아키텍처 & DB 스키마

### 6.1 인프라 구성 (전부 무료 티어)

| 레이어 | 선택 스택 | 역할 | 무료 티어 운용 포인트 |
| --- | --- | --- | --- |
| **Frontend** | Cloudflare Pages 또는 Vercel (Free) | 정적 SPA/SSR 프론트, 컷신·사운드·갤러리, 클라이언트 Canvas PNG 카드 생성 | 대역폭 부담 적은 정적 배포 우선. 카드 PNG는 브라우저 Canvas/`html-to-image`로 생성해 서버 비용 0원 유지 |
| **Backend (경량 프록시)** | Render (Free) 또는 FastAPI 경량 API | 배포 URL 생존 체크(HEAD/GET 타임아웃 5초), GitHub REST API 프록시, AI 티 점검 로직 실행, SSRF 방어 | Render 무료 슬립 대비: 프론트에서 컷신 도중 호출해 콜드 스타트 체감 완화(필요 시 간단한 웜업 ping) |
| **DB & Realtime** | **Supabase (Free)** | `graves` 묘비 저장, 국화/부적 카운트, Realtime Presence(`지금 지옥에 N명 배회 중`) & 국화 헌화 토스트 | 무료 DB 500MB 기준 레코드당 약 `0.5KB` 가정 시 **10만 건 ≈ 50MB** 수준으로 충분 |

> **설계 팁 (OG 이미지)**: SNS 미리보기(Open Graph)는 무료 티어 서버 부하를 줄이기 위해 우선 **지옥별 정적 OG 이미지 6종**(예: `/og/hell-sloth.png`)으로 서빙한다. 동적 개인화 공유 카드는 브라우저에서 1클릭 PNG로 저장/공유하는 방식이 0원·고속·안정적이다.

### 6.2 보안·스팸·어뷰징 가드레일

* **SSRF 방어 (백엔드 필수)**: URL 생존 체크 전 `localhost`, `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, IPv6 루프백 등 사설/내부 IP 대역 및 `http://`/`https://` 외 스킴 즉시 차단
* **GitHub API 보호**: 선택적 서버 토큰(`GITHUB_TOKEN`)으로 호출 한도 확보, 동일 URL은 백엔드 인메모리 캐시(예: 10분)로 중복 호출 방지
* **간단 Rate Limit**: IP(또는 해시) 기반 분당 심판 요청 제한(예: 10회/분), 국화/부적 중복 연타 방지(`localStorage` 기반 1차 쿨다운 + Supabase RPC 검증)
* **익명 쓰기 안전장치**: 직접 `UPDATE` 권한은 막고, 오직 `SECURITY DEFINER` RPC 함수(`add_reaction`)로만 카운트 증가 허용

### 6.3 복사해서 바로 쓰는 Supabase SQL 스키마

```sql
-- 1. 확장 (필요 시)
create extension if not exists pgcrypto;

-- 2. 지옥/성불 enum
create type hell_type as enum (
  'hell_404',      -- 404 무간지옥
  'hell_sloth',    -- 나태지옥
  'hell_blank',    -- 무명지옥(백지)
  'hell_mirror',   -- 거울지옥
  'hell_solitary', -- 독방지옥
  'paradise'       -- 극락(성불)
);

-- 3. 묘비(안치 기록) 테이블
create table public.graves (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  input_type text not null check (input_type in ('deploy_url', 'github_url', 'idea')),
  title text not null check (char_length(title) between 1 and 80),
  target_url text check (target_url is null or char_length(target_url) <= 300),
  last_words text check (last_words is null or char_length(last_words) <= 120),
  verdict_line text not null check (char_length(verdict_line) <= 200),
  hell hell_type not null,
  extra_tags text[] not null default '{}',
  spirit_tone text not null check (spirit_tone in ('lingering', 'ascended')),
  flower_count integer not null default 0 check (flower_count >= 0),
  talisman_count integer not null default 0 check (talisman_count >= 0),
  is_hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create index idx_graves_hell_created on public.graves (hell, created_at desc) where is_hidden = false;
create index idx_graves_created on public.graves (created_at desc) where is_hidden = false;

-- 4. 국화/부적 이벤트 로그 (토스트·통계·중복 방지용, 선택형 경량)
create table public.reaction_events (
  id bigserial primary key,
  grave_id uuid not null references public.graves(id) on delete cascade,
  reaction_type text not null check (reaction_type in ('flower', 'talisman')),
  visitor_hash text not null,
  created_at timestamptz not null default now()
);

create index idx_reaction_events_grave_created on public.reaction_events (grave_id, created_at desc);
create index idx_reaction_events_dedup on public.reaction_events (grave_id, reaction_type, visitor_hash, created_at desc);

-- 5. 원자적 카운트 증가 RPC (직접 UPDATE 방지)
create or replace function public.add_grave_reaction(
  p_grave_id uuid,
  p_reaction_type text,
  p_visitor_hash text
)
returns table (flower_count integer, talisman_count integer, accepted boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recent_count integer;
begin
  if p_reaction_type not in ('flower', 'talisman') then
    raise exception 'invalid reaction_type';
  end if;

  if char_length(coalesce(p_visitor_hash, '')) < 6 then
    raise exception 'invalid visitor_hash';
  end if;

  -- 동일 방문객·동일 묘비·동일 의례 1시간 내 중복 방지
  select count(*) into v_recent_count
  from public.reaction_events
  where grave_id = p_grave_id
    and reaction_type = p_reaction_type
    and visitor_hash = p_visitor_hash
    and created_at > now() - interval '1 hour';

  if v_recent_count > 0 then
    return query
      select g.flower_count, g.talisman_count, false
      from public.graves g
      where g.id = p_grave_id;
    return;
  end if;

  insert into public.reaction_events (grave_id, reaction_type, visitor_hash)
  values (p_grave_id, p_reaction_type, p_visitor_hash);

  if p_reaction_type = 'flower' then
    update public.graves
      set flower_count = graves.flower_count + 1
      where id = p_grave_id and is_hidden = false
      returning graves.flower_count, graves.talisman_count, true
      into flower_count, talisman_count, accepted;
  else
    update public.graves
      set talisman_count = graves.talisman_count + 1
      where id = p_grave_id and is_hidden = false
      returning graves.flower_count, graves.talisman_count, true
      into flower_count, talisman_count, accepted;
  end if;

  if accepted is null then
    return query select 0, 0, false;
  end if;

  return next;
end;
$$;

-- 6. RLS 활성화 (안전한 익명 읽기/쓰기 최소 권한)
alter table public.graves enable row level security;
alter table public.reaction_events enable row level security;

-- 공개된 묘비만 누구나 조회 가능
create policy "graves_public_read"
  on public.graves for select
  using (is_hidden = false);

-- 익명 등록 허용 (입력 길이/값 제약은 CHECK + 애플리케이션 검증으로 방어)
create policy "graves_public_insert"
  on public.graves for insert
  with check (
    is_hidden = false
    and flower_count = 0
    and talisman_count = 0
  );

-- reaction_events는 직접 접근 차단, RPC로만 처리
create policy "reaction_events_no_direct_access"
  on public.reaction_events for all
  using (false)
  with check (false);

-- RPC 실행 권한 부여
grant execute on function public.add_grave_reaction(uuid, text, text) to anon, authenticated;
```

### 6.4 Supabase Realtime Presence 채널 규약

* **채널명**: `hell-gate:presence`
* **Presence Payload**: `{ title: "떠도는 커밋꾼", zone: "hell_sloth" }` (개인식별 정보 0개)
* **Broadcast 이벤트 (선택)**: `flower_placed` → `{ graveTitle, zone }` 수신 시 우하단에 3초간 조용한 토스트 노출 (*"방금 \[떠도는 커밋꾼\]님이 국화 1송이를 놓았습니다."*)

---

## 7. API 엔드포인트 계약 (경량 백엔드)

| Method | Path | 설명 | 입력 / 출력 핵심 |
| --- | --- | --- | --- |
| `POST` | `/api/judge` | URL·GitHub·아이디어 입력 분석 및 지옥 배정 계산 | Req: `{ inputType, targetUrl?, ideaText?, title?, lastWords?, spiritTone? }` / Res: `{ hell, extraTags[], verdictLine, checks[], debugFreeSummary }` |
| `GET` | `/api/health` | Render 서버 상태 체크 & 콜드 스타트 웜업 | Res: `{ ok: true }` |

* `POST /api/judge`는 DB 저장을 강제하지 않는다(안치 동의 시 프론트엔드에서 Supabase `insert` 또는 백엔드 대행 택1 — MVP는 스팸 제어를 위해 **안치 동의 시 백엔드에서 검증 후 Supabase Service Role로 저장**하는 방식도 고려 가능).

---

## 8. 6주 개발 로드맵 (1인 개발 기준)

| 주차 | 핵심 목표 | 세부 작업 | 완료 기준 (DoD) |
| --- | --- | --- | --- |
| **Week 1** | 기존 코드 정리, 버그 박멸 & 스펙 고정 | 보안/MCP UI 제거, 알려진 버그 4종(`127.0.0.1:10000`, `11/19` 모순, `og:image 200`, 슬라이더) 수정, Supabase 테이블/RLS 생성, `/api/judge` SSRF 방어 + 스키마 구현 | 배포 환경에서 루프백 노출 0건, 단일 `checks[]` 집계 테스트 통과, Supabase 연동 완료 |
| **Week 2** | 30초 저승 심판 컷신 & 사운드 구현 | 암전/안개 CSS 애니메이션, 타이핑 스캔 연출, 1줄 심문(`아직도 미련이 남았나?`) 분기, 길게 눌러 붉은 인주 부적 도장 찍기(모바일 터치/햅틱), 음소거 토글 포함 오디오 연결 | 모바일·데스크톱에서 30초 내 끝까지 끊김 없이 컷신 완주, 스킵 버튼 동작 |
| **Week 3** | 지옥 6종 분류 엔진 & 공유 카드 PNG | 우선순위·Tie-break 규칙 구현, 기존 AI 티 로직 → 거울지옥 연결, 4:5 공유 카드 PNG 생성(`html-to-image`/Canvas), 1클릭 다운로드 및 Web Share API 연결 | 6개 지옥 + 성불/지박령 2톤 각각 정상 판정, PNG 깨짐·폰트 누락 없이 저장 완료 |
| **Week 4** | 지옥 구경 갤러리 & Realtime 동석 | `/grave/:slug` 상세 페이지, 지옥 탭 필터, 국화/부적 RPC 연동, Supabase Presence(`지금 N명 배회 중`) 및 헌화 알림 토스트 구현 | 새로고침 없이 카운트·토스트 반영, 중복 연타 차단 확인 |
| **Week 5** | 폴리싱, 모바일 QA & 스팸 가드레일 | 콜드 스타트 체감 완화(컷신 병렬 호출), 금칙어/악성 URL 차단 필터, Rate Limit, 6종 정적 OG 이미지 연결, 저사양 모바일 성능 점검 | Android/iOS Safari 실기기 1차 QA 통과, 악성/내부 IP 입력 시 정상 차단 |
| **Week 6** | 런칭 & 바이럴 루프 가동 | 초기 시드 묘비(직접 만든 실패 프로젝트 10\~15개) 안치로 빈 갤러리 방지, Threads/Reels 30초 컷신 릴스 업로드, GitHub README·커뮤니티 공유 | 퍼블릭 오픈 완료, 외부 방문자의 입관 → 카드 저장 → 갤러리 헌화 풀루프 실측 |

---

## 9. 추후 논의 / 결정 필요 항목 (Open Questions)

구현 중 또는 Week 1 착수 시점에 확정해야 할 항목이다.

1. **비공개 레포 / 비개발자 창작물 입력 범위**:
   * MVP는 `배포 URL`, `공개 GitHub URL`, `아이디어 한 줄`로 고정하되, 노래·그림·글 등 파일 첨부(이미지 1장 등)는 무료 스토리지 용량·모더레이션 부담 때문에 Post-MVP로 미룰지 결정 필요.
2. **욕설·스팸·악성 URL 차단 정책**:
   * 금칙어 사전(클라이언트+서버)만으로 충분한지, 의심 도메인(피싱/성인/불법) 자동 필터가 필요한지, 유저 `신고 → 자동 숨김(임계치 3회)` 간이 기능을 Week 5에 넣을지 결정 필요.
3. **사운드 에셋 수급**:
   * 빗소리·목탁·징·도장 효과음 4종을 무료 CC0/상업 가능 음원(Pixabay, Freesound 등)으로 구해 경량 `.mp3`/`.ogg`(총 1MB 이하)로 번들링할지 여부.
4. **최종 지옥 명칭 & 전용 일러스트 범위**:
   * MVP는 기존 404 고양이 일러스트 1\~2종 + 컬러/인장 변화로 빠르게 가고, 지옥 6종별 배경/소품 일러스트를 런칭 반응 후 추가할지 여부.
5. **안치 글 삭제/재심판 정책**:
   * 로그인 없는 서비스에서 작성자가 자신의 묘비를 내리고 싶을 때 쓸 수 있는 1회성 삭제 키(등록 직후 발급)나 간단 신고 폼을 둘지 결정 필요.