# Design System — Khemify Live (Khemify Daylight Brand Studio)

## Visual World & Scene

Khemify Live pairs the clean, editorial daylight layout of modern desktop workspaces with Khemify's authentic Day & Night brand tokens from `docs/brand-theme/khemify-brand-kit/`:

1. **Persuade Marketing Surfaces (`/`, `/how-it-works`, `/languages`, `/contact`) — Daylight Apple Glass:** Bright pearlescent studio ground (`#F6F3FC`) with calm violet (`rgba(143, 56, 246, 0.17)`) and warm gold (`rgba(242, 184, 75, 0.21)`) ambient light caustics; floating frosted Liquid Glass navigation pill (`.apple-glass-nav`) and beveled translucent panes (`.apple-glass-pane`, `backdrop-filter: blur(28px) saturate(185%)`, asymmetrical white top-left specular rims); anchored by the interactive **Refractive Bilingual Bridge** hero and a calibrated matte-obsidian (`.apple-optical-stage`, `#0B0D10`) live subtitle display, closing with a native Night (`#1E0240`) band carrying `mark-night.png`. Display voice is `Figtree` (`--font-display`), paired with `Kantumruy Pro` (`line-height: 1.65`) for `coeng`-safe Khmer and `JetBrains Mono` strictly for real telemetry.
2. **Operate Surfaces (`/studio` Summary Dashboard, `/capture/[roomId]` Live Capture Desk, `/dictionary`):** Soft Khemify Day lavender-linen left rail (`#F6F2FC`) carrying the real Khemify app icon, `Live` badge, and gold circuit-node hairline divider; pure crisp white (`#FFFFFF`) rounded main content sheet (`1px solid #E6DCF5`); one native **Night `#1E0240`** brand banner featuring the seamless Khmer flame emblem (`mark-night.png`), Khmer tagline in gold (`#F2B84B`), and quick room launcher; and soft Day-tint (`#FBF8FF`) right-hand summary cards with `Source Serif 4` numerals, Khemify Violet (`#6A16D8` / `#8F38F6`) active controls, and Khemify Gold (`#F2B84B`) primary CTAs.
3. **Optical Stage (`/screen/[roomId]`):** Cinema-calibrated matte obsidian (`#0B0D10`) in `?mode=fullscreen` and a transparent canvas with a matte translucent lower-third plate (`rgba(11, 13, 16, 0.86)`) in `?mode=overlay`.

## Color Tokens (`frontend/app/globals.css`)

| Role | Token | Value | Usage |
| --- | --- | --- | --- |
| Sidebar Ground | `--desk-vellum` | `#F6F2FC` | Soft Khemify Day left rail & outer shell |
| Main Content Sheet | `--desk-white` | `#FFFFFF` | Pure white rounded workspace & transcript feed |
| Summary Cards | `--desk-stone` | `#FBF8FF` | Khemify Day right-column stats, glossary, and transport panels |
| Nav Active Pill | `--desk-nav-hover` | `#ECE3FA` | Selected sidebar item (`#6A16D8` text/icon) |
| Structural Rules | `--desk-rule` / `--desk-rule-strong` | `#E6DCF5` / `#D2C2EC` | Khemify Day 1px hairlines and input borders |
| Ink / Muted / Subtle | `--desk-ink` / `--desk-muted` / `--desk-subtle` | `#1E0240` / `#5B4A78` / `#7B6B99` | Deep midnight Khemify Day ink (17.5:1) & muted (7.4:1) |
| Native Night Banner | `--desk-header` | `#1E0240` | Featured Home launch banner (seamless ground for `mark-night.png`) |
| Brand Violet | `--desk-violet` / `--desk-violet-deep` | `#8F38F6` / `#6A16D8` | Primary capture controls, active toggles, setup progress |
| Signature Gold | `--desk-gold` | `#F2B84B` | Primary gold CTA (`1px solid #1E0240`), Night tagline, circuit node |
| Signal States | `--desk-green` / `--desk-amber` / `--desk-red` | `#16A34A` / `#D97706` / `#DC2626` | RMS audio ruler thresholds, no-audio warning, Stop action |

## Typography & Khmer Script Rules

- **UI & Latin:** `Inter` (`400`, `500`, `600`, `700`) via `next/font/google`.
- **Editorial Numerals & Banner Headline:** `Source Serif 4` (`400`, `500`, `600`) via `next/font/google`.
- **Khmer & Bilingual Harmony:** `Kantumruy Pro` (`400`, `600`, `700`) via `next/font/google`, paired with `lang="km"`, generous vertical leading (`line-height: 28px` in inputs, `1.55` on `/screen`), and semantic JS windowing.
- **Telemetry:** `JetBrains Mono` (`tabular-nums`) for room IDs, latency ms, dB ticks, and cue offsets.
