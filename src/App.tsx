import { useState, useEffect, useRef, useCallback, useReducer } from 'react'
import './App.css'
import type { Cell, GamePhase, GameSettings, Stats, PowerUpType, Difficulty, BoardConfig } from './types'
import { DIFFICULTY_CONFIGS, POWERUP_LABELS, POWERUP_DESCRIPTIONS } from './types'
import {
    getBoardConfig, createEmptyBoard, placeMines,
    revealCells, chordReveal, checkWin, revealAllMines,
    toggleFlag, countFlags, findSafeCell, flagAllMines,
    calculateAdjacent,
} from './gameLogic'
import {
    playRevealSound, playFlagSound, playExplosionSound,
    playWinSound, playPowerUpSound, triggerHaptic,
} from './sound'
import { useLongPress } from './hooks/useLongPress'
import { RulesModal } from './components/RulesModal'

// ── Constants ─────────────────────────────────────────────

const STORAGE_KEYS = {
    settings: 'minesweeper-settings',
    stats: 'minesweeper-stats',
    theme: 'barczynski-theme',
} as const

const DEFAULT_SETTINGS: GameSettings = {
    difficulty: 'beginner',
    customRows: 9,
    customCols: 9,
    customMines: 10,
    soundEnabled: true,
    theme: 'dark',
    superMode: false,
    questionMarks: false,
}

const DEFAULT_STATS: Stats = {
    gamesPlayed: 0,
    gamesWon: 0,
    bestTimes: {},
    currentStreak: 0,
    bestStreak: 0,
}

// Power-up starting counts (super mode only)
const POWERUP_INITIAL_COUNTS: Record<PowerUpType, number> = {
    'reveal-safe': 2,
    'shield': 1,
    'scan': 2,
    'defuse': 1,
}

const POWERUP_EMOJIS: Record<PowerUpType, string> = {
    'reveal-safe': '🔍',
    'shield': '🛡️',
    'scan': '📡',
    'defuse': '🧲',
}

// ── Storage helpers ────────────────────────────────────────

function load<T extends object>(key: string, fallback: T): T {
    try {
        const item = localStorage.getItem(key)
        if (!item) return fallback
        const parsed = JSON.parse(item)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback
        if (key === STORAGE_KEYS.stats) {
            const parsedStats = parsed as Partial<Stats>
            return {
                ...fallback,
                ...parsed,
                bestTimes: { ...(fallback as unknown as Stats).bestTimes, ...(parsedStats.bestTimes || {}) },
            }
        }
        if (key === STORAGE_KEYS.settings) {
            const parsedSettings = parsed as Partial<GameSettings>
            const validDifficulties: Difficulty[] = ['beginner', 'intermediate', 'expert', 'custom']
            const difficulty = validDifficulties.includes(parsedSettings.difficulty as Difficulty)
                ? (parsedSettings.difficulty as Difficulty)
                : (fallback as unknown as GameSettings).difficulty
            return {
                ...fallback,
                ...parsedSettings,
                difficulty,
                customRows: Math.max(5, Math.min(30, Number(parsedSettings.customRows) || 9)),
                customCols: Math.max(5, Math.min(50, Number(parsedSettings.customCols) || 9)),
                customMines: Math.max(1, Number(parsedSettings.customMines) || 10),
            }
        }
        return { ...fallback, ...parsed }
    } catch {
        return fallback
    }
}

function save(key: string, val: unknown) {
    try { localStorage.setItem(key, JSON.stringify(val)) } catch { /* ignore */ }
}

// ── Game state ────────────────────────────────────────────

interface GameState {
    board: Cell[][]
    config: BoardConfig
    phase: GamePhase
    startTime: number | null   // Date.now() when first click happened
    elapsed: number            // seconds
    shieldActive: boolean
    scanActive: boolean
    scanExpiresAt: number | null
    powerUps: Record<PowerUpType, number>
    flagCount: number
}

function initState(settings: GameSettings): GameState {
    const config = getBoardConfig(settings)
    const board = createEmptyBoard(config.rows, config.cols)
    const powerUps = settings.superMode
        ? { ...POWERUP_INITIAL_COUNTS }
        : { 'reveal-safe': 0, 'shield': 0, 'scan': 0, 'defuse': 0 }
    return { board, config, phase: 'idle', startTime: null, elapsed: 0, shieldActive: false, scanActive: false, scanExpiresAt: null, powerUps, flagCount: 0 }
}

type Action =
    | { type: 'RESET'; settings: GameSettings }
    | { type: 'FIRST_CLICK'; row: number; col: number }
    | { type: 'REVEAL'; row: number; col: number }
    | { type: 'FLAG'; row: number; col: number; allowQuestion: boolean }
    | { type: 'CHORD'; row: number; col: number }
    | { type: 'TICK' }
    | { type: 'POWERUP_REVEAL_SAFE' }
    | { type: 'POWERUP_SHIELD' }
    | { type: 'POWERUP_SCAN'; duration: number }
    | { type: 'POWERUP_SCAN_EXPIRE' }
    | { type: 'POWERUP_DEFUSE'; row: number; col: number }

function reducer(state: GameState, action: Action): GameState {
    const { board, config: { rows, cols } } = state

    switch (action.type) {
        case 'RESET': {
            return initState(action.settings)
        }

        case 'FIRST_CLICK':
        case 'REVEAL': {
            if (state.phase !== 'idle' && state.phase !== 'running') return state

            let currentBoard = board
            let currentPhase = state.phase
            let startTime = state.startTime

            if (currentPhase === 'idle') {
                if (board[action.row]?.[action.col]?.state === 'flagged') return state
                currentBoard = placeMines(board, rows, cols, state.config.mines, action.row, action.col)
                currentPhase = 'running'
                startTime = Date.now()
            }

            const cell = currentBoard[action.row]?.[action.col]
            if (!cell || (cell.state !== 'hidden' && cell.state !== 'question')) {
                return { ...state, board: currentBoard, phase: currentPhase, startTime }
            }

            if (cell.isMine) {
                if (state.shieldActive) {
                    // Shield absorbs one mine hit — convert mine to safe cell, recalculate adjacent counts
                    let safeBoard = currentBoard.map((r, ri) => r.map((c, ci) =>
                        ri === action.row && ci === action.col ? { ...c, isMine: false } : c
                    ))
                    safeBoard = calculateAdjacent(safeBoard, rows, cols)
                    safeBoard = revealCells(safeBoard, rows, cols, action.row, action.col)
                    const nextMines = Math.max(0, state.config.mines - 1)
                    const won = checkWin(safeBoard, rows, cols)
                    return {
                        ...state,
                        config: { ...state.config, mines: nextMines },
                        board: won ? flagAllMines(safeBoard, rows, cols) : safeBoard,
                        phase: won ? 'won' : 'running',
                        startTime,
                        shieldActive: false,
                        flagCount: countFlags(safeBoard, rows, cols),
                    }
                }
                // Game over
                const lost = revealAllMines(currentBoard.map((r, ri) =>
                    r.map((c, ci) => ri === action.row && ci === action.col ? { ...c, state: 'revealed' as const } : c)
                ), rows, cols)
                return { ...state, board: lost, phase: 'lost', startTime }
            }

            const newBoard = revealCells(currentBoard, rows, cols, action.row, action.col)
            const won = checkWin(newBoard, rows, cols)
            return {
                ...state,
                board: won ? flagAllMines(newBoard, rows, cols) : newBoard,
                phase: won ? 'won' : currentPhase,
                startTime,
                flagCount: countFlags(newBoard, rows, cols),
            }
        }

        case 'FLAG': {
            if (state.phase !== 'running' && state.phase !== 'idle') return state
            const cell = board[action.row]?.[action.col]
            if (!cell || cell.state === 'revealed') return state
            const newBoard = toggleFlag(board, action.row, action.col, action.allowQuestion)
            return { ...state, board: newBoard, flagCount: countFlags(newBoard, rows, cols) }
        }

        case 'CHORD': {
            if (state.phase !== 'running') return state
            const { board: chordBoard, hitMine } = chordReveal(board, rows, cols, action.row, action.col)
            if (hitMine) {
                if (state.shieldActive) {
                    // Shield saves; defuse all revealed mines in chord result
                    let defusedCount = 0
                    let safeBoard = chordBoard.map(r => r.map(c => {
                        if (c.isMine && c.state === 'revealed') {
                            defusedCount++
                            return { ...c, isMine: false }
                        }
                        return c
                    }))
                    safeBoard = calculateAdjacent(safeBoard, rows, cols)
                    for (let r = 0; r < rows; r++) {
                        for (let c = 0; c < cols; c++) {
                            if (safeBoard[r][c].state === 'revealed' && safeBoard[r][c].adjacentMines === 0) {
                                safeBoard = revealCells(safeBoard, rows, cols, r, c)
                            }
                        }
                    }
                    const nextMines = Math.max(0, state.config.mines - defusedCount)
                    const won = checkWin(safeBoard, rows, cols)
                    return {
                        ...state,
                        config: { ...state.config, mines: nextMines },
                        board: won ? flagAllMines(safeBoard, rows, cols) : safeBoard,
                        phase: won ? 'won' : 'running',
                        shieldActive: false,
                        flagCount: countFlags(safeBoard, rows, cols),
                    }
                }
                const lost = revealAllMines(chordBoard, rows, cols)
                return { ...state, board: lost, phase: 'lost', flagCount: countFlags(lost, rows, cols) }
            }
            const won = checkWin(chordBoard, rows, cols)
            return {
                ...state,
                board: won ? flagAllMines(chordBoard, rows, cols) : chordBoard,
                phase: won ? 'won' : 'running',
                flagCount: countFlags(chordBoard, rows, cols),
            }
        }

        case 'TICK': {
            if (state.phase !== 'running' || state.startTime === null) return state
            const elapsed = Math.floor((Date.now() - state.startTime) / 1000)
            const scanActive = state.scanExpiresAt !== null && Date.now() < state.scanExpiresAt
            return { ...state, elapsed, scanActive }
        }

        case 'POWERUP_REVEAL_SAFE': {
            if (state.powerUps['reveal-safe'] <= 0 || state.phase !== 'running') return state
            const safeCell = findSafeCell(board, rows, cols)
            if (!safeCell) return state
            const [r, c] = safeCell
            const newBoard = revealCells(board, rows, cols, r, c)
            const won = checkWin(newBoard, rows, cols)
            return {
                ...state,
                board: won ? flagAllMines(newBoard, rows, cols) : newBoard,
                phase: won ? 'won' : 'running',
                powerUps: { ...state.powerUps, 'reveal-safe': state.powerUps['reveal-safe'] - 1 },
                flagCount: countFlags(newBoard, rows, cols),
            }
        }

        case 'POWERUP_SHIELD': {
            if (state.powerUps['shield'] <= 0 || state.phase !== 'running') return state
            return {
                ...state,
                shieldActive: true,
                powerUps: { ...state.powerUps, 'shield': state.powerUps['shield'] - 1 },
            }
        }

        case 'POWERUP_SCAN': {
            if (state.powerUps['scan'] <= 0 || state.phase !== 'running') return state
            return {
                ...state,
                scanActive: true,
                scanExpiresAt: Date.now() + action.duration,
                powerUps: { ...state.powerUps, 'scan': state.powerUps['scan'] - 1 },
            }
        }

        case 'POWERUP_SCAN_EXPIRE': {
            return { ...state, scanActive: false, scanExpiresAt: null }
        }

        case 'POWERUP_DEFUSE': {
            if (state.powerUps['defuse'] <= 0 || state.phase !== 'running') return state
            const cell = board[action.row]?.[action.col]
            if (!cell || (cell.state !== 'hidden' && cell.state !== 'flagged' && cell.state !== 'question') || !cell.isMine) return state
            let newBoard = board.map((r, ri) => r.map((c, ci) =>
                ri === action.row && ci === action.col ? { ...c, isMine: false } : c
            ))
            newBoard = calculateAdjacent(newBoard, rows, cols)
            const nextMines = Math.max(0, state.config.mines - 1)
            const won = checkWin(newBoard, rows, cols)
            return {
                ...state,
                config: { ...state.config, mines: nextMines },
                board: won ? flagAllMines(newBoard, rows, cols) : newBoard,
                phase: won ? 'won' : 'running',
                powerUps: { ...state.powerUps, 'defuse': state.powerUps['defuse'] - 1 },
                flagCount: countFlags(newBoard, rows, cols),
            }
        }

        default:
            return state
    }
}

// ── Helpers ────────────────────────────────────────────────

function formatTime(secs: number): string {
    const m = Math.floor(secs / 60)
    const s = secs % 60
    return `${m}:${String(s).padStart(2, '0')}`
}

function formatBestTime(ms: number): string {
    return formatTime(ms)
}

function cellSize(cols: number): number {
    if (cols <= 10) return 36
    if (cols <= 16) return 30
    if (cols <= 20) return 26
    return 22
}

// ── Sub-components ────────────────────────────────────────

interface CellProps {
    cell: Cell
    row: number
    col: number
    cSize: number
    scanActive: boolean
    onReveal: (r: number, c: number) => void
    onFlag: (r: number, c: number) => void
    onChord: (r: number, c: number) => void
    phase: GamePhase
    defuseMode: boolean
}

function CellView({ cell, row, col, cSize, scanActive, onReveal, onFlag, onChord, phase, defuseMode }: CellProps) {
    const isOver = phase === 'lost' || phase === 'won'
    const fontSize = Math.floor(cSize * 0.52)
    const style = {
        '--cell-size': `${cSize}px`,
        '--cell-font': `${fontSize}px`,
    } as React.CSSProperties

    let cls = 'cell'
    let content: React.ReactNode = null

    if (cell.state === 'revealed') {
        if (cell.isMine) {
            cls += ' mine-revealed'
            content = <span className="cell-emoji">💣</span>
        } else {
            cls += ' revealed'
            if (cell.adjacentMines > 0) {
                cls += ` n${cell.adjacentMines}`
                content = cell.adjacentMines
            }
        }
    } else if (cell.state === 'flagged') {
        cls += ' flagged'
        content = <span className="cell-emoji">🚩</span>
    } else if (cell.state === 'question') {
        cls += ' question'
        content = <span className="cell-emoji">❓</span>
    } else {
        // hidden
        cls += ' hidden'
        if (scanActive && cell.isMine) cls += ' scanned'
        if (defuseMode && cell.isMine && !isOver) content = <span className="cell-emoji" style={{ opacity: 0.3 }}>💣</span>
    }

    function handleClickAction(e: React.MouseEvent<HTMLElement>) {
        e.preventDefault()
        if (isOver) return
        if (defuseMode) {
            onFlag(row, col) // defuse mode handled externally
            return
        }
        if (cell.state === 'hidden') onReveal(row, col)
        else if (cell.state === 'revealed' && cell.adjacentMines > 0) onChord(row, col)
    }

    function handleFlagAction(e?: React.MouseEvent<HTMLElement> | React.PointerEvent<HTMLElement> | PointerEvent) {
        if (e && 'preventDefault' in e) e.preventDefault()
        if (isOver || cell.state === 'revealed') return
        onFlag(row, col)
    }

    const longPressHandlers = useLongPress({
        threshold: 400,
        moveTolerance: 10,
        onLongPress: handleFlagAction,
        onClick: handleClickAction,
        onContextMenu: handleFlagAction,
    })

    const ariaLabel = `Cell ${row + 1},${col + 1}${
        cell.state === 'flagged'
            ? ', flagged'
            : cell.state === 'question'
            ? ', question marked'
            : cell.state === 'revealed'
            ? cell.isMine
                ? ', mine'
                : cell.adjacentMines > 0
                ? `, ${cell.adjacentMines} adjacent mines`
                : ', empty'
            : ', hidden'
    }`

    return (
        <div
            className={cls}
            style={style}
            {...longPressHandlers}
            role="gridcell"
            aria-label={ariaLabel}
        >
            {content}
        </div>
    )
}

// ── Settings Modal ────────────────────────────────────────

interface SettingsModalProps {
    settings: GameSettings
    onSave: (s: GameSettings) => void
    onClose: () => void
}

function SettingsModal({ settings, onSave, onClose }: SettingsModalProps) {
    const [local, setLocal] = useState({ ...settings })

    function set<K extends keyof GameSettings>(k: K, v: GameSettings[K]) {
        setLocal(s => ({ ...s, [k]: v }))
    }

    function apply() { onSave(local); onClose() }

    function handleBackdrop(e: React.MouseEvent<HTMLDivElement>) {
        if (e.target === e.currentTarget) onClose()
    }

    return (
        <div className="modal-backdrop" onClick={handleBackdrop} role="dialog" aria-label="Settings">
            <div className="modal">
                <div className="modal-header">
                    <h2 className="modal-title">Settings</h2>
                    <button className="modal-close" onClick={onClose} aria-label="Close settings">
                        <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path d="M18 6L6 18M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                <div className="modal-section">
                    <div className="modal-section-title">Difficulty</div>
                    {(['beginner', 'intermediate', 'expert', 'custom'] as Difficulty[]).map(d => {
                        const cfg = d !== 'custom' ? DIFFICULTY_CONFIGS[d as Exclude<Difficulty, 'custom'>] : null
                        return (
                            <div key={d} className="modal-row" style={{ cursor: 'pointer' }} onClick={() => set('difficulty', d)}>
                                <div>
                                    <div className="modal-row-label" style={{ textTransform: 'capitalize' }}>{d}</div>
                                    {cfg && <div className="modal-row-desc">{cfg.rows}×{cfg.cols}, {cfg.mines} mines</div>}
                                </div>
                                <div style={{
                                    width: 18, height: 18, borderRadius: '50%',
                                    border: '2px solid var(--text-dim)',
                                    background: local.difficulty === d ? 'var(--text)' : 'transparent',
                                    transition: 'background 0.15s',
                                }} />
                            </div>
                        )
                    })}
                    {local.difficulty === 'custom' && (
                        <div className="custom-grid-row">
                            <label>
                                Rows (5–30)
                                <input type="number" min={5} max={30} value={local.customRows}
                                    onChange={e => set('customRows', +e.target.value)} />
                            </label>
                            <label>
                                Cols (5–50)
                                <input type="number" min={5} max={50} value={local.customCols}
                                    onChange={e => set('customCols', +e.target.value)} />
                            </label>
                            <label>
                                Mines
                                <input type="number" min={1} max={local.customRows * local.customCols - 9} value={local.customMines}
                                    onChange={e => set('customMines', +e.target.value)} />
                            </label>
                        </div>
                    )}
                </div>

                <div className="modal-section">
                    <div className="modal-section-title">Options</div>
                    {[
                        { key: 'soundEnabled' as const, label: 'Sound', desc: 'Synthesised audio feedback' },
                        { key: 'questionMarks' as const, label: 'Question marks', desc: 'Cycle flagged → ? → hidden' },
                        { key: 'superMode' as const, label: 'Super mode', desc: 'Start with 4 power-ups per game' },
                    ].map(({ key, label, desc }) => (
                        <div key={key} className="modal-row">
                            <div>
                                <div className="modal-row-label">{label}</div>
                                <div className="modal-row-desc">{desc}</div>
                            </div>
                            <label className="toggle">
                                <input type="checkbox" checked={local[key] as boolean}
                                    onChange={e => set(key, e.target.checked as GameSettings[typeof key])} />
                                <span className="toggle-slider" />
                            </label>
                        </div>
                    ))}
                </div>

                <button className="new-game-btn" style={{ width: '100%', justifyContent: 'center', marginTop: 4 }} onClick={apply}>
                    Apply & New Game
                </button>
            </div>
        </div>
    )
}

// ── Stats Modal ───────────────────────────────────────────

interface StatsModalProps {
    stats: Stats
    onClose: () => void
    onReset: () => void
}

function StatsModal({ stats, onClose, onReset }: StatsModalProps) {
    function handleBackdrop(e: React.MouseEvent<HTMLDivElement>) {
        if (e.target === e.currentTarget) onClose()
    }

    const winPct = stats.gamesPlayed > 0 ? Math.round((stats.gamesWon / stats.gamesPlayed) * 100) : 0

    return (
        <div className="modal-backdrop" onClick={handleBackdrop} role="dialog" aria-label="Statistics">
            <div className="modal">
                <div className="modal-header">
                    <h2 className="modal-title">Statistics</h2>
                    <button className="modal-close" onClick={onClose} aria-label="Close stats">
                        <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path d="M18 6L6 18M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                <div className="stats-grid">
                    {[
                        { value: stats.gamesPlayed, label: 'Games' },
                        { value: stats.gamesWon, label: 'Wins' },
                        { value: `${winPct}%`, label: 'Win rate' },
                        { value: stats.bestStreak, label: 'Best streak' },
                    ].map(({ value, label }) => (
                        <div key={label} className="stats-cell">
                            <div className="stats-cell-value">{value}</div>
                            <div className="stats-cell-label">{label}</div>
                        </div>
                    ))}
                </div>

                <div className="modal-section-title">Best times</div>
                <div className="best-times-list">
                    {(['beginner', 'intermediate', 'expert'] as Exclude<Difficulty, 'custom'>[]).map(d => (
                        <div key={d} className="best-time-row">
                            <span className="best-time-label">{d}</span>
                            <span className="best-time-value">
                                {stats.bestTimes[d] !== undefined ? formatBestTime(stats.bestTimes[d]!) : '—'}
                            </span>
                        </div>
                    ))}
                </div>

                <button className="overlay-btn" style={{ marginTop: 20, width: '100%' }}
                    onClick={() => { if (confirm('Reset all statistics?')) { onReset(); onClose() } }}>
                    Reset stats
                </button>
            </div>
        </div>
    )
}

// ── Main App ──────────────────────────────────────────────

export default function App() {
    const [settings, setSettings] = useState<GameSettings>(() => load(STORAGE_KEYS.settings, DEFAULT_SETTINGS))
    const [stats, setStats] = useState<Stats>(() => load(STORAGE_KEYS.stats, DEFAULT_STATS))
    const [isDark, setIsDark] = useState(() => {
        const urlTheme = new URLSearchParams(window.location.search).get('theme') as 'dark' | 'light' | null
        if (urlTheme === 'dark' || urlTheme === 'light') localStorage.setItem(STORAGE_KEYS.theme, urlTheme)
        const dark = (localStorage.getItem(STORAGE_KEYS.theme) ?? 'dark') !== 'light'
        document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light')
        return dark
    })

    const [gameState, dispatch] = useReducer(reducer, settings, initState)
    const [settingsOpen, setSettingsOpen] = useState(false)
    const [statsOpen, setStatsOpen] = useState(false)
    const [rulesOpen, setRulesOpen] = useState(false)
    const [defuseMode, setDefuseMode] = useState(false)

    const tickRef = useRef<number | null>(null)
    const scanTimerRef = useRef<number | null>(null)
    const prevPhaseRef = useRef<GamePhase>('idle')

    // Theme
    useEffect(() => {
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light')
        localStorage.setItem(STORAGE_KEYS.theme, isDark ? 'dark' : 'light')
    }, [isDark])

    // Save settings
    useEffect(() => { save(STORAGE_KEYS.settings, settings) }, [settings])
    useEffect(() => { save(STORAGE_KEYS.stats, stats) }, [stats])

    // Timer tick
    useEffect(() => {
        if (gameState.phase === 'running') {
            tickRef.current = window.setInterval(() => dispatch({ type: 'TICK' }), 500)
        }
        return () => { if (tickRef.current) clearInterval(tickRef.current) }
    }, [gameState.phase])

    // Track phase changes → update stats
    useEffect(() => {
        const prev = prevPhaseRef.current
        const curr = gameState.phase

        if (prev === 'running' && curr === 'won') {
            const elapsed = gameState.elapsed
            setStats(s => {
                const newBest = { ...s.bestTimes }
                const diff = settings.difficulty
                if (diff !== 'custom') {
                    if (newBest[diff] === undefined || elapsed < newBest[diff]!) {
                        newBest[diff] = elapsed
                    }
                }
                return {
                    gamesPlayed: s.gamesPlayed + 1,
                    gamesWon: s.gamesWon + 1,
                    bestTimes: newBest,
                    currentStreak: s.currentStreak + 1,
                    bestStreak: Math.max(s.bestStreak, s.currentStreak + 1),
                }
            })
            if (settings.soundEnabled) playWinSound()
            triggerHaptic([50, 50, 50])
        }

        if (prev === 'running' && curr === 'lost') {
            setStats(s => ({
                ...s,
                gamesPlayed: s.gamesPlayed + 1,
                currentStreak: 0,
            }))
            if (settings.soundEnabled) playExplosionSound()
            triggerHaptic(200)
        }

        prevPhaseRef.current = curr
    }, [gameState.phase, gameState.elapsed, settings.difficulty, settings.soundEnabled])

    // Keyboard
    useEffect(() => {
        function onKey(e: KeyboardEvent) {
            if (settingsOpen || statsOpen || rulesOpen) {
                if (e.key === 'Escape') {
                    setSettingsOpen(false)
                    setStatsOpen(false)
                    setRulesOpen(false)
                }
                return
            }
            if (e.key === 'n' || e.key === 'N') newGame()
            if (e.key === 'Escape') setDefuseMode(false)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    })

    // Cleanup timers on unmount
    useEffect(() => {
        return () => {
            if (scanTimerRef.current) clearTimeout(scanTimerRef.current)
            if (tickRef.current) clearInterval(tickRef.current)
        }
    }, [])

    function newGame() {
        if (scanTimerRef.current) clearTimeout(scanTimerRef.current)
        setDefuseMode(false)
        dispatch({ type: 'RESET', settings })
    }

    function applySettings(newSettings: GameSettings) {
        if (scanTimerRef.current) clearTimeout(scanTimerRef.current)
        setSettings(newSettings)
        setDefuseMode(false)
        dispatch({ type: 'RESET', settings: newSettings })
    }

    const handleReveal = useCallback((row: number, col: number) => {
        dispatch({ type: 'REVEAL', row, col })
        if (settings.soundEnabled) playRevealSound()
        triggerHaptic(15)
    }, [settings.soundEnabled])

    const handleFlag = useCallback((row: number, col: number) => {
        if (gameState.phase === 'idle' || gameState.phase === 'running') {
            if (defuseMode) {
                // Defuse power-up: remove mine from hidden, flagged, or question cell
                const cell = gameState.board[row]?.[col]
                if (cell && (cell.state === 'hidden' || cell.state === 'flagged' || cell.state === 'question') && cell.isMine) {
                    dispatch({ type: 'POWERUP_DEFUSE', row, col })
                    setDefuseMode(false)
                    if (settings.soundEnabled) playPowerUpSound()
                    triggerHaptic([30, 30])
                }
                return
            }
            dispatch({ type: 'FLAG', row, col, allowQuestion: settings.questionMarks })
            if (settings.soundEnabled) playFlagSound()
            triggerHaptic(25)
        }
    }, [gameState.phase, gameState.board, defuseMode, settings.soundEnabled, settings.questionMarks])

    const handleChord = useCallback((row: number, col: number) => {
        if (gameState.phase !== 'running') return
        dispatch({ type: 'CHORD', row, col })
        if (settings.soundEnabled) playRevealSound()
    }, [gameState.phase, settings.soundEnabled])

    function handlePowerUp(type: PowerUpType) {
        if (gameState.phase !== 'running') return
        if (gameState.powerUps[type] <= 0) return

        if (settings.soundEnabled) playPowerUpSound()
        triggerHaptic([20, 20])

        switch (type) {
            case 'reveal-safe':
                dispatch({ type: 'POWERUP_REVEAL_SAFE' })
                break
            case 'shield':
                dispatch({ type: 'POWERUP_SHIELD' })
                break
            case 'scan':
                dispatch({ type: 'POWERUP_SCAN', duration: 3000 })
                if (scanTimerRef.current) clearTimeout(scanTimerRef.current)
                scanTimerRef.current = window.setTimeout(() => {
                    dispatch({ type: 'POWERUP_SCAN_EXPIRE' })
                }, 3000)
                break
            case 'defuse':
                setDefuseMode(d => !d)
                break
        }
    }

    const { board, config, phase, elapsed, shieldActive, scanActive, flagCount, powerUps } = gameState
    const minesLeft = config.mines - flagCount
    const cSize = cellSize(config.cols)
    const isOver = phase === 'lost' || phase === 'won'

    return (
        <div className="app">
            <div className="container">
                {/* Header */}
                <div className="header">
                    <h1 className="header-title">Minesweeper</h1>
                    <div className="header-actions">
                        <button className="icon-btn" onClick={() => setIsDark(d => !d)}
                            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'} title="Toggle theme">
                            {isDark
                                ? <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" /><line x1="12" y1="2" x2="12" y2="4" /><line x1="12" y1="20" x2="12" y2="22" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="2" y1="12" x2="4" y2="12" /><line x1="20" y1="12" x2="22" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" /></svg>
                                : <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>
                            }
                        </button>
                        <button className="icon-btn" onClick={() => setRulesOpen(true)} aria-label="Rules & How to Play" title="Rules">
                            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                                <circle cx="12" cy="12" r="10" />
                                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                                <line x1="12" y1="17" x2="12.01" y2="17" />
                            </svg>
                        </button>
                        <button className="icon-btn" onClick={() => setStatsOpen(true)} aria-label="Statistics" title="Stats">
                            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                                <rect x="3" y="12" width="4" height="9" rx="1" /><rect x="10" y="7" width="4" height="14" rx="1" /><rect x="17" y="3" width="4" height="18" rx="1" />
                            </svg>
                        </button>
                        <button className="icon-btn" onClick={() => setSettingsOpen(true)} aria-label="Settings" title="Settings">
                            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                                <circle cx="12" cy="12" r="3" />
                                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                            </svg>
                        </button>
                    </div>
                </div>

                {/* Stats row */}
                <div className="stats-row">
                    <div className="stat-block">
                        <div className="stat-label">Mines</div>
                        <div className={`stat-value mines`}>{minesLeft}</div>
                    </div>
                    <button className="new-game-btn" onClick={newGame} title="New game (N)">
                        <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                            <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
                            <path d="M21 3v5h-5" />
                            <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
                            <path d="M8 16H3v5" />
                        </svg>
                        New Game
                    </button>
                    <div className="stat-block">
                        <div className="stat-label">Time</div>
                        <div className="stat-value timer">{formatTime(elapsed)}</div>
                    </div>
                </div>

                {/* Toolbar */}
                <div className="toolbar">
                    <div className="difficulty-bar">
                        {(['beginner', 'intermediate', 'expert'] as const).map(d => (
                            <button
                                key={d}
                                className={`diff-btn${settings.difficulty === d ? ' active' : ''}`}
                                onClick={() => {
                                    const next = { ...settings, difficulty: d as Difficulty }
                                    setSettings(next)
                                    save(STORAGE_KEYS.settings, next)
                                    dispatch({ type: 'RESET', settings: next })
                                    setDefuseMode(false)
                                }}
                            >
                                {d === 'beginner' ? 'Easy' : d === 'intermediate' ? 'Medium' : 'Hard'}
                            </button>
                        ))}
                    </div>
                    <div className="toolbar-right">
                        {shieldActive && (
                            <span title="Shield active — absorbs 1 mine hit" style={{ fontSize: 18, lineHeight: 1 }}>🛡️</span>
                        )}
                        {defuseMode && (
                            <span style={{ fontSize: 11, color: 'var(--n3)', fontWeight: 600 }}>Click mine to defuse</span>
                        )}
                    </div>
                </div>

                {/* Board */}
                <div className="board-wrapper">
                    <div
                        className="board"
                        style={{
                            gridTemplateColumns: `repeat(${config.cols}, ${cSize}px)`,
                            gridTemplateRows: `repeat(${config.rows}, ${cSize}px)`,
                        }}
                        role="grid"
                        aria-label="Minesweeper board"
                    >
                        {board.map((row, ri) =>
                            row.map((cell, ci) => (
                                <CellView
                                    key={`${ri}-${ci}`}
                                    cell={cell}
                                    row={ri}
                                    col={ci}
                                    cSize={cSize}
                                    scanActive={scanActive}
                                    onReveal={handleReveal}
                                    onFlag={handleFlag}
                                    onChord={handleChord}
                                    phase={phase}
                                    defuseMode={defuseMode}
                                />
                            ))
                        )}
                    </div>

                    {/* Win/Lose overlay */}
                    {isOver && (
                        <div className="board-overlay">
                            <div className="overlay-emoji">{phase === 'won' ? '🎉' : '💥'}</div>
                            <div className="overlay-title">{phase === 'won' ? 'You won!' : 'Game over'}</div>
                            {phase === 'won' && elapsed > 0 && (
                                <div className="overlay-time">{formatTime(elapsed)}</div>
                            )}
                            <div className="overlay-subtitle">
                                {phase === 'won'
                                    ? `${config.rows}×${config.cols} · ${config.mines} mines cleared`
                                    : 'Better luck next time!'}
                            </div>
                            <button className="overlay-btn" onClick={newGame}>
                                Play Again
                            </button>
                        </div>
                    )}
                </div>

                {/* Power-ups panel (super mode only) */}
                {settings.superMode && (
                    <div className="powerups-panel">
                        {(['reveal-safe', 'shield', 'scan', 'defuse'] as PowerUpType[]).map(pu => (
                            <button
                                key={pu}
                                className={`powerup-btn${defuseMode && pu === 'defuse' ? ' active' : ''}`}
                                disabled={phase !== 'running' || powerUps[pu] <= 0}
                                onClick={() => handlePowerUp(pu)}
                                title={POWERUP_DESCRIPTIONS[pu]}
                                aria-label={`${POWERUP_LABELS[pu]} (${powerUps[pu]} left)`}
                            >
                                <span className="pu-emoji">{POWERUP_EMOJIS[pu]}</span>
                                <span>{POWERUP_LABELS[pu]}</span>
                                <span className="powerup-badge">{powerUps[pu]}</span>
                            </button>
                        ))}
                    </div>
                )}

                {/* Idle hint */}
                {phase === 'idle' && (
                    <p style={{ fontSize: 12, color: 'var(--text-dim)', textAlign: 'center', marginTop: 12 }}>
                        Click any cell to begin · Right-click / long-press to flag
                    </p>
                )}
            </div>

            {/* Modals */}
            {settingsOpen && (
                <SettingsModal
                    settings={settings}
                    onSave={applySettings}
                    onClose={() => setSettingsOpen(false)}
                />
            )}
            {statsOpen && (
                <StatsModal
                    stats={stats}
                    onClose={() => setStatsOpen(false)}
                    onReset={() => {
                        setStats(DEFAULT_STATS)
                        save(STORAGE_KEYS.stats, DEFAULT_STATS)
                    }}
                />
            )}
            {rulesOpen && (
                <RulesModal
                    onClose={() => setRulesOpen(false)}
                />
            )}
        </div>
    )
}
