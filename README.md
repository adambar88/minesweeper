# Minesweeper

Classic Minesweeper logic game built with React 19, TypeScript, and Vite. Designed to be lightweight, responsive, and deployable as a standalone Docker container via Coolify.

## Features
- **Classic Gameplay**: Traditional grid with safe first-click guarantee, automatic revealing of empty cells, flagging, and chord reveals.
- **Multiple Difficulties**: Beginner (9x9, 10 mines), Intermediate (16x16, 40 mines), Expert (30x16, 99 mines), and custom settings.
- **Design System**: Matches `barczynski.dev` minimalism with full dark/light mode toggle.
- **PWA & Mobile Ready**: Touch long-press for flagging, responsive scaling, offline Service Worker support.
- **Audio Feedback**: Synthesized Web Audio API sound effects with mute toggle.

## Tech Stack
- **Frontend**: React 19, TypeScript, Vite
- **Styling**: Vanilla CSS with modern custom properties
- **Testing**: Vitest + Testing Library
- **Deployment**: Multi-stage Dockerfile (Node.js 20 build -> Nginx Alpine runtime) on Coolify

## Development

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Run unit tests
npm test

# Build production bundle
npm run build
```

## Docker

```bash
# Build container image
docker build -t minesweeper .

# Run container
docker run -d -p 8080:80 --name minesweeper minesweeper
```

## License
MIT
