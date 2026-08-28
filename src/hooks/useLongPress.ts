import { useRef, useCallback, useEffect } from 'react'

export interface UseLongPressOptions {
    /** Duration in ms to trigger long press (default: 400ms) */
    threshold?: number
    /** Maximum pointer movement in pixels before cancelling (default: 10px) */
    moveTolerance?: number
    /** Callback when long press is triggered */
    onLongPress: (e: React.PointerEvent<HTMLElement> | PointerEvent) => void
    /** Callback for normal tap / click */
    onClick?: (e: React.MouseEvent<HTMLElement>) => void
    /** Callback for context menu / right click */
    onContextMenu?: (e: React.MouseEvent<HTMLElement>) => void
}

export interface LongPressRefs {
    timerRef: { current: ReturnType<typeof setTimeout> | null }
    startPosRef: { current: { x: number; y: number } | null }
    isLongPressActiveRef: { current: boolean }
    preventedClickRef: { current: boolean }
    preventContextMenuRef: { current: boolean }
    hasMovedRef: { current: boolean }
}

export function createLongPressRefs(): LongPressRefs {
    return {
        timerRef: { current: null },
        startPosRef: { current: null },
        isLongPressActiveRef: { current: false },
        preventedClickRef: { current: false },
        preventContextMenuRef: { current: false },
        hasMovedRef: { current: false },
    }
}

export function createLongPressHandlers(
    options: UseLongPressOptions,
    refs: LongPressRefs,
    getCallbacks?: () => {
        onLongPress: (e: React.PointerEvent<HTMLElement> | PointerEvent) => void
        onClick?: (e: React.MouseEvent<HTMLElement>) => void
        onContextMenu?: (e: React.MouseEvent<HTMLElement>) => void
    }
) {
    const {
        threshold = 400,
        moveTolerance = 10,
    } = options

    const clearTimer = () => {
        if (refs.timerRef.current !== null) {
            clearTimeout(refs.timerRef.current)
            refs.timerRef.current = null
        }
        refs.startPosRef.current = null
        if (typeof window !== 'undefined') {
            window.removeEventListener('scroll', clearTimer)
        }
    }

    const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType !== 'touch' && e.pointerType !== 'pen') {
            return
        }

        clearTimer()
        refs.preventedClickRef.current = false
        refs.preventContextMenuRef.current = false
        refs.hasMovedRef.current = false
        refs.isLongPressActiveRef.current = false
        refs.startPosRef.current = { x: e.clientX, y: e.clientY }

        if (typeof window !== 'undefined') {
            window.addEventListener('scroll', clearTimer, { once: true, passive: true })
        }

        refs.timerRef.current = setTimeout(() => {
            refs.isLongPressActiveRef.current = true
            refs.preventedClickRef.current = true
            refs.preventContextMenuRef.current = true
            refs.timerRef.current = null
            if (typeof window !== 'undefined') {
                window.removeEventListener('scroll', clearTimer)
            }
            const cb = getCallbacks ? getCallbacks().onLongPress : options.onLongPress
            cb(e)
        }, threshold)
    }

    const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
        if ((e.pointerType !== 'touch' && e.pointerType !== 'pen') || !refs.startPosRef.current || refs.timerRef.current === null) {
            return
        }

        const dx = e.clientX - refs.startPosRef.current.x
        const dy = e.clientY - refs.startPosRef.current.y
        const distance = Math.hypot(dx, dy)

        if (distance > moveTolerance) {
            clearTimer()
            refs.hasMovedRef.current = true
        }
    }

    const onPointerUp = (e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType !== 'touch' && e.pointerType !== 'pen') {
            return
        }
        clearTimer()
    }

    const onPointerCancel = (e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType !== 'touch' && e.pointerType !== 'pen') {
            return
        }
        clearTimer()
    }

    const handleClick = (e: React.MouseEvent<HTMLElement>) => {
        if (refs.preventedClickRef.current || refs.hasMovedRef.current) {
            e.preventDefault()
            e.stopPropagation()
            refs.preventedClickRef.current = false
            refs.hasMovedRef.current = false
            return
        }

        const cb = getCallbacks ? getCallbacks().onClick : options.onClick
        if (cb) {
            cb(e)
        }
    }

    const handleContextMenu = (e: React.MouseEvent<HTMLElement>) => {
        e.preventDefault()
        e.stopPropagation()

        if (refs.preventContextMenuRef.current || refs.isLongPressActiveRef.current) {
            refs.preventContextMenuRef.current = false
            refs.isLongPressActiveRef.current = false
            return
        }

        const cb = getCallbacks ? getCallbacks().onContextMenu : options.onContextMenu
        if (cb) {
            cb(e)
        }
    }

    return {
        onPointerDown,
        onPointerMove,
        onPointerUp,
        onPointerCancel,
        onClick: handleClick,
        onContextMenu: handleContextMenu,
        clearTimer,
    }
}

export function useLongPress(options: UseLongPressOptions) {
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const startPosRef = useRef<{ x: number; y: number } | null>(null)
    const isLongPressActiveRef = useRef<boolean>(false)
    const preventedClickRef = useRef<boolean>(false)
    const preventContextMenuRef = useRef<boolean>(false)
    const hasMovedRef = useRef<boolean>(false)

    const onLongPressRef = useRef(options.onLongPress)
    onLongPressRef.current = options.onLongPress

    const onClickRef = useRef(options.onClick)
    onClickRef.current = options.onClick

    const onContextMenuRef = useRef(options.onContextMenu)
    onContextMenuRef.current = options.onContextMenu

    const refs: LongPressRefs = {
        timerRef,
        startPosRef,
        isLongPressActiveRef,
        preventedClickRef,
        preventContextMenuRef,
        hasMovedRef,
    }

    const getCallbacks = useCallback(() => ({
        onLongPress: onLongPressRef.current,
        onClick: onClickRef.current,
        onContextMenu: onContextMenuRef.current,
    }), [])

    const handlers = createLongPressHandlers(options, refs, getCallbacks)

    useEffect(() => {
        return () => {
            handlers.clearTimer()
        }
    }, [handlers])

    return {
        onPointerDown: handlers.onPointerDown,
        onPointerMove: handlers.onPointerMove,
        onPointerUp: handlers.onPointerUp,
        onPointerCancel: handlers.onPointerCancel,
        onClick: handlers.onClick,
        onContextMenu: handlers.onContextMenu,
    }
}
