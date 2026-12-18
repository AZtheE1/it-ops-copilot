---
name: "Northstar Labs IT Ops Copilot"
description: "Crisp, high-contrast enterprise developer-tool design system for Northstar Labs IT Ops Copilot, pairing Slate/Zinc light surfaces with Indigo 600 accents, Inter UI typography, and JetBrains Mono telemetry."
---

## Overview

Northstar Labs IT Ops Copilot is an internal hybrid AI support workbench built for engineers and IT administrators. The interface prioritizes scannability, deterministic precision, and zero visual clutter. Surfaces rely on cool slate neutrals (`#F8FAFC` canvas, `#FFFFFF` cards, `#E2E8F0` hairline borders) with `#4F46E5` Indigo reserved strictly for primary actions, active focus states, and Hybrid RAG routing indicators. Decorative gradients, hero banners, and illustrations are strictly prohibited.

## Colors

The palette uses a clean light-mode-first neutral hierarchy anchored by `#0F172A` Slate 900 ink on `#F8FAFC` Slate 50 and `#FFFFFF` surfaces. `#4F46E5` Indigo 600 serves as the primary interactive accent, paired with `#EEF2FF` Indigo 50 for user message bubbles and active selection tints. Functional status colors (Emerald for Tier 1 Rule / API Online / Safe, Amber for warning / P2 SLA, Red for critical / Phishing / Error) are used exclusively for semantic state communication.

```yaml
colors:
  primary: "#4F46E5"
  on-primary: "#FFFFFF"
  primary-container: "#EEF2FF"
  on-primary-container: "#312E81"
  secondary: "#475569"
  on-secondary: "#FFFFFF"
  secondary-container: "#F1F5F9"
  on-secondary-container: "#1E293B"
  surface: "#F8FAFC"
  on-surface: "#0F172A"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#F1F5F9"
  surface-container: "#E2E8F0"
  surface-container-high: "#CBD5E1"
  on-surface-variant: "#475569"
  outline: "#64748B"
  outline-variant: "#E2E8F0"
  success: "#047857"
  on-success: "#FFFFFF"
  success-container: "#ECFDF5"
  on-success-container: "#065F46"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FFFBEB"
  on-warning-container: "#92400E"
  error: "#B91C1C"
  on-error: "#FFFFFF"
  error-container: "#FEF2F2"
  on-error-container: "#991B1B"
```

## Typography

**Inter** handles all interface copy, navigation, headings, and structured responses for crisp legibility at dense enterprise scales. **JetBrains Mono** is used for error codes (`ERR_VPN_403`), ticket IDs (`INC-1042`), document codes (`IT-POL-001`), RRF/vector scores, latency/cost telemetry, and RBAC scope tags. All numerical metrics and table figures use `tabular-nums`.

```yaml
typography:
  display-md:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.15px
  title-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.3px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
  mono-xs:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop-first 1440px workbench architecture built on a 4px/8px grid. The primary Copilot workspace uses a 3-column full-height split: a collapsible 260px left navigation sidebar, a fluid center chat stream (centered reading column `max-w-3xl` inside the fluid pane), and a collapsible 340px right Trace Inspector drawer. The Admin Eval & Knowledge Base dashboard shares the exact 260px left sidebar shell with a fluid main content area (`max-w-6xl` container, `24px` page padding, `16px`–`24px` grid gaps).

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
```

## Elevation & Depth

Depth is communicated through **low-contrast hairline borders** (`1px solid #E2E8F0`) and subtle tonal surface stepping (`#F8FAFC` app canvas → `#FFFFFF` cards and drawers → `#F1F5F9` inset wells and code/excerpt blocks). Heavy drop shadows and blurred glass surfaces are avoided; interactive cards and popovers may use a minimal `shadow-xs` only when elevated above content.

## Shapes

Crisp, technical corner radii: `4px` (`sm`) for inline monospace badges, error codes, and citation chips; `6px` (`DEFAULT`) for buttons, segmented controls, and table rows; `8px` (`md`) for inspector cards, KPI cards, and data tables; `12px` (`lg`) for chat message bubbles and the bottom composer container; `9999px` (`full`) for status pills and avatars.

```yaml
rounded:
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 12px
  full: 9999px
```

## Motion & Micro-interaction

Motion is immediate and restrained (`120ms` ease-out for hover/focus state changes and `200ms` cubic-bezier for collapsible sidebar and Trace Inspector drawer transitions). No decorative loops or pulsing indicators.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  drawer-toggle:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

Direct, technical, and verifiable. Sentence case for headings, labels, and buttons. Error codes, ticket IDs, and policy section identifiers always appear in monospace (`ERR_VPN_403`, `INC-1042`, `IT-POL-001 · §2`). Metrics use exact units (`412 ms`, `$0.0004`, `94%`, `$0.42`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
