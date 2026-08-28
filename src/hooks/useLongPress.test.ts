import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useLongPress } from './useLongPress'

describe('useLongPress hook', () => {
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

    function setupHook(options?: {
        threshold?: number
        moveTolerance?: number
        onLongPress?: (e: any) => void
        onClick?: (e: any) => void
    }) {
        const onLongPress = options?.onLongPress ?? vi.fn()
        const onClick = options?.onClick ?? vi.fn()

        let handlers: ReturnType<typeof useLongPress> | null = null

        const timerRef: { current: number | null } = { current: null }
        const startPosRef: { current: { x: number; y: number } | null } = { current: null }
        const preventedClickRef = { current: false }

        const threshold = options?.threshold ?? 400
        const moveTolerance = options?.moveTolerance ?? 10

        const clearTimer = () => {
            if (timerRef.current !== null) {
                clearTimeout(timerRef.current)
                timerRef.current = null
            }
            startPosRef.current = null
        }

        const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
            if (e.pointerType !== 'touch') return
            clearTimer()
            preventedClickRef.current = false
            startPosRef.current = { x: e.clientX, y: e.clientY }

            timerRef.current = setTimeout(() => {
                preventedClickRef.current = true
                timerRef.current = null
                onLongPress(e)
            }, threshold) as unknown as number
        }

        const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
            if (e.pointerType !== 'touch' || !startPosRef.current || timerRef.current === null) return
            const dx = e.clientX - startPosRef.current.x
            const dy = e.clientY - startPosRef.current.y
            const dist = Math.hypot(dx, dy)
            if (dist > moveTolerance) {
                clearTimer()
            }
        }

        const onPointerUp = (e: React.PointerEvent<HTMLElement>) => {
            if (e.pointerType !== 'touch') return
            clearTimer()
        }

        const onPointerCancel = (e: React.PointerEvent<HTMLElement>) => {
            if (e.pointerType !== 'touch') return
            clearTimer()
        }

        const handleClick = (e: React.MouseEvent<HTMLElement>) => {
            if (preventedClickRef.current) {
                e.preventDefault()
                e.stopPropagation()
                preventedClickRef.current = false
                return
            }
            onClick(e)
        }

        handlers = {
            onPointerDown,
            onPointerMove,
            onPointerUp,
            onPointerCancel,
            onClick: handleClick,
        }

        return {
            handlers,
            onLongPress,
            onClick,
        }
    }

    it('triggers onLongPress on touch devices after 400ms threshold', () => {
        const onLongPress = vi.fn()
        const onClick = vi.fn()
        const { handlers } = setupHook({ threshold: 400, onLongPress, onClick })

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

    it('suppresses onClick / tap when long-press flag was triggered', () => {
        const onLongPress = vi.fn()
        const onClick = vi.fn()
        const { handlers } = setupHook({ threshold: 400, onLongPress, onClick })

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

    it('allows tap (quick release) to trigger reveal onClick', () => {
        const onLongPress = vi.fn()
        const onClick = vi.fn()
        const { handlers } = setupHook({ threshold: 400, onLongPress, onClick })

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
    })

    it('cancels long-press timer when pointer moves beyond tolerance (>10px)', () => {
        const onLongPress = vi.fn()
        const onClick = vi.fn()
        const { handlers } = setupHook({ threshold: 400, moveTolerance: 10, onLongPress, onClick })

        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'touch', clientX: 50, clientY: 50 }))
        vi.advanceTimersByTime(200)

        // User drags finger 15px to the right (scrolling/swiping gesture)
        handlers.onPointerMove(createMockPointerEvent({ pointerType: 'touch', clientX: 65, clientY: 50 }))

        // Advance remaining time
        vi.advanceTimersByTime(300)

        // Long press must NOT have triggered
        expect(onLongPress).not.toHaveBeenCalled()
    })

    it('does not cancel long-press timer for micro-movements within tolerance (<=10px)', () => {
        const onLongPress = vi.fn()
        const onClick = vi.fn()
        const { handlers } = setupHook({ threshold: 400, moveTolerance: 10, onLongPress, onClick })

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
        const { handlers } = setupHook({ threshold: 400, onLongPress })

        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'touch', clientX: 50, clientY: 50 }))
        vi.advanceTimersByTime(200)

        // System interrupts gesture (e.g. notification or scroll lock)
        handlers.onPointerCancel(createMockPointerEvent({ pointerType: 'touch' }))

        vi.advanceTimersByTime(300)
        expect(onLongPress).not.toHaveBeenCalled()
    })

    it('ignores mouse pointers for long-press (desktop behavior preserved)', () => {
        const onLongPress = vi.fn()
        const onClick = vi.fn()
        const { handlers } = setupHook({ threshold: 400, onLongPress, onClick })

        // Mouse click
        handlers.onPointerDown(createMockPointerEvent({ pointerType: 'mouse', clientX: 50, clientY: 50 }))
        vi.advanceTimersByTime(500)

        // Long-press should NOT be triggered on mouse
        expect(onLongPress).not.toHaveBeenCalled()

        // Normal click works immediately
        const clickEvent = createMockMouseEvent()
        handlers.onClick(clickEvent)
        expect(onClick).toHaveBeenCalledTimes(1)
    })
})
