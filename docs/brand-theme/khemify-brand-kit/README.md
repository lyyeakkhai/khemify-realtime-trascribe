# Khemify brand kit for developers

Open **brand-guide.html** in a browser for the visual guide (colours, type, components, logo rules).

## Files

| File | What it is |
| --- | --- |
| `brand-guide.html` | Visual brand guide, built with the tokens below |
| `tokens/khemify.css` | CSS variables (Night default, Day via `data-theme="light"`) plus base classes: `.kh-button`, `.kh-button--accent`, `.kh-card`, `.kh-chip`, `.kh-eyebrow` |
| `tokens/tailwind.config.js` | Tailwind preset with the same colours, type, spacing and radius |
| `tokens/khemify-tokens.json` | Source tokens, with usage notes and contrast ratios |
| `logos/khemify-logo-night.png` | Full logo, 1774 × 887, on Night #1E0240 |
| `logos/khemify-mark-night.png` | Emblem only, on Night |
| `logos/khemify-app-icon-512.png` | Square icon, 512 × 512 (Telegram bot photo, PWA icon) |
| `logos/favicon-64.png` | Favicon, 64 × 64 |

## Quick start

```html
<link href="https://fonts.googleapis.com/css2?family=Kantumruy+Pro:wght@400;600;700&family=Noto+Sans+SC:wght@400;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="tokens/khemify.css">

<button class="kh-button">Book a demo</button>
```

## Key rules

1. Night (`#1E0240`) is the default background. Day is for long documents and forms.
2. Violet `#8F38F6` for buttons and brand moments; gold `#F2B84B` sparingly (one key number, icon or call to action), and gold text only on Night.
3. Font: Kantumruy Pro for English and Khmer. Keep body line height at 28px so Khmer doesn't clip.
4. Logos are PNGs on Night: never place them on white or photos. SVG and transparent versions are still to come.
5. No gradients, glows or emoji. Touch targets at least 44px.

Note: this is Khemify's own brand. Client projects (for example, a hotel's chatbot) use the client's brand, not this one.

Contact: Paul Bennett, Khemify · paul@khemify.com · +855 6929 2793
