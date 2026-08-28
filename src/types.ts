// ── Types ──────────────────────────────────────────────────────────────────

export type Difficulty = 'beginner' | 'intermediate' | 'expert' | 'custom'
export type GamePhase = 'idle' | 'running' | 'won' | 'lost'
export type CellState = 'hidden' | 'revealed' | 'flagged' | 'question'
export type PowerUpType = 'reveal-safe' | 'shield' | 'scan' | 'defuse'
export type FaceState = 'idle' | 'pressing' | 'won' | 'lost'
export type InteractionMode = 'dig' | 'flag'

export interface Cell {
    isMine: boolean
    state: CellState
    adjacentMines: number
}

export interface BoardConfig {
    rows: number
    cols: number
    mines: number
}

export interface PowerUp {
    type: PowerUpType
    count: number
}

export interface Stats {
    gamesPlayed: number
    gamesWon: number
    bestTimes: Partial<Record<Difficulty, number>>
    currentStreak: number
    bestStreak: number
}

export interface GameSettings {
    difficulty: Difficulty
    customRows: number
    customCols: number
    customMines: number
    soundEnabled: boolean
    theme: 'dark' | 'light'
    superMode: boolean
    questionMarks: boolean
}

export const DIFFICULTY_CONFIGS: Record<Exclude<Difficulty, 'custom'>, BoardConfig> = {
    beginner:     { rows: 9,  cols: 9,  mines: 10 },
    intermediate: { rows: 16, cols: 16, mines: 40 },
    expert:       { rows: 16, cols: 30, mines: 99 },
}

export const POWERUP_LABELS: Record<PowerUpType, string> = {
    'reveal-safe': 'Safe Reveal',
    'shield':      'Shield',
    'scan':        'Mine Scan',
    'defuse':      'Defuse',
}

export const POWERUP_DESCRIPTIONS: Record<PowerUpType, string> = {
    'reveal-safe': 'Reveal one guaranteed safe cell',
    'shield':      'Survive one mine click',
    'scan':        'Highlight all mines for 3 seconds',
    'defuse':      'Remove a mine without revealing',
}
