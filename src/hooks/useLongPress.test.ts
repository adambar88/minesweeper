import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type React from 'react'
import {
    createLongPressHandlers,
    createLongPressRefs,
    type UseLongPressOptions,
} from './useLongPress'

describe('useLongPress hook and gesture handlers', () => {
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

    it('triggers onLongPress on touch devices after 400ms threshold', () => {
        const onLongPress = vi.fn()
        const onClick = vi.fn()
        const { handlers } = setupHandlers({ threshold: 400, onLongPress, onClick })

        const event = createMockPointerEvent({ pointerType: 'touch', clientX: 50, clientY: 50 })
        handlers.onPointerDown(event)

        // 350ms elapsed — should not have triggered yet
        vi.advanceTimersByTime(350)
        expect(onLongPress).not.toHaveBeenCalled()

        // 400ms reached — long press fires
        vi.advanceTimersByTime(50)
        expect(onLongPress).toHaveBeenCalledTimes(1)
        expect(onLongPress).toHaveBeenCalledWith(event)
    })

    it('suppresses onClick / tap reveal when long-press flag was triggered', () => {
        const onLongPress = vi.fn()
        const onClick = vi.fn()
        const { handlers } = setupHandlers({ threshold: 400, onLongPress, onClick })

        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'touch', clientX: 50, clientY: 50 }))
        vi.advanceTimersByTime(400)
        expect(onLongPress).toHaveBeenCalledTimes(1)

        handlers.onPointerUp(createMockPointerEvent({ pointerType: 'touch', clientX: 50, clientY: 50 }))

        const clickEvent = createMockMouseEvent()
        handlers.onClick(clickEvent)

        // onClick callback should NOT be invoked (prevents accidental reveal after flag)
        expect(onClick).not.toHaveBeenCalled()
        expect(clickEvent.preventDefault).toHaveBeenCalled()
        expect(clickEvent.stopPropagation).toHaveBeenCalled()
    })

    it('suppresses duplicate onContextMenu on mobile touch after long-press flag', () => {
        const onLongPress = vi.fn()
        const onContextMenu = vi.fn()
        const { handlers } = setupHandlers({ threshold: 400, onLongPress, onContextMenu })

        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'touch', clientX: 50, clientY: 50 }))
        vi.advanceTimersByTime(400)
        expect(onLongPress).toHaveBeenCalledTimes(1)

        const contextMenuEvent = createMockMouseEvent()
        handlers.onContextMenu(contextMenuEvent)

        // Duplicate onContextMenu call on mobile is suppressed
        expect(onContextMenu).not.toHaveBeenCalled()
        expect(contextMenuEvent.preventDefault).toHaveBeenCalled()
    })

    it('allows tap (quick release) to trigger reveal onClick', () => {
        const onLongPress = vi.fn()
        const onClick = vi.fn()
        const { handlers } = setupHandlers({ threshold: 400, onLongPress, onClick })

        // User taps down and releases after 120ms
        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'touch', clientX: 50, clientY: 50 }))
        vi.advanceTimersByTime(120)
        handlers.onPointerUp(createMockPointerEvent({ pointerType: 'touch', clientX: 50, clientY: 50 }))

        // Timer is cleared, advancing past 400ms does NOT trigger long press
        vi.advanceTimersByTime(300)
        expect(onLongPress).not.toHaveBeenCalled()

        // Standard click event fires on tap release
        const clickEvent = createMockMouseEvent()
        handlers.onClick(clickEvent)
        expect(onClick).toHaveBeenCalledTimes(1)
        expect(clickEvent.preventDefault).not.toHaveBeenCalled()
    })

    it('cancels long-press timer and cancels reveal when pointer moves beyond tolerance (>10px)', () => {
        const onLongPress = vi.fn()
        const onClick = vi.fn()
        const { handlers } = setupHandlers({ threshold: 400, moveTolerance: 10, onLongPress, onClick })

        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'touch', clientX: 50, clientY: 50 }))
        vi.advanceTimersByTime(200)

        // User drags finger 15px to the right (scrolling/swiping gesture)
        handlers.onPointerMove(createMockPointerEvent({ pointerType: 'touch', clientX: 65, clientY: 50 }))

        // Advance remaining time
        vi.advanceTimersByTime(300)

        // Long press must NOT have triggered
        expect(onLongPress).not.toHaveBeenCalled()

        // And subsequent click must NOT reveal
        handlers.onPointerUp(createMockPointerEvent({ pointerType: 'touch', clientX: 65, clientY: 50 }))
        const clickEvent = createMockMouseEvent()
        handlers.onClick(clickEvent)
        expect(onClick).not.toHaveBeenCalled()
        expect(clickEvent.preventDefault).toHaveBeenCalled()
    })

    it('does not cancel long-press timer for micro-movements within tolerance (<=10px)', () => {
        const onLongPress = vi.fn()
        const onClick = vi.fn()
        const { handlers } = setupHandlers({ threshold: 400, moveTolerance: 10, onLongPress, onClick })

        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'touch', clientX: 50, clientY: 50 }))
        vi.advanceTimersByTime(200)

        // Micro-tremor 3px
        handlers.onPointerMove(createMockPointerEvent({ pointerType: 'touch', clientX: 52, clientY: 51 }))

        // Advance to 400ms
        vi.advanceTimersByTime(200)

        // Long press triggers normally
        expect(onLongPress).toHaveBeenCalledTimes(1)
    })

    it('cancels long-press on pointercancel', () => {
        const onLongPress = vi.fn()
        const { handlers } = setupHandlers({ threshold: 400, onLongPress })

        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'touch', clientX: 50, clientY: 50 }))
        vi.advanceTimersByTime(200)

        // System interrupts gesture (e.g. notification or scroll lock)
        handlers.onPointerCancel(createMockPointerEvent({ pointerType: 'touch' }))

        vi.advanceTimersByTime(300)
        expect(onLongPress).not.toHaveBeenCalled()
    })

    it('ignores mouse pointers for long-press timer (desktop behavior preserved)', () => {
        const onLongPress = vi.fn()
        const onClick = vi.fn()
        const onContextMenu = vi.fn()
        const { handlers } = setupHandlers({ threshold: 400, onLongPress, onClick, onContextMenu })

        // Mouse click
        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'mouse', clientX: 50, clientY: 50 }))
        vi.advanceTimersByTime(500)

        // Long-press should NOT be triggered on mouse
        expect(onLongPress).not.toHaveBeenCalled()

        // Normal left click works immediately
        const clickEvent = createMockMouseEvent()
        handlers.onClick(clickEvent)
        expect(onClick).toHaveBeenCalledTimes(1)

        // Normal right click (contextmenu) works immediately
        const contextMenuEvent = createMockMouseEvent()
        handlers.onContextMenu(contextMenuEvent)
        expect(onContextMenu).toHaveBeenCalledTimes(1)
    })
})
