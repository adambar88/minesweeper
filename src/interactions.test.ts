import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
    createEmptyBoard, toggleFlag, revealCells,
} from './gameLogic'

describe('Cell Gesture & Flagging Interactions', () => {
    beforeEach(() => {
        vi.useFakeTimers()
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    interface CellSimulationState {
        board: ReturnType<typeof createEmptyBoard>
        phase: 'idle' | 'running' | 'won' | 'lost'
    }

    function createCellSimulator() {
        const state: CellSimulationState = {
            board: createEmptyBoard(9, 9),
            phase: 'running',
        }

        const onFlag = vi.fn((row: number, col: number) => {
            state.board = toggleFlag(state.board, row, col, false)
        })

        const onReveal = vi.fn((row: number, col: number) => {
            state.board = revealCells(state.board, 9, 9, row, col)
        })

        // Mimic Cell component gesture logic
        let timer: number | null = null
        let startPos: { x: number; y: number } | null = null
        let longPressTriggered = false

        const clearTimer = () => {
            if (timer !== null) {
                clearTimeout(timer)
                timer = null
            }
            startPos = null
        }

        const handlePointerDown = (e: { pointerType: string; clientX: number; clientY: number }, row: number, col: number) => {
            if (e.pointerType !== 'touch') return
            clearTimer()
            longPressTriggered = false
            startPos = { x: e.clientX, y: e.clientY }

            timer = setTimeout(() => {
                longPressTriggered = true
                timer = null
                onFlag(row, col)
            }, 400) as unknown as number
        }

        const handlePointerMove = (e: { pointerType: string; clientX: number; clientY: number }) => {
            if (e.pointerType !== 'touch' || !startPos || timer === null) return
            const dist = Math.hypot(e.clientX - startPos.x, e.clientY - startPos.y)
            if (dist > 10) {
                clearTimer()
            }
        }

        const handlePointerUp = (e: { pointerType: string }) => {
            if (e.pointerType !== 'touch') return
            clearTimer()
        }

        const handleClick = (e: { preventDefault: () => void; stopPropagation: () => void }, row: number, col: number) => {
            if (longPressTriggered) {
                e.preventDefault()
                e.stopPropagation()
                longPressTriggered = false
                return
            }
            onReveal(row, col)
        }

        const handleContextMenu = (e: { preventDefault: () => void }, row: number, col: number) => {
            e.preventDefault()
            onFlag(row, col)
        }

        return {
            state,
            onFlag,
            onReveal,
            handlePointerDown,
            handlePointerMove,
            handlePointerUp,
            handleClick,
            handleContextMenu,
        }
    }

    it('long-press on touch flags the cell after 400ms without revealing it', () => {
        const sim = createCellSimulator()
        expect(sim.state.board[2][3].state).toBe('hidden')

        // User touches cell [2, 3]
        sim.handlePointerDown({ pointerType: 'touch', clientX: 100, clientY: 100 }, 2, 3)

        // Before 400ms, not flagged yet
        vi.advanceTimersByTime(300)
        expect(sim.onFlag).not.toHaveBeenCalled()
        expect(sim.state.board[2][3].state).toBe('hidden')

        // Reach 400ms
        vi.advanceTimersByTime(100)
        expect(sim.onFlag).toHaveBeenCalledWith(2, 3)
        expect(sim.state.board[2][3].state).toBe('flagged')

        // Release finger and click event fires
        sim.handlePointerUp({ pointerType: 'touch' })
        const fakeClickEvent = { preventDefault: vi.fn(), stopPropagation: vi.fn() }
        sim.handleClick(fakeClickEvent, 2, 3)

        // Reveal must NOT have been called
        expect(sim.onReveal).not.toHaveBeenCalled()
        expect(sim.state.board[2][3].state).toBe('flagged')
    })

    it('desktop right-click flags the cell immediately via contextmenu', () => {
        const sim = createCellSimulator()
        const fakeContextMenuEvent = { preventDefault: vi.fn() }

        // Right-click cell [4, 4]
        sim.handleContextMenu(fakeContextMenuEvent, 4, 4)

        expect(fakeContextMenuEvent.preventDefault).toHaveBeenCalled()
        expect(sim.onFlag).toHaveBeenCalledWith(4, 4)
        expect(sim.state.board[4][4].state).toBe('flagged')
        expect(sim.onReveal).not.toHaveBeenCalled()
    })

    it('quick tap on touch reveals the cell without flagging', () => {
        const sim = createCellSimulator()
        expect(sim.state.board[1][1].state).toBe('hidden')

        // Tap cell [1, 1] for 150ms
        sim.handlePointerDown({ pointerType: 'touch', clientX: 150, clientY: 150 }, 1, 1)
        vi.advanceTimersByTime(150)
        sim.handlePointerUp({ pointerType: 'touch' })

        // Timer cleared, advance time further
        vi.advanceTimersByTime(300)
        expect(sim.onFlag).not.toHaveBeenCalled()

        // Tap triggers click event
        const fakeClickEvent = { preventDefault: vi.fn(), stopPropagation: vi.fn() }
        sim.handleClick(fakeClickEvent, 1, 1)

        expect(sim.onReveal).toHaveBeenCalledWith(1, 1)
        expect(sim.state.board[1][1].state).toBe('revealed')
    })

    it('moving/swiping finger during touch cancels long-press flag', () => {
        const sim = createCellSimulator()
        expect(sim.state.board[0][0].state).toBe('hidden')

        // Touch starts at (50, 50)
        sim.handlePointerDown({ pointerType: 'touch', clientX: 50, clientY: 50 }, 0, 0)
        vi.advanceTimersByTime(200)

        // User drags finger to (75, 50) — deltaX = 25px > 10px tolerance
        sim.handlePointerMove({ pointerType: 'touch', clientX: 75, clientY: 50 })

        // 400ms elapses
        vi.advanceTimersByTime(300)

        // Long press was cancelled by movement
        expect(sim.onFlag).not.toHaveBeenCalled()
        expect(sim.state.board[0][0].state).toBe('hidden')
    })
})
