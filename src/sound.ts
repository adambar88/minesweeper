// ── Sound utilities ─────────────────────────────────────────────────────────
// Uses Web Audio API to synthesise short tones without any audio files.

let _ctx: AudioContext | null = null

function ctx(): AudioContext {
    if (!_ctx) _ctx = new AudioContext()
    return _ctx
}

function tone(freq: number, duration: number, type: OscillatorType = 'sine', gain = 0.18): void {
    try {
        const ac = ctx()
        const osc = ac.createOscillator()
        const g = ac.createGain()
        osc.connect(g)
        g.connect(ac.destination)
        osc.type = type
        osc.frequency.setValueAtTime(freq, ac.currentTime)
        g.gain.setValueAtTime(gain, ac.currentTime)
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration)
        osc.start(ac.currentTime)
        osc.stop(ac.currentTime + duration)
    } catch { /* no-op in test environments */ }
}

export function playRevealSound(): void {
    tone(440, 0.06, 'triangle', 0.12)
}

export function playFlagSound(): void {
    tone(600, 0.05, 'square', 0.08)
}

export function playExplosionSound(): void {
    try {
        const ac = ctx()
        const buf = ac.createBuffer(1, ac.sampleRate * 0.4, ac.sampleRate)
        const data = buf.getChannelData(0)
        for (let i = 0; i < data.length; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ac.sampleRate * 0.1))
        }
        const src = ac.createBufferSource()
        const g = ac.createGain()
        src.buffer = buf
        src.connect(g)
        g.connect(ac.destination)
        g.gain.setValueAtTime(0.35, ac.currentTime)
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.4)
        src.start(ac.currentTime)
    } catch { /* no-op */ }
}

export function playWinSound(): void {
    const freqs = [523, 659, 784, 1047]
    freqs.forEach((f, i) => {
        setTimeout(() => tone(f, 0.18, 'triangle', 0.15), i * 90)
    })
}

export function playPowerUpSound(): void {
    tone(880, 0.08, 'sine', 0.14)
    setTimeout(() => tone(1320, 0.1, 'sine', 0.1), 60)
}

export function triggerHaptic(pattern: number | number[] = 30): void {
    try {
        if ('vibrate' in navigator) navigator.vibrate(pattern)
    } catch { /* no-op */ }
}
