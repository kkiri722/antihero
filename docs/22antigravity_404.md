# [Antigravity Task] 자기 주소 입력 시 '초대형 404 한지 부적' 이스터에그 오버레이 구현 (v2 — 이미지 에셋 기반)

## 1. 작업 목표
사용자가 Anti-Hero 스캐너에 Anti-Hero 자기 자신의 도메인(URL)을 입력하고 스캔을 시도할 때, 실제 크롤링(Playwright)을 차단하고 **고퀄리티 404 한지 부적 이미지 에셋**이 화면 중앙에 타격감 있게 '착!' 붙는 이스터에그 UI를 구현한다.

* **핵심 변경 사항 (v1 대비):**
  * **CSS/SVG로 부적 직접 그리기 전면 금지:** 한지 질감, 404 붓글씨, 전통 문양을 코드로 그리지 않고 정적 이미지 에셋(`/mascot/talisman-404.webp`)을 그대로 렌더링한다.
  * **마스코트 존재감 강화:** 부적 구석에 작게 넣지 않고, 부적 우측 하단 바깥쪽까지 크게 겹쳐 튀어나오도록(`h-40 sm:h-52`) 배치한다.
  * **버튼 분리:** 부적 이미지 위에 각진 HTML 버튼을 얹어 아트워크를 망치지 않고, 부적 **아래쪽 검은 배경 여백**에 깔끔한 다크 테마 해제 버튼을 배치한다.

## 2. 준비할 이미지 에셋 경로
아래 경로에 준비된 투명 배경 WebP(또는 PNG) 파일을 배치한다.
* **부적 아트워크:** `frontend/public/mascot/talisman-404.webp` (세로형 노란 한지 부적 + 상단 테이프 + 빨간 붓글씨 `404` 및 `"감히 내 주소를 넣어??"` 포함)
* **분노 마스코트 (선택):** `frontend/public/mascot/rage-red.webp` (투명화된 극대노 크로마키 GIF/WebP)

## 3. 수정 및 생성 파일 목록

### 3.1. `frontend/src/index.css` — 타격감 애니메이션 (GPU 전용)
기존 한지 SVG/clip-path 유틸리티는 모두 제거하고, 아래 물리 모션 키프레임만 유지한다.

```css
@keyframes talisman-slam {
  0% {
    opacity: 0;
    transform: scale(2.2) rotate(calc(var(--tilt, -3deg) * 3)) translateY(-8%);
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
    transform: scale(0.85) rotate(16deg) translate(30%, -85%);
  }
}

@keyframes screen-impact-shake {
  0%, 100% { transform: translate3d(0, 0, 0); }
  20% { transform: translate3d(-10px, 6px, 0); }
  40% { transform: translate3d(9px, -6px, 0); }
  60% { transform: translate3d(-6px, 4px, 0); }
  80% { transform: translate3d(4px, -3px, 0); }
}

.animate-talisman-slam {
  animation: talisman-slam 260ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  will-change: transform, opacity;
}

.animate-talisman-peel {
  animation: talisman-peel 300ms cubic-bezier(0.55, 0, 1, 0.45) forwards;
  will-change: transform, opacity;
}

.animate-impact-shake {
  animation: screen-impact-shake 220ms linear 110ms 1;
}

@media (prefers-reduced-motion: reduce) {
  .animate-talisman-slam,
  .animate-talisman-peel,
  .animate-impact-shake {
    animation-duration: 1ms !important;
  }
}
```

### 3.2. `frontend/src/components/SelfScanTalismanOverlay.tsx` — 전면 교체
부적 아트워크 이미지가 주인공이 되도록 불필요한 오버레이 DOM을 전부 제거하고, 1·2·3회차 연타 시 부적이 반대 각도로 겹쳐 쌓이는 연출만 깔끔하게 구현한다.

```tsx
import React, { useEffect, useState } from 'react';

interface SelfScanTalismanOverlayProps {
  /** 0이면 숨김, 1 이상이면 누적 횟수만큼 부적 겹쳐 붙이기 */
  attemptCount: number;
  /** 부적 떼기 완료 시 콜백 */
  onDismiss: () => void;
  /** 고퀄리티 한지 404 부적 이미지 경로 */
  talismanSrc?: string;
  /** 선택: 투명화된 극대노 마스코트 WebP/GIF 경로 */
  mascotSrc?: string;
}

const LAYER_OFFSETS = [
  { tiltDeg: -3, offsetX: 0, offsetY: 0, caption: '내가 내 집을 부수겠냐. 장난 그만 치고 네 URL이나 가져와.' },
  { tiltDeg: 4.5, offsetX: 16, offsetY: -10, caption: '진짜 맞을래? 두 번째다. 서버 터지면 네가 낼 거야?' },
  { tiltDeg: -6, offsetX: -14, offsetY: 12, caption: '3연타 장난질 적발. 파업한다. 네 사이트나 가져와.' },
];

export const SelfScanTalismanOverlay: React.FC<SelfScanTalismanOverlayProps> = ({
  attemptCount,
  onDismiss,
  talismanSrc = '/mascot/talisman-404.webp',
  mascotSrc,
}) => {
  const [peeling, setPeeling] = useState(false);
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
    }, 290);
  };

  const visibleLayers = Array.from(
    { length: Math.min(attemptCount, LAYER_OFFSETS.length) },
    (_, idx) => LAYER_OFFSETS[idx]
  );
  const currentCaption = visibleLayers[visibleLayers.length - 1].caption;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="404 부적 경고"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-black/80 p-4 backdrop-blur-[3px] animate-impact-shake"
      onClick={handlePeel}
    >
      {/* 부적 이미지 스택 영역 */}
      <div
        className="relative flex h-[min(70vh,580px)] w-[min(86vw,400px)] items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {visibleLayers.map((layer, index) => {
          const isTop = index === visibleLayers.length - 1;
          return (
            <img
              key={`${index}-${attemptCount}`}
              src={talismanSrc}
              alt="404 경고 한지 부적 — 감히 내 주소를 넣어??"
              draggable={false}
              onClick={handlePeel}
              style={
                {
                  '--tilt': `${layer.tiltDeg}deg`,
                  marginLeft: `${layer.offsetX}px`,
                  marginTop: `${layer.offsetY}px`,
                } as React.CSSProperties
              }
              className={[
                'absolute inset-0 h-full w-full cursor-pointer object-contain select-none drop-shadow-[0_28px_48px_rgba(0,0,0,0.85)]',
                peeling ? 'animate-talisman-peel' : 'animate-talisman-slam',
                isTop ? 'z-20' : 'z-10 brightness-75',
              ].join(' ')}
            />
          );
        })}

        {/* 대형 마스코트: 부적 우측 하단 바깥으로 시원하게 걸쳐 배치 */}
        {mascotSrc && (
          <img
            src={mascotSrc}
            alt="극대노한 404 저승사자"
            draggable={false}
            className="pointer-events-none absolute -right-6 -bottom-6 z-30 h-40 w-40 object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.9)] sm:-right-10 sm:-bottom-8 sm:h-52 sm:w-52"
          />
        )}
      </div>

      {/* 부적 외부 하단 컨트롤 (아트워크를 가리지 않도록 분리) */}
      <div
        className="relative z-30 flex flex-col items-center gap-3 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="max-w-[34ch] break-keep text-sm font-medium text-amber-200/90 sm:text-base">
          {currentCaption}
        </p>
        <button
          type="button"
          onClick={handlePeel}
          className="cursor-pointer rounded-md border border-amber-400/50 bg-zinc-950/90 px-5 py-2.5 text-sm font-bold text-amber-300 shadow-lg transition hover:border-amber-300 hover:bg-amber-400 hover:text-zinc-950 active:scale-95"
        >
          부적 떼고 잘못했다고 빌기
        </button>
      </div>
    </div>
  );
};
```

## 4. 트리거 연동 규칙 (`App.tsx` + `domain_guard.py`)
1. **프론트엔드 즉발 트리거 (`App.tsx`):**
   * 스캔 제출 시 입력 URL의 `hostname`을 정규화(`www.` 제거, 소문자)하여 자사 도메인 목록(`SELF_DOMAINS` 또는 `window.location.hostname`)과 일치하면 API 호출을 생략한다.
   * `selfScanCount`를 `+1` 증가시키고 `SelfScanTalismanOverlay`를 즉시 표시한다.
2. **백엔드 2차 방어 (`backend/guards/domain_guard.py`):**
   * API 직접 호출 우회 시 `status: "blocked_easter_egg"`, `easter_egg_type: "self_scan"`, `easter_egg_message: "감히 내 주소를 넣어??"`를 0.01초 만에 반환한다.

## 5. 완료 검증 체크리스트
* [ ] 기존 SVG/CSS로 그리던 한지·404 코드가 완전히 제거되고 `/mascot/talisman-404.webp` 이미지를 렌더링함.
* [ ] 부적 위에 HTML 버튼이 겹치지 않고, 하단 여백에 깔끔하게 분리되어 있음.
* [ ] 데스크톱(1440px) 및 모바일(390px)에서 부적·마스코트·버튼이 화면 밖으로 잘리지 않음.
* [ ] `ESC` 키, 배경 클릭, 부적 클릭, 하단 버튼 클릭 모두 정상적으로 부적이 날아가며 닫힘.