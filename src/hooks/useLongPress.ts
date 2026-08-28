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
}

export function useLongPress({
    threshold = 400,
    moveTolerance = 10,
    onLongPress,
    onClick,
}: UseLongPressOptions) {
    const timerRef = useRef<number | null>(null)
    const startPosRef = useRef<{ x: number; y: number } | null>(null)
    const isLongPressActiveRef = useRef<boolean>(false)
    const preventedClickRef = useRef<boolean>(false)

    const clearTimer = useCallback(() => {
        if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current)
            timerRef.current = null
        }
        startPosRef.current = null
        window.removeEventListener('scroll', clearTimer)
    }, [])

    useEffect(() => {
        return () => {
            clearTimer()
        }
    }, [clearTimer])

    const onPointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => {
        // Only handle touch events for long-press to preserve native desktop mouse behavior
        if (e.pointerType !== 'touch') {
            return
        }

        clearTimer()
        preventedClickRef.current = false
        isLongPressActiveRef.current = false
        startPosRef.current = { x: e.clientX, y: e.clientY }

        window.addEventListener('scroll', clearTimer, { once: true, passive: true })

        timerRef.current = window.setTimeout(() => {
            isLongPressActiveRef.current = true
            preventedClickRef.current = true
            timerRef.current = null
            window.removeEventListener('scroll', clearTimer)
            onLongPress(e)
        }, threshold)
    }, [clearTimer, onLongPress, threshold])

    const onPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType !== 'touch' || !startPosRef.current || timerRef.current === null) {
            return
        }

        const dx = e.clientX - startPosRef.current.x
        const dy = e.clientY - startPosRef.current.y
        const distance = Math.hypot(dx, dy)

        if (distance > moveTolerance) {
            clearTimer()
        }
    }, [clearTimer, moveTolerance])

    const onPointerUp = useCallback((e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType !== 'touch') {
            return
        }
        clearTimer()
    }, [clearTimer])

    const onPointerCancel = useCallback((e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType !== 'touch') {
            return
        }
        clearTimer()
    }, [clearTimer])

    const handleClick = useCallback((e: React.MouseEvent<HTMLElement>) => {
        // If a long-press was just triggered on touch, suppress the subsequent click/reveal
        if (preventedClickRef.current) {
            e.preventDefault()
            e.stopPropagation()
            preventedClickRef.current = false
            return
        }

        if (onClick) {
            onClick(e)
        }
    }, [onClick])

    return {
        onPointerDown,
        onPointerMove,
        onPointerUp,
        onPointerCancel,
        onClick: handleClick,
    }
}
