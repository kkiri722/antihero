# [Antigravity Task] 자기 주소 입력 시 '초대형 404 한지 부적' 이스터에그 오버레이 구현

## 1. 작업 목표
사용자가 Anti-Hero 스캐너에 **Anti-Hero 자기 자신의 도메인(URL)**을 입력하고 스캔을 시도할 때, 실제 크롤링(Playwright)을 차단하고 **화면 전체를 덮는 초대형 노란 한지(괴황지) 404 부적**이 타격감 있게 '착!' 붙으며 빨간 경면주사 붓글씨로 **"감히 내 주소를 넣어??"**를 띄우는 이스터에그 UI를 구현한다.

* **핵심 제약:**
  * 별도 배경 이미지 파일 없이 **순수 CSS + 인라인 SVG 노이즈 + Google Fonts 초경량 서브셋(< 15KB)**으로 구현할 것.
  * 애니메이션은 GPU 컴포지터 속성(`transform`, `opacity`)만 사용하여 모바일 60fps를 유지할 것.
  * 1회차·2회차·3회차 연속 시도 시 부적이 반대 각도로 겹쳐 붙으며 대사가 바뀌도록 구현할 것.

---

## 2. 시각 디자인 스펙 (한지 질감 & 빨간 붓글씨)

### 2.1. 한지(괴황지) 종이 질감
1. **색상 베이스:** 바랜 괴황지 톤(`#F0C955` → `#E4B53E` → `#D49E2A`) 리니어 그라데이션 + 종이 얼룩/에이징용 비대칭 `radial-gradient` 2겹.
2. **닥나무 섬유결 노이즈:** SVG `feTurbulence` 2종(`baseFrequency="0.04 0.38"` 긴 섬유결 + `baseFrequency="0.75"` 미세 종이 입자)을 `feBlend(mode="multiply")`로 합성한 Data URI 배경.
3. **거친 한지 외곽선:** `border-radius` 대신 미세 굴곡 `clip-path: polygon(...)` 적용.
4. **입체감:** 내부 음영(`inset 0 0 42px rgba(120,72,10,0.45)`) + 상단 반투명 테이프 + 우측 하단 접힌 모서리(클릭 시 부적 떼기).

### 2.2. 빨간 경면주사 붓글씨 & 전통 문양
1. **폰트:** `East Sea Dokdo` (Google Fonts `&text=` 서브셋 로딩으로 이스터에그 고정 문구만 초경량 로드).
2. **잉크 스며듦:** 빨간 글씨(`#B81D13` / `#B31910`) 및 전통 이중 테두리·소용돌이 문양 SVG에 **`mix-blend-mode: multiply`**를 적용해 뒤쪽 한지 섬유결이 글씨 위로 자연스럽게 비치게 처리.
3. **붓번짐 필터:** 공유 SVG `<filter>`(`feTurbulence` + `feDisplacementMap scale="2.2"`)를 정적 테두리와 헤드라인에 적용해 날카로운 벡터 선을 거친 붓터치로 표현. *(모바일 Safari 프레임 저하 시 텍스트 필터는 제거하고 테두리 SVG에만 유지)*

---

## 3. 수정 및 생성 파일 목록

### 3.1. `frontend/index.html` — 붓글씨 폰트 서브셋 로드
`<head>` 내부에 아래 `<link>`를 추가한다.

```html
<link
  rel="stylesheet"
  href="https://fonts.googleapis.com/css2?family=East+Sea+Dokdo&text=감히내주소를넣어진짜맞을래두번째다파업한다네사이트나가져와부적떼고잘못했다고빌기404?!.%20&display=swap"
/>
```

### 3.2. `frontend/src/index.css` — 타격감 애니메이션 & 한지 유틸리티
아래 키프레임과 유틸리티 클래스를 추가한다.

```css
@keyframes talisman-slam {
  0% {
    opacity: 0;
    transform: scale(2.3) rotate(calc(var(--tilt, -3deg) * 3)) translateY(-8%);
  }
  70% {
    opacity: 1;
    transform: scale(0.96) rotate(var(--tilt, -3deg)) translateY(0);
  }
  100% {
    opacity: 1;
    transform: scale(1) rotate(var(--tilt, -3deg)) translateY(0);
  }
}

@keyframes talisman-peel {
  0% {
    opacity: 1;
    transform: scale(1) rotate(var(--tilt, -3deg)) translate(0, 0);
  }
  100% {
    opacity: 0;
    transform: scale(0.85) rotate(18deg) translate(35%, -90%);
  }
}

@keyframes screen-impact-shake {
  0%, 100% { transform: translate3d(0, 0, 0); }
  20% { transform: translate3d(-10px, 6px, 0); }
  40% { transform: translate3d(9px, -6px, 0); }
  60% { transform: translate3d(-6px, 4px, 0); }
  80% { transform: translate3d(4px, -3px, 0); }
}

.font-talisman {
  font-family: 'East Sea Dokdo', 'Gungsuh', serif;
}

.animate-talisman-slam {
  animation: talisman-slam 280ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  will-change: transform, opacity;
}

.animate-talisman-peel {
  animation: talisman-peel 320ms cubic-bezier(0.55, 0, 1, 0.45) forwards;
  will-change: transform, opacity;
}

.animate-impact-shake {
  animation: screen-impact-shake 240ms linear 120ms 1;
}

.hanji-torn-edge {
  clip-path: polygon(
    0.6% 0.8%, 18% 0.2%, 42% 0.9%, 68% 0.3%, 99.2% 0.7%,
    99.7% 26%, 99.1% 55%, 99.8% 82%, 99.3% 99.2%,
    74% 99.7%, 48% 99.1%, 21% 99.6%, 0.4% 99.1%,
    0.9% 72%, 0.2% 41%, 0.8% 15%
  );
}

@media (prefers-reduced-motion: reduce) {
  .animate-talisman-slam,
  .animate-talisman-peel,
  .animate-impact-shake {
    animation-duration: 1ms !important;
  }
}
```

### 3.3. `frontend/src/components/SelfScanTalismanOverlay.tsx` — 신규 컴포넌트 생성
아래 컴포넌트를 생성한다. (`mascotSrc` prop을 통해 추후 투명 WebP/GIF 캐릭터를 하단에 바로 얹을 수 있도록 열어둔다.)

```tsx
import React, { useEffect, useId, useState } from 'react';

interface SelfScanTalismanOverlayProps {
  /** 0이면 숨김, 1 이상이면 누적 횟수만큼 부적 겹쳐 붙이기 */
  attemptCount: number;
  /** 부적 떼기 완료 시 콜백 */
  onDismiss: () => void;
  /** 선택: 투명화된 극대노 마스코트 WebP/GIF 경로 (예: '/mascot/rage-red.webp') */
  mascotSrc?: string;
}

interface TalismanStage {
  headline: string;
  subline: string;
  tiltDeg: number;
  offsetX: number;
  offsetY: number;
}

const TALISMAN_STAGES: TalismanStage[] = [
  {
    headline: '감히 내 주소를 넣어??',
    subline: '내가 내 집을 부수겠냐. 장난 그만 치고 네 URL이나 가져와.',
    tiltDeg: -3,
    offsetX: 0,
    offsetY: 0,
  },
  {
    headline: '진짜 맞을래? 두 번째다?',
    subline: '무한 루프 걸려서 서버 터지면 네가 낼 거야?',
    tiltDeg: 4.5,
    offsetX: 14,
    offsetY: -10,
  },
  {
    headline: '파업한다. 네 사이트나 가져와.',
    subline: '3연타 장난질 적발. 저승사자 영구 봉인 모드 진입.',
    tiltDeg: -6,
    offsetX: -12,
    offsetY: 12,
  },
];

const HANJI_FIBER_URI = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'>
    <filter id='f'>
      <feTurbulence type='fractalNoise' baseFrequency='0.04 0.38' numOctaves='3' seed='7' result='fiber'/>
      <feTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='2' seed='19' result='grain'/>
      <feBlend mode='multiply' in='fiber' in2='grain'/>
      <feColorMatrix type='saturate' values='0'/>
    </filter>
    <rect width='100%' height='100%' filter='url(#f)' opacity='0.28'/>
  </svg>`
)}")`;

export const SelfScanTalismanOverlay: React.FC<SelfScanTalismanOverlayProps> = ({
  attemptCount,
  onDismiss,
  mascotSrc,
}) => {
  const [peeling, setPeeling] = useState(false);
  const filterId = useId().replace(/:/g, '');
  const isOpen = attemptCount > 0;

  useEffect(() => {
    if (!isOpen) {
      setPeeling(false);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handlePeel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  if (!isOpen) return null;

  const handlePeel = () => {
    if (peeling) return;
    setPeeling(true);
    window.setTimeout(() => {
      setPeeling(false);
      onDismiss();
    }, 310);
  };

  const visibleLayers = Array.from(
    { length: Math.min(attemptCount, TALISMAN_STAGES.length) },
    (_, idx) => TALISMAN_STAGES[idx]
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="404 부적 경고"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px] animate-impact-shake"
      onClick={handlePeel}
    >
      <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
        <defs>
          <filter id={`ink-rough-${filterId}`}>
            <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" result="noise" />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale="2.2"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>
      </svg>

      <div
        className="relative flex h-[min(86vh,720px)] w-[min(92vw,520px)] items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {visibleLayers.map((layer, index) => {
          const isTop = index === visibleLayers.length - 1;
          return (
            <div
              key={`${index}-${attemptCount}`}
              style={
                {
                  '--tilt': `${layer.tiltDeg}deg`,
                  marginLeft: `${layer.offsetX}px`,
                  marginTop: `${layer.offsetY}px`,
                  backgroundImage: `
                    ${HANJI_FIBER_URI},
                    radial-gradient(circle at 22% 18%, rgba(255, 241, 178, 0.55) 0%, transparent 55%),
                    radial-gradient(circle at 82% 85%, rgba(168, 114, 18, 0.35) 0%, transparent 60%),
                    linear-gradient(165deg, #F0C955 0%, #E4B53E 52%, #D49E2A 100%)
                  `,
                  boxShadow:
                    'inset 0 0 42px rgba(120, 72, 10, 0.45), 0 24px 60px rgba(0, 0, 0, 0.72)',
                } as React.CSSProperties
              }
              className={[
                'hanji-torn-edge absolute inset-0 flex flex-col items-center justify-between px-7 py-8 select-none',
                peeling ? 'animate-talisman-peel' : 'animate-talisman-slam',
                isTop ? 'z-20' : 'z-10 brightness-90',
              ].join(' ')}
            >
              {/* 상단 반투명 테이프 */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-2 left-1/2 h-9 w-16 -translate-x-1/2 rotate-1 bg-amber-100/55 shadow-sm backdrop-blur-[1px]"
              />

              {/* 전통 빨간 이중 테두리 + 좌우 물결 문양 */}
              <svg
                viewBox="0 0 400 560"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute inset-3 h-[calc(100%-1.5rem)] w-[calc(100%-1.5rem)] mix-blend-multiply"
                style={{ filter: `url(#ink-rough-${filterId})` }}
              >
                <rect x="8" y="8" width="384" height="544" fill="none" stroke="#B81D13" strokeWidth="5" />
                <rect
                  x="18"
                  y="18"
                  width="364"
                  height="524"
                  fill="none"
                  stroke="#B81D13"
                  strokeWidth="2"
                  strokeDasharray="10 4"
                />
                <path
                  d="M42 90 C30 110, 56 125, 42 145 C28 165, 56 180, 42 200 L42 465"
                  fill="none"
                  stroke="#B81D13"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                />
                <path
                  d="M358 90 C370 110, 344 125, 358 145 C372 165, 344 180, 358 200 L358 465"
                  fill="none"
                  stroke="#B81D13"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                />
              </svg>

              {/* 상단 404 헤더 */}
              <div className="relative z-10 flex flex-col items-center mix-blend-multiply">
                <span className="border-2 border-[#B81D13] px-3 py-0.5 text-xs font-black tracking-[0.35em] text-[#B81D13]">
                  SELF-SCAN BLOCKED
                </span>
                <div
                  className="font-talisman mt-1 text-7xl leading-none font-bold tracking-[0.18em] text-[#B81D13] sm:text-8xl"
                  style={{ filter: `url(#ink-rough-${filterId})` }}
                >
                  404
                </div>
              </div>

              {/* 메인 붉은 붓글씨 대사 */}
              <div className="relative z-10 flex flex-col items-center px-4 text-center mix-blend-multiply">
                <h2
                  className="font-talisman break-keep text-5xl leading-[1.1] font-normal text-[#B31910] sm:text-6xl"
                  style={{
                    filter: `url(#ink-rough-${filterId})`,
                    textShadow: '0 0 1px rgba(179, 25, 16, 0.4)',
                  }}
                >
                  {layer.headline}
                </h2>
                <p className="mt-4 max-w-[26ch] break-keep text-sm font-bold leading-relaxed text-[#7A1810] sm:text-base">
                  {layer.subline}
                </p>
              </div>

              {/* 하단: 부적 떼기 버튼 + 선택적 마스코트 */}
              <div className="relative z-10 flex w-full items-end justify-between gap-3">
                {mascotSrc ? (
                  <img
                    src={mascotSrc}
                    alt="분노한 404 저승사자"
                    className="-mb-4 -ml-2 h-28 w-28 object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.45)] sm:h-36 sm:w-36"
                  />
                ) : (
                  <span className="font-talisman text-2xl text-[#B81D13]/80 mix-blend-multiply">
                    禁 · 印
                  </span>
                )}

                {isTop && (
                  <button
                    type="button"
                    onClick={handlePeel}
                    className="cursor-pointer border-2 border-[#8E150D] bg-[#B81D13] px-4 py-2.5 text-sm font-extrabold text-[#FCE9A8] shadow-[4px_4px_0_#5C0C07] transition-transform hover:-translate-y-0.5 active:translate-y-0.5"
                  >
                    부적 떼고 잘못했다고 빌기
                  </button>
                )}
              </div>

              {/* 우측 하단 접힌 종이 모서리 */}
              {isTop && (
                <button
                  type="button"
                  aria-label="부적 모서리 잡아 떼기"
                  onClick={handlePeel}
                  className="absolute right-0 bottom-0 h-11 w-11 cursor-pointer transition-transform hover:scale-110"
                  style={{
                    background:
                      'linear-gradient(135deg, #C79325 0%, #B37E18 48%, #2A1F0A 52%, transparent 54%)',
                    boxShadow: '-3px -3px 8px rgba(0,0,0,0.28)',
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
```

---

## 4. 트리거 연동 규칙 (`App.tsx` + `domain_guard.py`)

1. **프론트엔드 즉발 트리거 (`App.tsx`):**
   * 스캔 제출 핸들러 최상단에서 입력 URL의 `hostname`을 정규화(`www.` 제거, 소문자)하여 현재 `window.location.hostname` 또는 설정된 자사 도메인 목록(`SELF_DOMAINS`)과 일치하면 API 호출을 생략한다.
   * `selfScanCount` 상태를 `+1` 증가시키고 `SelfScanTalismanOverlay`를 즉시 표시한다.
   * `onDismiss` 호출 시 오버레이만 닫고, `selfScanCount`는 세션 동안 유지(또는 `isOpen` 별도 상태로 관리)해 재입력 시 2단계·3단계 부적이 겹쳐 붙도록 한다.
2. **백엔드 2차 방어 (`backend/guards/domain_guard.py`):**
   * API 직접 호출 우회를 막기 위해 자사 도메인 입력 시 `status: "blocked_easter_egg"`, `easter_egg_type: "self_scan"`, `easter_egg_message: "감히 내 주소를 넣어??"`를 0.01초 만에 반환한다.

---

## 5. 완료 검증 체크리스트
- [ ] `npm run build` 및 TypeScript 타입 체크 에러 0건.
- [ ] 데스크톱(1440px) 및 모바일(390px) 뷰포트에서 부적이 화면 밖으로 잘리거나 가로 스크롤을 유발하지 않음.
- [ ] `ESC` 키, 배경 클릭, `[부적 떼고 잘못했다고 빌기]` 버튼, 우측 하단 접힌 모서리 모두 정상적으로 부적이 날아가며 닫힘.
- [ ] 같은 자사 도메인을 2회·3회 연속 입력 시 부적이 반대 각도로 겹쳐 붙으며 대사가 단계별로 변경됨.