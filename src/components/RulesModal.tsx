import React from 'react'

interface RulesModalProps {
    onClose: () => void
}

export function RulesModal({ onClose }: RulesModalProps) {
    function handleBackdrop(e: React.MouseEvent<HTMLDivElement>) {
        if (e.target === e.currentTarget) onClose()
    }

    return (
        <div className="modal-backdrop" onClick={handleBackdrop} role="dialog" aria-label="Rules and Controls">
            <div className="modal">
                <div className="modal-header">
                    <h2 className="modal-title">Rules & Controls</h2>
                    <button className="modal-close" onClick={onClose} aria-label="Close rules">
                        <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path d="M18 6L6 18M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                <div className="modal-section">
                    <div className="modal-section-title">Objective</div>
                    <div className="rules-text">
                        <p>
                            Uncover every safe square on the grid without detonating any hidden mines.
                            Each revealed number indicates how many mines touch that specific square (horizontally, vertically, or diagonally).
                        </p>
                    </div>
                </div>

                <div className="modal-section">
                    <div className="modal-section-title">Controls & Touch Gestures</div>
                    <ul className="rules-list rules-text">
                        <li>
                            <strong>Reveal Cell:</strong> Left-click or quick tap on any hidden square.
                        </li>
                        <li>
                            <strong>Flag Mine (🚩):</strong> Right-click on desktop or <strong>long-press for 400ms</strong> on mobile/touch screens. Moving or scrolling your finger cancels the long-press.
                        </li>
                        <li>
                            <strong>Chord Reveal:</strong> Click or tap a revealed number when you have placed the matching amount of flags around it to clear all remaining surrounding squares.
                        </li>
                    </ul>
                </div>

                <div className="modal-section">
                    <div className="modal-section-title">Keyboard Shortcuts</div>
                    <ul className="rules-list rules-text">
                        <li>
                            <span className="kbd-badge">N</span> — Start a fresh game
                        </li>
                        <li>
                            <span className="kbd-badge">Esc</span> — Cancel active defuse mode or dismiss dialogs
                        </li>
                    </ul>
                </div>

                <div className="modal-section">
                    <div className="modal-section-title">Super Mode Power-Ups</div>
                    <div className="rules-text">
                        <p>
                            <strong>🔍 Reveal Safe:</strong> Instantly uncovers a random guaranteed safe square.
                        </p>
                        <p>
                            <strong>🛡️ Shield:</strong> Absorbs one fatal mine explosion, keeping your run alive.
                        </p>
                        <p>
                            <strong>📡 Radar Scan:</strong> Temporarily illuminates all hidden mine locations for 3 seconds.
                        </p>
                        <p>
                            <strong>🧲 Defuse Magnet:</strong> Directly disarms a selected mine on the board.
                        </p>
                    </div>
                </div>

                <div className="modal-actions">
                    <button className="modal-primary-btn" onClick={onClose}>
                        Got It
                    </button>
                </div>
            </div>
        </div>
    )
}
