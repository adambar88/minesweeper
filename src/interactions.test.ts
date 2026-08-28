import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type React from 'react'
import {
    createEmptyBoard, toggleFlag, revealCells,
} from './gameLogic'
import {
    createLongPressHandlers,
    createLongPressRefs,
    type UseLongPressOptions,
} from './hooks/useLongPress'

describe('Cell Gesture & Flagging Interactions', () => {
    beforeEach(() => {
        vi.useFakeTimers()
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    function createMockPointerEvent(overrides: Partial<React.PointerEvent<HTMLElement>> = {}): React.PointerEvent<HTMLElement> {
        return {
            pointerType: 'touch',
            clientX: 0,
            clientY: 0,
            preventDefault: vi.fn(),
            stopPropagation: vi.fn(),
            ...overrides,
        } as unknown as React.PointerEvent<HTMLElement>
    }

    function createMockMouseEvent(overrides: Partial<React.MouseEvent<HTMLElement>> = {}): React.MouseEvent<HTMLElement> {
        return {
            preventDefault: vi.fn(),
            stopPropagation: vi.fn(),
            ...overrides,
        } as unknown as React.MouseEvent<HTMLElement>
    }

    function setupHandlers(options: UseLongPressOptions) {
        const refs = createLongPressRefs()
        const handlers = createLongPressHandlers(options, refs)
        return { handlers, refs }
    }

    interface CellSimulationState {
        board: ReturnType<typeof createEmptyBoard>
        phase: 'idle' | 'running' | 'won' | 'lost'
    }

    function createCellSimulator(initialPhase: 'idle' | 'running' = 'running') {
        const state: CellSimulationState = {
            board: createEmptyBoard(9, 9),
            phase: initialPhase,
        }

        const onFlag = vi.fn((row: number, col: number) => {
            if (state.phase === 'running' || state.phase === 'idle') {
                state.board = toggleFlag(state.board, row, col, false)
            }
        })

        const onReveal = vi.fn((row: number, col: number) => {
            if (state.phase === 'idle') state.phase = 'running'
            state.board = revealCells(state.board, 9, 9, row, col)
        })

        const getHandlers = (row: number, col: number) => {
            const handleFlagAction = (e?: any) => {
                if (e?.preventDefault) e.preventDefault()
                if (state.phase === 'won' || state.phase === 'lost') return
                onFlag(row, col)
            }

            const handleClickAction = (e: any) => {
                e.preventDefault()
                if (state.phase === 'won' || state.phase === 'lost') return
                const cell = state.board[row][col]
                if (cell.state === 'hidden') onReveal(row, col)
            }

            return setupHandlers({
                threshold: 400,
                moveTolerance: 10,
                onLongPress: handleFlagAction,
                onClick: handleClickAction,
                onContextMenu: handleFlagAction,
            }).handlers
        }

        return {
            state,
            onFlag,
            onReveal,
            getHandlers,
        }
    }

    it('long-press on touch flags the cell after 400ms without revealing it', () => {
        const sim = createCellSimulator()
        const handlers = sim.getHandlers(2, 3)
        expect(sim.state.board[2][3].state).toBe('hidden')

        // User touches cell [2, 3]
        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'touch', clientX: 100, clientY: 100 }))

        // Before 400ms, not flagged yet
        vi.advanceTimersByTime(300)
        expect(sim.onFlag).not.toHaveBeenCalled()
        expect(sim.state.board[2][3].state).toBe('hidden')

        // Reach 400ms
        vi.advanceTimersByTime(100)
        expect(sim.onFlag).toHaveBeenCalledWith(2, 3)
        expect(sim.state.board[2][3].state).toBe('flagged')

        // Release finger and click event fires
        handlers.onPointerUp(createMockPointerEvent({ pointerType: 'touch', clientX: 100, clientY: 100 }))
        const fakeClickEvent = createMockMouseEvent()
        handlers.onClick(fakeClickEvent)

        // Reveal must NOT have been called
        expect(sim.onReveal).not.toHaveBeenCalled()
        expect(sim.state.board[2][3].state).toBe('flagged')
        expect(fakeClickEvent.preventDefault).toHaveBeenCalled()
    })

    it('long-press on touch flags the cell in idle game phase', () => {
        const sim = createCellSimulator('idle')
        const handlers = sim.getHandlers(0, 0)
        expect(sim.state.board[0][0].state).toBe('hidden')

        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'touch', clientX: 50, clientY: 50 }))
        vi.advanceTimersByTime(400)

        expect(sim.onFlag).toHaveBeenCalledWith(0, 0)
        expect(sim.state.board[0][0].state).toBe('flagged')
        expect(sim.onReveal).not.toHaveBeenCalled()
    })

    it('desktop right-click flags the cell immediately via contextmenu', () => {
        const sim = createCellSimulator()
        const handlers = sim.getHandlers(4, 4)
        const fakeContextMenuEvent = createMockMouseEvent()

        // Right-click cell [4, 4]
        handlers.onContextMenu(fakeContextMenuEvent)

        expect(fakeContextMenuEvent.preventDefault).toHaveBeenCalled()
        expect(sim.onFlag).toHaveBeenCalledWith(4, 4)
        expect(sim.state.board[4][4].state).toBe('flagged')
        expect(sim.onReveal).not.toHaveBeenCalled()
    })

    it('desktop left-click reveals the cell immediately', () => {
        const sim = createCellSimulator()
        const handlers = sim.getHandlers(1, 1)

        // Mouse pointerdown followed by click
        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'mouse', clientX: 100, clientY: 100 }))
        const fakeClickEvent = createMockMouseEvent()
        handlers.onClick(fakeClickEvent)

        expect(sim.onReveal).toHaveBeenCalledWith(1, 1)
        expect(sim.state.board[1][1].state).toBe('revealed')
        expect(sim.onFlag).not.toHaveBeenCalled()
    })

    it('quick tap on touch reveals the cell without flagging', () => {
        const sim = createCellSimulator()
        const handlers = sim.getHandlers(1, 1)
        expect(sim.state.board[1][1].state).toBe('hidden')

        // Tap cell [1, 1] for 150ms
        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'touch', clientX: 150, clientY: 150 }))
        vi.advanceTimersByTime(150)
        handlers.onPointerUp(createMockPointerEvent({ pointerType: 'touch', clientX: 150, clientY: 150 }))

        // Timer cleared, advance time further
        vi.advanceTimersByTime(300)
        expect(sim.onFlag).not.toHaveBeenCalled()

        // Tap triggers click event
        const fakeClickEvent = createMockMouseEvent()
        handlers.onClick(fakeClickEvent)

        expect(sim.onReveal).toHaveBeenCalledWith(1, 1)
        expect(sim.state.board[1][1].state).toBe('revealed')
    })

    it('moving/swiping finger during touch cancels long-press flag and cancels reveal', () => {
        const sim = createCellSimulator()
        const handlers = sim.getHandlers(0, 0)
        expect(sim.state.board[0][0].state).toBe('hidden')

        // Touch starts at (50, 50)
        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'touch', clientX: 50, clientY: 50 }))
        vi.advanceTimersByTime(200)

        // User drags finger to (75, 50) — deltaX = 25px > 10px tolerance
        handlers.onPointerMove(createMockPointerEvent({ pointerType: 'touch', clientX: 75, clientY: 50 }))

        // 400ms elapses
        vi.advanceTimersByTime(300)

        // Long press was cancelled by movement
        expect(sim.onFlag).not.toHaveBeenCalled()
        expect(sim.state.board[0][0].state).toBe('hidden')

        // Finger lifts and synthetic click fires
        handlers.onPointerUp(createMockPointerEvent({ pointerType: 'touch', clientX: 75, clientY: 50 }))
        const fakeClickEvent = createMockMouseEvent()
        handlers.onClick(fakeClickEvent)

        // Click reveal was cancelled due to drag movement
        expect(sim.onReveal).not.toHaveBeenCalled()
        expect(sim.state.board[0][0].state).toBe('hidden')
    })
})
