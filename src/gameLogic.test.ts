import { describe, it, expect } from 'vitest'
import {
    createEmptyBoard, placeMines, revealCells, chordReveal,
    checkWin, toggleFlag, countFlags, findSafeCell,
    revealAllMines, getBoardConfig, flagAllMines, calculateAdjacent,
} from './gameLogic'
import type { GameSettings } from './types'

// ── Helpers ────────────────────────────────────────────────────────────────

function defaultSettings(overrides: Partial<GameSettings> = {}): GameSettings {
    return {
        difficulty: 'beginner',
        customRows: 9,
        customCols: 9,
        customMines: 10,
        soundEnabled: false,
        theme: 'dark',
        superMode: false,
        questionMarks: false,
        ...overrides,
    }
}

// ── createEmptyBoard ───────────────────────────────────────────────────────

describe('createEmptyBoard', () => {
    it('creates correct dimensions', () => {
        const board = createEmptyBoard(9, 9)
        expect(board.length).toBe(9)
        expect(board[0].length).toBe(9)
    })

    it('all cells start hidden with no mines', () => {
        const board = createEmptyBoard(5, 5)
        for (const row of board) {
            for (const cell of row) {
                expect(cell.state).toBe('hidden')
                expect(cell.isMine).toBe(false)
                expect(cell.adjacentMines).toBe(0)
            }
        }
    })
})

// ── placeMines ─────────────────────────────────────────────────────────────

describe('placeMines', () => {
    it('places the correct number of mines', () => {
        const board = createEmptyBoard(9, 9)
        const result = placeMines(board, 9, 9, 10, 4, 4)
        const mineCount = result.flat().filter(c => c.isMine).length
        expect(mineCount).toBe(10)
    })

    it('does not place mines on the first-click cell', () => {
        const board = createEmptyBoard(9, 9)
        const result = placeMines(board, 9, 9, 10, 0, 0)
        expect(result[0][0].isMine).toBe(false)
    })

    it('does not place mines in the safe zone around first click', () => {
        const board = createEmptyBoard(9, 9)
        const result = placeMines(board, 9, 9, 10, 4, 4)
        for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
                expect(result[4 + dr][4 + dc].isMine).toBe(false)
            }
        }
    })

    it('calculates adjacent mine counts', () => {
        // Place mines only at known positions and verify adjacent counts
        const board = createEmptyBoard(3, 3)
        // Manually set a mine at [0,0]
        board[0][0] = { ...board[0][0], isMine: true }
        // Re-run adjacent calc via placeMines with 0 mines (no new mines placed)
        // Instead, test via normal flow
        const big = createEmptyBoard(9, 9)
        const result = placeMines(big, 9, 9, 10, 4, 4)
        for (let r = 0; r < 9; r++) {
            for (let c = 0; c < 9; c++) {
                if (!result[r][c].isMine) {
                    // adjacentMines must be 0-8
                    expect(result[r][c].adjacentMines).toBeGreaterThanOrEqual(0)
                    expect(result[r][c].adjacentMines).toBeLessThanOrEqual(8)
                }
            }
        }
    })
})

// ── revealCells ────────────────────────────────────────────────────────────

describe('revealCells', () => {
    it('reveals a single numbered cell', () => {
        // Build a board where [0][0] has 1 adjacent mine
        const board = createEmptyBoard(3, 3)
        // Mines at [0][2] manually — we test revealCells directly
        // Set [0][0] adjacentMines = 1
        board[0][0] = { ...board[0][0], adjacentMines: 1 }
        board[0][2] = { ...board[0][2], isMine: true }

        const result = revealCells(board, 3, 3, 0, 0)
        expect(result[0][0].state).toBe('revealed')
        // Should NOT flood-fill because adjacentMines > 0
        expect(result[0][1].state).toBe('hidden')
    })

    it('flood-fills from empty cell', () => {
        // All cells safe, no mines = adjacentMines 0 everywhere
        const board = createEmptyBoard(3, 3)
        const result = revealCells(board, 3, 3, 1, 1)
        const revealedCount = result.flat().filter(c => c.state === 'revealed').length
        expect(revealedCount).toBe(9) // entire 3x3 board
    })

    it('does not reveal flagged cells', () => {
        const board = createEmptyBoard(3, 3)
        board[0][0] = { ...board[0][0], state: 'flagged' }
        const result = revealCells(board, 3, 3, 0, 0)
        // Flagged cell starts, flood-fill skips it
        expect(result[0][0].state).toBe('flagged')
    })

    it('returns unchanged board if cell already revealed', () => {
        const board = createEmptyBoard(3, 3)
        board[1][1] = { ...board[1][1], state: 'revealed' }
        const result = revealCells(board, 3, 3, 1, 1)
        expect(result).toEqual(board)
    })
})

// ── chordReveal ────────────────────────────────────────────────────────────

describe('chordReveal', () => {
    it('does nothing on a hidden cell', () => {
        const board = createEmptyBoard(3, 3)
        const { board: result, hitMine } = chordReveal(board, 3, 3, 1, 1)
        expect(result).toEqual(board)
        expect(hitMine).toBe(false)
    })

    it('does nothing if flag count does not match adjacentMines', () => {
        const board = createEmptyBoard(3, 3)
        board[1][1] = { ...board[1][1], state: 'revealed', adjacentMines: 2 }
        board[0][0] = { ...board[0][0], state: 'flagged' }
        const { board: result, hitMine } = chordReveal(board, 3, 3, 1, 1)
        expect(hitMine).toBe(false)
        expect(result[0][1].state).toBe('hidden')
    })

    it('reveals hidden neighbours when flags match', () => {
        const board = createEmptyBoard(3, 3)
        board[1][1] = { ...board[1][1], state: 'revealed', adjacentMines: 1 }
        board[0][0] = { ...board[0][0], state: 'flagged', isMine: true }
        const { board: result, hitMine } = chordReveal(board, 3, 3, 1, 1)
        expect(hitMine).toBe(false)
        // At least some hidden neighbours should now be revealed
        const revealed = result.flat().filter(c => c.state === 'revealed').length
        expect(revealed).toBeGreaterThan(1)
    })

    it('detects mine hit during chord reveal', () => {
        const board = createEmptyBoard(3, 3)
        // Cell [1][1] has adjacentMines=1, flagged wrong cell, mine at [0][1]
        board[1][1] = { ...board[1][1], state: 'revealed', adjacentMines: 1 }
        board[0][0] = { ...board[0][0], state: 'flagged' } // wrong flag (not a mine)
        board[0][1] = { ...board[0][1], isMine: true }    // real mine, hidden
        const { hitMine } = chordReveal(board, 3, 3, 1, 1)
        expect(hitMine).toBe(true)
    })
})

// ── checkWin ───────────────────────────────────────────────────────────────

describe('checkWin', () => {
    it('returns false when some safe cells are hidden', () => {
        const board = createEmptyBoard(2, 2)
        board[0][0] = { ...board[0][0], isMine: true }
        const result = checkWin(board, 2, 2)
        expect(result).toBe(false)
    })

    it('returns true when all safe cells are revealed', () => {
        const board = createEmptyBoard(2, 2)
        board[0][0] = { ...board[0][0], isMine: true }
        board[0][1] = { ...board[0][1], state: 'revealed' }
        board[1][0] = { ...board[1][0], state: 'revealed' }
        board[1][1] = { ...board[1][1], state: 'revealed' }
        expect(checkWin(board, 2, 2)).toBe(true)
    })
})

// ── toggleFlag ─────────────────────────────────────────────────────────────

describe('toggleFlag', () => {
    it('toggles hidden → flagged', () => {
        const board = createEmptyBoard(2, 2)
        const result = toggleFlag(board, 0, 0, false)
        expect(result[0][0].state).toBe('flagged')
    })

    it('toggles flagged → hidden (no question marks)', () => {
        const board = createEmptyBoard(2, 2)
        board[0][0] = { ...board[0][0], state: 'flagged' }
        const result = toggleFlag(board, 0, 0, false)
        expect(result[0][0].state).toBe('hidden')
    })

    it('cycles hidden → flagged → question → hidden with question marks on', () => {
        let board = createEmptyBoard(2, 2)
        board = toggleFlag(board, 0, 0, true)
        expect(board[0][0].state).toBe('flagged')
        board = toggleFlag(board, 0, 0, true)
        expect(board[0][0].state).toBe('question')
        board = toggleFlag(board, 0, 0, true)
        expect(board[0][0].state).toBe('hidden')
    })

    it('does not toggle a revealed cell', () => {
        const board = createEmptyBoard(2, 2)
        board[0][0] = { ...board[0][0], state: 'revealed' }
        const result = toggleFlag(board, 0, 0, false)
        expect(result[0][0].state).toBe('revealed')
    })
})

// ── countFlags ─────────────────────────────────────────────────────────────

describe('countFlags', () => {
    it('counts zero flags on fresh board', () => {
        const board = createEmptyBoard(3, 3)
        expect(countFlags(board, 3, 3)).toBe(0)
    })

    it('counts flags correctly', () => {
        const board = createEmptyBoard(3, 3)
        board[0][0] = { ...board[0][0], state: 'flagged' }
        board[1][1] = { ...board[1][1], state: 'flagged' }
        expect(countFlags(board, 3, 3)).toBe(2)
    })
})

// ── findSafeCell ───────────────────────────────────────────────────────────

describe('findSafeCell', () => {
    it('returns null when no safe cells exist', () => {
        const board = createEmptyBoard(2, 2)
        board.forEach(row => row.forEach((_, ci, arr) => { arr[ci] = { ...arr[ci], isMine: true } }))
        expect(findSafeCell(board, 2, 2)).toBeNull()
    })

    it('returns a valid safe cell', () => {
        const board = createEmptyBoard(2, 2)
        board[0][0] = { ...board[0][0], isMine: true }
        const result = findSafeCell(board, 2, 2)
        expect(result).not.toBeNull()
        const [r, c] = result!
        expect(board[r][c].isMine).toBe(false)
    })
})

// ── revealAllMines ─────────────────────────────────────────────────────────

describe('revealAllMines', () => {
    it('reveals all hidden mines', () => {
        const board = createEmptyBoard(2, 2)
        board[0][0] = { ...board[0][0], isMine: true }
        board[1][1] = { ...board[1][1], isMine: true }
        const result = revealAllMines(board, 2, 2)
        expect(result[0][0].state).toBe('revealed')
        expect(result[1][1].state).toBe('revealed')
    })

    it('does not un-flag correctly flagged mines', () => {
        const board = createEmptyBoard(2, 2)
        board[0][0] = { ...board[0][0], isMine: true, state: 'flagged' }
        const result = revealAllMines(board, 2, 2)
        expect(result[0][0].state).toBe('flagged')
    })
})

// ── getBoardConfig ─────────────────────────────────────────────────────────

describe('getBoardConfig', () => {
    it('returns beginner config', () => {
        const cfg = getBoardConfig(defaultSettings({ difficulty: 'beginner' }))
        expect(cfg).toEqual({ rows: 9, cols: 9, mines: 10 })
    })

    it('returns intermediate config', () => {
        const cfg = getBoardConfig(defaultSettings({ difficulty: 'intermediate' }))
        expect(cfg).toEqual({ rows: 16, cols: 16, mines: 40 })
    })

    it('returns expert config', () => {
        const cfg = getBoardConfig(defaultSettings({ difficulty: 'expert' }))
        expect(cfg).toEqual({ rows: 16, cols: 30, mines: 99 })
    })

    it('clamps custom config values', () => {
        const cfg = getBoardConfig(defaultSettings({
            difficulty: 'custom',
            customRows: 1,   // clamped to 5
            customCols: 100, // clamped to 50
            customMines: 1,
        }))
        expect(cfg.rows).toBe(5)
        expect(cfg.cols).toBe(50)
    })
})

// ── flagAllMines ───────────────────────────────────────────────────────────

describe('flagAllMines', () => {
    it('flags all hidden mines', () => {
        const board = createEmptyBoard(2, 2)
        board[0][0] = { ...board[0][0], isMine: true }
        const result = flagAllMines(board, 2, 2)
        expect(result[0][0].state).toBe('flagged')
    })

    it('does not change safe cells', () => {
        const board = createEmptyBoard(2, 2)
        board[0][0] = { ...board[0][0], isMine: true }
        const result = flagAllMines(board, 2, 2)
        expect(result[0][1].state).toBe('hidden')
    })
})

// ── calculateAdjacent ──────────────────────────────────────────────────────

describe('calculateAdjacent', () => {
    it('correctly calculates adjacent numbers when a mine is added or removed', () => {
        const board = createEmptyBoard(3, 3)
        board[1][1] = { ...board[1][1], isMine: true }

        const calculated = calculateAdjacent(board, 3, 3)
        expect(calculated[0][0].adjacentMines).toBe(1)
        expect(calculated[0][1].adjacentMines).toBe(1)
        expect(calculated[0][2].adjacentMines).toBe(1)
        expect(calculated[1][0].adjacentMines).toBe(1)
        expect(calculated[1][2].adjacentMines).toBe(1)
        expect(calculated[2][0].adjacentMines).toBe(1)
        expect(calculated[2][1].adjacentMines).toBe(1)
        expect(calculated[2][2].adjacentMines).toBe(1)

        // Now simulate defusing the mine (shield or defuse magnet)
        board[1][1] = { ...board[1][1], isMine: false }
        const defused = calculateAdjacent(board, 3, 3)
        for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
                expect(defused[r][c].adjacentMines).toBe(0)
            }
        }
    })
})

// ── Question Mark State Interactions ───────────────────────────────────────

describe('Question mark state interactions', () => {
    it('reveals question mark cells during empty flood fill', () => {
        const board = createEmptyBoard(3, 3)
        board[0][1] = { ...board[0][1], state: 'question' }
        const result = revealCells(board, 3, 3, 1, 1)

        expect(result[0][1].state).toBe('revealed')
        expect(result.flat().every(c => c.state === 'revealed')).toBe(true)
    })

    it('reveals question mark cells during chord reveal', () => {
        const board = createEmptyBoard(3, 3)
        board[1][1] = { ...board[1][1], state: 'revealed', adjacentMines: 1 }
        board[0][0] = { ...board[0][0], state: 'flagged', isMine: true }
        board[0][1] = { ...board[0][1], state: 'question' }

        const { board: result, hitMine } = chordReveal(board, 3, 3, 1, 1)
        expect(hitMine).toBe(false)
        expect(result[0][1].state).toBe('revealed')
    })
})

