import type { Cell, CellState, BoardConfig, Difficulty, GameSettings } from './types'
import { DIFFICULTY_CONFIGS } from './types'

// ── Board creation ─────────────────────────────────────────────────────────

export function getBoardConfig(settings: GameSettings): BoardConfig {
    if (settings.difficulty === 'custom') {
        return {
            rows: Math.max(5, Math.min(30, settings.customRows)),
            cols: Math.max(5, Math.min(50, settings.customCols)),
            mines: Math.max(1, Math.min(settings.customRows * settings.customCols - 9, settings.customMines)),
        }
    }
    return DIFFICULTY_CONFIGS[settings.difficulty as Exclude<Difficulty, 'custom'>]
}

export function createEmptyBoard(rows: number, cols: number): Cell[][] {
    return Array.from({ length: rows }, () =>
        Array.from({ length: cols }, (): Cell => ({
            isMine: false,
            state: 'hidden' as CellState,
            adjacentMines: 0,
        }))
    )
}

/** Place mines after first click; first-click cell and its neighbours are safe */
export function placeMines(
    board: Cell[][],
    rows: number,
    cols: number,
    mineCount: number,
    safeRow: number,
    safeCol: number,
): Cell[][] {
    const next = board.map(row => row.map(cell => ({ ...cell })))

    // Build safe zone around first click
    const safe = new Set<string>()
    for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
            const r = safeRow + dr, c = safeCol + dc
            if (r >= 0 && r < rows && c >= 0 && c < cols) {
                safe.add(`${r},${c}`)
            }
        }
    }

    // Gather eligible positions
    const candidates: [number, number][] = []
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            if (!safe.has(`${r},${c}`)) candidates.push([r, c])
        }
    }

    // Fisher-Yates shuffle and take first mineCount
    for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]]
    }

    const placed = candidates.slice(0, Math.min(mineCount, candidates.length))
    for (const [r, c] of placed) {
        next[r][c] = { ...next[r][c], isMine: true }
    }

// Calculate adjacent counts
    return calculateAdjacent(next, rows, cols)
}

export function calculateAdjacent(board: Cell[][], rows: number, cols: number): Cell[][] {
    const next = board.map(row => row.map(cell => ({ ...cell })))
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            if (!next[r][c].isMine) {
                let count = 0
                for (let dr = -1; dr <= 1; dr++) {
                    for (let dc = -1; dc <= 1; dc++) {
                        if (dr === 0 && dc === 0) continue
                        const nr = r + dr, nc = c + dc
                        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && next[nr][nc].isMine) {
                            count++
                        }
                    }
                }
                next[r][c] = { ...next[r][c], adjacentMines: count }
            }
        }
    }
    return next
}

// ── Reveal logic ───────────────────────────────────────────────────────────

/** Flood-fill reveal for empty (0-adjacent) cells */
export function revealCells(
    board: Cell[][],
    rows: number,
    cols: number,
    startRow: number,
    startCol: number,
): Cell[][] {
    const next = board.map(row => row.map(cell => ({ ...cell })))
    const cell = next[startRow][startCol]

    if (cell.state !== 'hidden' && cell.state !== 'question') return next
    if (cell.isMine) {
        // Reveal this mine only (caller handles game-over)
        next[startRow][startCol] = { ...cell, state: 'revealed' }
        return next
    }

    const queue: [number, number][] = [[startRow, startCol]]
    const visited = new Set<string>([`${startRow},${startCol}`])

    while (queue.length > 0) {
        const [r, c] = queue.shift()!
        next[r][c] = { ...next[r][c], state: 'revealed' }

        if (next[r][c].adjacentMines === 0) {
            for (let dr = -1; dr <= 1; dr++) {
                for (let dc = -1; dc <= 1; dc++) {
                    if (dr === 0 && dc === 0) continue
                    const nr = r + dr, nc = c + dc
                    const key = `${nr},${nc}`
                    if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !visited.has(key)) {
                        const neighbour = next[nr][nc]
                        if ((neighbour.state === 'hidden' || neighbour.state === 'question') && !neighbour.isMine) {
                            visited.add(key)
                            queue.push([nr, nc])
                        }
                    }
                }
            }
        }
    }

    return next
}

/** Chord reveal: if a revealed number cell has exactly that many flags around it, reveal all other hidden neighbours */
export function chordReveal(
    board: Cell[][],
    rows: number,
    cols: number,
    row: number,
    col: number,
): { board: Cell[][], hitMine: boolean } {
    const cell = board[row][col]
    if (cell.state !== 'revealed' || cell.adjacentMines === 0) return { board, hitMine: false }

    let flagCount = 0
    const hiddenNeighbours: [number, number][] = []

    for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue
            const nr = row + dr, nc = col + dc
            if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
                if (board[nr][nc].state === 'flagged') flagCount++
                if (board[nr][nc].state === 'hidden' || board[nr][nc].state === 'question') hiddenNeighbours.push([nr, nc])
            }
        }
    }

    if (flagCount !== cell.adjacentMines) return { board, hitMine: false }

    let next = board
    let hitMine = false
    for (const [r, c] of hiddenNeighbours) {
        if (next[r][c].isMine) {
            hitMine = true
            next = next.map((row, ri) => row.map((cl, ci) =>
                ri === r && ci === c ? { ...cl, state: 'revealed' as CellState } : cl
            ))
        } else {
            next = revealCells(next, rows, cols, r, c)
        }
    }

    return { board: next, hitMine }
}

// ── Win / loss detection ───────────────────────────────────────────────────

export function checkWin(board: Cell[][], rows: number, cols: number): boolean {
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const cell = board[r][c]
            if (!cell.isMine && cell.state !== 'revealed') return false
        }
    }
    return true
}

export function revealAllMines(board: Cell[][], _rows?: number, _cols?: number): Cell[][] {
    return board.map(row =>
        row.map(cell =>
            cell.isMine && cell.state !== 'flagged'
                ? { ...cell, state: 'revealed' as CellState }
                : cell
        )
    )
}

// ── Flag / toggle ──────────────────────────────────────────────────────────

export function toggleFlag(
    board: Cell[][],
    row: number,
    col: number,
    allowQuestion: boolean,
): Cell[][] {
    const cell = board[row][col]
    if (cell.state === 'revealed') return board

    const stateMap: Record<CellState, CellState> = allowQuestion
        ? { hidden: 'flagged', flagged: 'question', question: 'hidden', revealed: 'revealed' }
        : { hidden: 'flagged', flagged: 'hidden', question: 'hidden', revealed: 'revealed' }

    return board.map((r, ri) =>
        r.map((c, ci) =>
            ri === row && ci === col
                ? { ...c, state: stateMap[c.state] }
                : c
        )
    )
}

// ── Power-up helpers ───────────────────────────────────────────────────────

/** Find a random hidden non-mine cell for the "reveal-safe" power-up */
export function findSafeCell(board: Cell[][], rows: number, cols: number): [number, number] | null {
    const candidates: [number, number][] = []
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            if (!board[r][c].isMine && board[r][c].state === 'hidden') {
                candidates.push([r, c])
            }
        }
    }
    if (candidates.length === 0) return null
    return candidates[Math.floor(Math.random() * candidates.length)]
}

/** Flag all mines */
export function flagAllMines(board: Cell[][], _rows?: number, _cols?: number): Cell[][] {
    return board.map(row =>
        row.map(cell =>
            cell.isMine && cell.state === 'hidden'
                ? { ...cell, state: 'flagged' as CellState }
                : cell
        )
    )
}

// ── Counting helpers ───────────────────────────────────────────────────────

export function countFlags(board: Cell[][], rows: number, cols: number): number {
    let count = 0
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            if (board[r][c].state === 'flagged') count++
        }
    }
    return count
}

export function countRevealed(board: Cell[][], rows: number, cols: number): number {
    let count = 0
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            if (board[r][c].state === 'revealed') count++
        }
    }
    return count
}
