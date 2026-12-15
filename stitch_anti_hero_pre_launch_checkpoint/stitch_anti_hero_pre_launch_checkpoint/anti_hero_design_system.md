---
name: "ANTI-HERO — Talisman Terminal"
description: "Swiss editorial brutalism meets Korean forensic security terminal and traditional Korean talisman (부적) poster typography."
---

## Overview

**ANTI-HERO (안티히어로)** is a pre-launch survival checkpoint SaaS built for solo developers and vibe-coders. Its visual language fuses **Swiss editorial brutalism** with a **Korean forensic security terminal** and **traditional Korean talisman (부적) poster typography**. The interface is ultra-crisp, tactile, opinionated, and unapologetically direct—eschewing generic SaaS friendliness for architectural 1px hairlines, matte obsidian surfaces, and stark talisman-yellow and stamp-red ink accents.

### Strict Anti-AI-Slop Constraints

- **ZERO** purple, indigo, or neon cyan-to-magenta gradients.
- **ZERO** glassmorphism, `backdrop-blur`, glowing orbs, or floating 3D blobs.
- **ZERO** nested rounded cards (`border-radius` strictly `0px` to `4px` max — sharp architectural edges).
- **ZERO** sparkle (✨) or rocket (🚀) emoji pills.
- **Numbers & Korean Typography:** All numbers, timers, check codes, and KPIs use monospace `tabular-nums`. All Korean copy uses `word-break: keep-all` so phrases never split mid-word.

## Colors

The palette is strictly dark-mode matte obsidian (`#09090B`) with an elevated matte surface (`#111114`) and `1px` hairline borders (`#232329`). **Talisman Yellow** (`#F5C542`) commands primary actions and active guard highlights. **Stamp Red** (`#E63946`) is reserved for DOA stamps, critical errors, and 404 talisman ink. **Spared Sage** (`#4ADE80`) is used sparingly for passed indicators only.

```yaml
colors:
  surface: "#09090B"
  on-surface: "#F4F4F5"
  surface-container: "#111114"
  on-surface-container: "#F4F4F5"
  surface-container-high: "#18181B"
  on-surface-variant: "#A1A1AA"
  muted: "#71717A"
  outline: "#232329"
  primary: "#F5C542"
  on-primary: "#09090B"
  primary-container: "#3E2E00"
  on-primary-container: "#F5C542"
  error: "#E63946"
  on-error: "#09090B"
  success: "#4ADE80"
  on-success: "#09090B"
```

## Typography

High-contrast geometric display (`Space Grotesk`) and crisp Korean sans (`Noto Sans KR` — substituted for Pretendard on Google Fonts) paired with `JetBrains Mono` for URLs, check codes (`01 CRASH`–`04 SLOP`), timestamps, and terminal guard output.

```yaml
typography:
  display-lg:
    fontFamily: "Space Grotesk"
    fontSize: 56px
    fontWeight: 700
    lineHeight: 62px
    letterSpacing: -1.5px
  display-lg-mobile:
    fontFamily: "Space Grotesk"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 44px
    fontWeight: 700
    lineHeight: 54px
    letterSpacing: -1px
  headline-lg-mobile:
    fontFamily: "Noto Sans KR"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.5px
  headline-md:
    fontFamily: "Noto Sans KR"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.4px
  title-md:
    fontFamily: "Noto Sans KR"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 26px
    letterSpacing: -0.2px
  body-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 17px
    fontWeight: 400
    lineHeight: 27px
    letterSpacing: -0.1px
  body-md:
    fontFamily: "Noto Sans KR"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 15px
    fontWeight: 700
    lineHeight: 20px
    letterSpacing: -0.1px
  label-md:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.4px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.3px
  mono-xs:
    fontFamily: "JetBrains Mono"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.5px
```

## Layout & Spacing

Desktop-first `1440px` editorial grid divided by continuous `1px` solid `#232329` hairlines. No floating cards with outer gutters between grid cells; instead, cells butt directly against `1px` structural dividers like a Swiss broadsheet or forensic manifest. Spacing follows a strict `4px` / `8px` architectural scale.

```yaml
spacing:
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 48px
  3xl: 64px
```

## Elevation & Depth

Flat, tactile, and shadowless. Depth is communicated strictly through surface value shifts (`#09090B` canvas vs. `#111114` elevated matte cells) and `1px solid #232329` structural hairlines. Drop shadows, ambient blurs, and translucent glass layers are prohibited.

## Shapes

Architectural sharp edges only. Interactive controls, inputs, status chips, and banners are restricted to `0px`–`4px` corner radius (`2px` default). Pill shapes (`9999px`) and soft rounded cards (`>= 8px`) are strictly forbidden.

```yaml
rounded:
  none: 0px
  xs: 2px
  DEFAULT: 2px
  sm: 4px
```

## Motion & Micro-interaction

Mechanical, instant, and unsentimental. State transitions snap within `80ms`–`120ms` using crisp `ease-out` curves. No looping ambient animations or decorative floats.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone:** Cynical, forensic, blunt, and fiercely practical—like a veteran Korean security auditor / Grim Reaper who has seen too many vibe-coded apps burn money on launch day.
- **Copy Discipline:** Short, punchy Korean sentences (`word-break: keep-all`) paired with terse English/numeric forensic codes (`01 CRASH`, `02 LEAK`, `03 BOUNCE`, `04 SLOP`, `[BLOCKED // 0.01s GUARD]`).
- **Action Labels:** Direct, visceral verbs (`살생부 뽑기`, `허술한 데모 앱 부숴보기`) rather than generic SaaS labels (`Start Free Trial`, `Submit`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Alert** → `@components/alert.html` — `alert-info`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
