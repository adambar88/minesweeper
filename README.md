# Minesweeper (Sapper)

A fast, responsive, and minimalist Minesweeper web game built with React 19, TypeScript, and Vite. Designed for desktop, tablet, and mobile devices with seamless touch gestures and keyboard controls.

Deployed at: **[https://games.barczynski.dev/minesweeper](https://games.barczynski.dev/minesweeper)**

---

## Features

- **Standard Difficulties & Custom Boards**:
  - Beginner (9×9, 10 mines)
  - Intermediate (16×16, 40 mines)
  - Expert (16×30, 99 mines)
  - Custom grid dimensions (5–30 rows, 5–50 cols) and custom mine counts.
- **Mobile Touch Gestures (`useLongPress`)**:
  - **Tap**: Uncover/reveal square.
  - **Long-press (400ms)**: Toggle flag (🚩) or question mark (❓) on mobile touch screens with haptic feedback.
  - **Cancel on Move/Scroll**: Swiping or scrolling your finger cancels the long-press to prevent accidental flags.
- **Desktop Controls**:
  - **Left-click**: Reveal square.
  - **Right-click (context menu)**: Flag/unflag square immediately.
  - **Chord**: Click a revealed number to uncover surrounding squares when adjacent flags match.
- **Rules & Controls Dialog (`RulesModal`)**:
  - Dedicated rules and gesture guide accessible directly from the header toolbar.
- **Super Mode Power-Ups**:
  - 🔍 **Reveal Safe**: Reveals a guaranteed safe cell.
  - 🛡️ **Shield**: Absorbs one mine detonation.
  - 📡 **Radar Scan**: Pulses all hidden mine locations for 3 seconds.
  - 🧲 **Defuse Magnet**: Directly disarms any hidden mine.
- **Audio & Haptics**:
  - Synthesised Web Audio sound effects for reveals, flags, wins, and explosions.
  - Device haptic feedback on touch actions.
- **Dark & Light Themes**:
  - Synchronized with `barczynski-theme` across the `games.barczynski.dev` ecosystem.

---

## Development

```bash
# Install dependencies
npm ci

# Start local dev server
npm run dev

# Run unit and interaction tests
npm test

# Build for production
npm run build
```
