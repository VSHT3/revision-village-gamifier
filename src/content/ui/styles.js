export const STYLE_ID = "rv-gamifier-panel-style";

const CSS = `
    /* ── Badge ── */
    #rv-gamifier-badge {
      position: fixed;
      bottom: 16px;
      right: 16px;
      z-index: 2147483647;
      padding: 10px 12px;
      border-radius: 999px;
      background: rgba(17, 24, 39, 0.94);
      color: #ffffff;
      font-family: system-ui, sans-serif;
      font-size: 12px;
      line-height: 1;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
      pointer-events: none;
    }

    /* ── Glass toast ── */
    .rv-glass-toast {
      position: fixed;
      top: 20px;
      right: 20px;
      z-index: 2147483646;
      font-family: system-ui, sans-serif;
      pointer-events: none;
    }
    .rv-glass-toast__card {
      width: min(360px, calc(100vw - 40px));
      border-radius: 24px;
      color: #ecfeff;
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.24), rgba(255, 255, 255, 0.06)),
        linear-gradient(160deg, rgba(8, 47, 73, 0.88), rgba(15, 118, 110, 0.72));
      box-shadow:
        0 18px 42px rgba(2, 6, 23, 0.28),
        inset 0 1px 0 rgba(255, 255, 255, 0.28);
      border: 1px solid rgba(255, 255, 255, 0.22);
      padding: 16px 16px 14px;
      backdrop-filter: blur(18px) saturate(160%);
      -webkit-backdrop-filter: blur(18px) saturate(160%);
      overflow: hidden;
      transform-origin: top right;
      opacity: 0;
      position: relative;
      will-change: transform, opacity, filter;
    }
    .rv-glass-toast__header {
      display: flex;
      align-items: start;
      justify-content: space-between;
      gap: 12px;
      position: relative;
      z-index: 1;
    }
    .rv-glass-toast__eyebrow {
      margin: 0 0 4px;
      font-size: 11px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: rgba(236, 254, 255, 0.78);
      font-weight: 700;
    }
    .rv-glass-toast h2 {
      margin: 0;
      font-size: 18px;
      line-height: 1.15;
      color: #ffffff;
    }
    .rv-glass-toast__close {
      border: 0;
      background: rgba(255, 255, 255, 0.14);
      color: #ffffff;
      border-radius: 999px;
      width: 32px;
      height: 32px;
      cursor: pointer;
      font-size: 20px;
      line-height: 1;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
      pointer-events: auto;
      flex-shrink: 0;
    }
    .rv-glass-toast__lede {
      margin: 12px 0 14px;
      color: rgba(226, 232, 240, 0.92);
      font-size: 13px;
      line-height: 1.45;
      position: relative;
      z-index: 1;
      min-height: 19px;
    }
    .rv-glass-toast__grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(84px, 1fr));
      gap: 10px;
      position: relative;
      z-index: 1;
    }
    .rv-glass-toast__grid:empty { display: none; }
    .rv-glass-toast__metric {
      padding: 10px;
      border-radius: 14px;
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(255, 255, 255, 0.12);
    }
    .rv-glass-toast__metric span {
      display: block;
      font-size: 11px;
      color: rgba(226, 232, 240, 0.75);
      margin-bottom: 6px;
    }
    .rv-glass-toast__metric strong {
      font-size: 18px;
      color: #ffffff;
    }
    .rv-glass-toast__shine {
      position: absolute;
      inset: 0;
      background:
        radial-gradient(circle at top left, rgba(255, 255, 255, 0.36), transparent 28%),
        radial-gradient(circle at bottom right, rgba(255, 255, 255, 0.12), transparent 35%);
      pointer-events: none;
    }
    .rv-glass-toast--teal .rv-glass-toast__card {
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0.06)),
        linear-gradient(160deg, rgba(8, 47, 73, 0.88), rgba(15, 118, 110, 0.72));
    }
    .rv-glass-toast--amber .rv-glass-toast__card {
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.24), rgba(255, 255, 255, 0.06)),
        linear-gradient(160deg, rgba(92, 40, 0, 0.88), rgba(245, 158, 11, 0.72));
      box-shadow:
        0 20px 48px rgba(120, 53, 15, 0.3),
        inset 0 1px 0 rgba(255, 255, 255, 0.28);
    }
    .rv-glass-toast--violet .rv-glass-toast__card {
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.24), rgba(255, 255, 255, 0.06)),
        linear-gradient(160deg, rgba(49, 10, 101, 0.9), rgba(139, 92, 246, 0.72));
      box-shadow:
        0 20px 48px rgba(76, 29, 149, 0.32),
        inset 0 1px 0 rgba(255, 255, 255, 0.28);
    }
    .rv-glass-toast--enter .rv-glass-toast__card {
      animation: rv-glass-toast-enter 540ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .rv-glass-toast--exit .rv-glass-toast__card {
      animation: rv-glass-toast-exit 320ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
    }
    @keyframes rv-glass-toast-enter {
      0% {
        opacity: 0;
        transform: translate3d(24px, -18px, 0) scale(0.9) rotate(2deg);
        filter: blur(8px);
      }
      60% {
        opacity: 1;
        transform: translate3d(0, 2px, 0) scale(1.015) rotate(0deg);
        filter: blur(0);
      }
      100% {
        opacity: 1;
        transform: translate3d(0, 0, 0) scale(1);
        filter: blur(0);
      }
    }
    @keyframes rv-glass-toast-exit {
      0% {
        opacity: 1;
        transform: translate3d(0, 0, 0) scale(1);
        filter: blur(0);
      }
      100% {
        opacity: 0;
        transform: translate3d(18px, -10px, 0) scale(0.94);
        filter: blur(6px);
      }
    }

    /* ── Level-up ── */
    @keyframes rv-levelup-badge-pulse {
      0%   { box-shadow: 0 0 0 0 rgba(234, 179, 8, 0.85); transform: scale(1); }
      30%  { box-shadow: 0 0 0 10px rgba(234, 179, 8, 0.4); transform: scale(1.18); }
      60%  { box-shadow: 0 0 0 20px rgba(234, 179, 8, 0); transform: scale(1.08); }
      100% { box-shadow: 0 0 0 0 rgba(234, 179, 8, 0); transform: scale(1); }
    }
    .rv-levelup-badge-pulse {
      animation: rv-levelup-badge-pulse 700ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    #rv-levelup-overlay {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(2, 6, 23, 0.72);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      font-family: system-ui, sans-serif;
      opacity: 0;
      animation: rv-overlay-fade-in 400ms ease forwards;
    }
    @keyframes rv-overlay-fade-in {
      to { opacity: 1; }
    }
    .rv-levelup-overlay__card {
      position: relative;
      width: min(420px, calc(100vw - 40px));
      max-height: 94vh;
      overflow: hidden;
      border-radius: 28px;
      color: #fefce8;
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.26), rgba(255, 255, 255, 0.04)),
        linear-gradient(160deg, rgba(60, 30, 0, 0.96), rgba(161, 98, 7, 0.88));
      box-shadow:
        0 32px 72px rgba(100, 60, 0, 0.5),
        0 0 0 1px rgba(234, 179, 8, 0.4),
        inset 0 1px 0 rgba(255, 255, 255, 0.3);
      border: 1px solid rgba(234, 179, 8, 0.3);
      padding: 36px 32px 28px;
      backdrop-filter: blur(20px) saturate(180%);
      -webkit-backdrop-filter: blur(20px) saturate(180%);
      text-align: center;
      transform: scale(0.82) translateY(20px);
      animation: rv-overlay-card-in 560ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    @keyframes rv-overlay-card-in {
      to { transform: scale(1) translateY(0); }
    }
    .rv-levelup-overlay__shine {
      position: absolute;
      inset: 0;
      background:
        radial-gradient(circle at top left, rgba(255, 255, 255, 0.38), transparent 30%),
        radial-gradient(circle at bottom right, rgba(255, 220, 50, 0.18), transparent 38%);
      pointer-events: none;
    }
    .rv-levelup-overlay__particles {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
    }
    .rv-levelup-overlay__particle {
      position: absolute;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #fbbf24;
      bottom: 20%;
      animation: rv-particle-burst var(--dur, 900ms) cubic-bezier(0.25, 0.46, 0.45, 0.94) var(--delay, 0ms) forwards;
      opacity: 0;
    }
    @keyframes rv-particle-burst {
      0%   { opacity: 1; transform: translate(0, 0) scale(1); }
      100% { opacity: 0; transform: translate(var(--tx, 0px), var(--ty, -120px)) scale(0.3); }
    }
    .rv-levelup-overlay__eyebrow {
      margin: 0 0 8px;
      font-size: 11px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: rgba(254, 240, 138, 0.82);
      font-weight: 700;
      position: relative;
      z-index: 1;
    }
    .rv-levelup-overlay__level-num {
      display: block;
      font-size: 88px;
      font-weight: 900;
      line-height: 1;
      color: #fef08a;
      text-shadow: 0 0 40px rgba(250, 204, 21, 0.6), 0 4px 16px rgba(0, 0, 0, 0.4);
      position: relative;
      z-index: 1;
      animation: rv-num-pop 600ms cubic-bezier(0.16, 1, 0.3, 1) 200ms both;
    }
    @keyframes rv-num-pop {
      0%   { transform: scale(0.5); opacity: 0; }
      60%  { transform: scale(1.1); opacity: 1; }
      100% { transform: scale(1); }
    }
    .rv-levelup-overlay__label {
      font-size: 13px;
      color: rgba(254, 240, 138, 0.7);
      margin: 0 0 8px;
      position: relative;
      z-index: 1;
    }
    .rv-levelup-overlay__title {
      font-size: 22px;
      font-weight: 700;
      color: #ffffff;
      margin: 0 0 24px;
      position: relative;
      z-index: 1;
    }
    .rv-levelup-overlay__dismiss {
      position: relative;
      z-index: 1;
      border: 1px solid rgba(234, 179, 8, 0.5);
      background: rgba(234, 179, 8, 0.18);
      color: #fef08a;
      border-radius: 999px;
      padding: 10px 28px;
      font-size: 14px;
      font-weight: 600;
      font-family: inherit;
      cursor: pointer;
      letter-spacing: 0.04em;
      transition: background 180ms, transform 100ms;
    }
    .rv-levelup-overlay__dismiss:hover {
      background: rgba(234, 179, 8, 0.32);
      transform: scale(1.04);
    }

    /* ── Rating popup ── */
    #rv-difficulty-popup {
      position: fixed;
      inset: 0;
      z-index: 2147483646;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      background: rgba(2, 6, 23, 0.55);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
      font-family: system-ui, sans-serif;
    }
    .rv-diff__card {
      position: relative;
      width: min(400px, calc(100vw - 40px));
      max-height: calc(100vh - 32px);
      overflow-y: auto;
      border-radius: 24px;
      color: #ecfeff;
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0.06)),
        linear-gradient(160deg, rgba(8, 47, 73, 0.92), rgba(15, 118, 110, 0.80));
      box-shadow:
        0 24px 56px rgba(2, 6, 23, 0.36),
        inset 0 1px 0 rgba(255, 255, 255, 0.28);
      border: 1px solid rgba(255, 255, 255, 0.22);
      padding: 20px 20px 18px;
      backdrop-filter: blur(18px) saturate(160%);
      -webkit-backdrop-filter: blur(18px) saturate(160%);
      will-change: transform, opacity, filter;
      outline: none;
    }
    .rv-diff__shine {
      position: absolute;
      inset: 0;
      border-radius: inherit;
      background:
        radial-gradient(circle at top left, rgba(255, 255, 255, 0.32), transparent 30%),
        radial-gradient(circle at bottom right, rgba(255, 255, 255, 0.10), transparent 36%);
      pointer-events: none;
    }
    .rv-diff__header {
      display: flex;
      align-items: start;
      justify-content: space-between;
      gap: 12px;
      position: relative;
      z-index: 1;
    }
    .rv-diff__eyebrow {
      margin: 0 0 4px;
      font-size: 11px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: rgba(236, 254, 255, 0.78);
      font-weight: 700;
    }
    .rv-diff__header h2 {
      margin: 0;
      font-size: 18px;
      line-height: 1.15;
      color: #ffffff;
    }
    .rv-diff__close {
      border: 0;
      background: rgba(255, 255, 255, 0.14);
      color: #ffffff;
      border-radius: 999px;
      width: 32px;
      height: 32px;
      cursor: pointer;
      font-size: 20px;
      line-height: 1;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
      flex-shrink: 0;
    }
    .rv-diff__chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 14px 0 0;
      position: relative;
      z-index: 1;
    }
    .rv-diff__chip {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.07em;
      text-transform: uppercase;
      padding: 5px 10px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: rgba(255, 255, 255, 0.08);
      color: rgba(226, 232, 240, 0.86);
      white-space: nowrap;
    }
    .rv-diff__chip--easy {
      color: #86efac;
      border-color: rgba(134, 239, 172, 0.45);
      background: rgba(34, 197, 94, 0.14);
    }
    .rv-diff__chip--medium {
      color: #fcd34d;
      border-color: rgba(252, 211, 77, 0.45);
      background: rgba(245, 158, 11, 0.14);
    }
    .rv-diff__chip--hard {
      color: #fca5a5;
      border-color: rgba(252, 165, 165, 0.45);
      background: rgba(239, 68, 68, 0.16);
    }
    .rv-diff__chip--ref {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      letter-spacing: 0.04em;
      color: rgba(165, 243, 252, 0.92);
      border-color: rgba(103, 232, 249, 0.32);
      background: rgba(8, 145, 178, 0.18);
    }
    .rv-diff__lede {
      margin: 14px 0 12px;
      color: rgba(226, 232, 240, 0.88);
      font-size: 13px;
      line-height: 1.45;
      position: relative;
      z-index: 1;
    }
    .rv-diff__val-display {
      display: flex;
      align-items: baseline;
      justify-content: center;
      gap: 4px;
      margin-bottom: 10px;
      position: relative;
      z-index: 1;
    }
    .rv-diff__val {
      font-size: 42px;
      font-weight: 800;
      color: #4ade80;
      line-height: 1;
      letter-spacing: -0.04em;
      transition: color 220ms ease;
    }
    .rv-diff__val-label {
      font-size: 16px;
      color: rgba(226, 232, 240, 0.5);
      font-weight: 500;
    }
    .rv-diff__slider-row {
      position: relative;
      z-index: 1;
    }
    .rv-diff__slider {
      width: 100%;
      display: block;
      -webkit-appearance: none;
      appearance: none;
      height: 6px;
      border-radius: 999px;
      background: linear-gradient(to right, var(--rv-diff-fill, #4ade80) 0%, var(--rv-diff-fill, #4ade80) var(--rv-diff-pct, 50%), rgba(255, 255, 255, 0.22) var(--rv-diff-pct, 50%), rgba(255, 255, 255, 0.22) 100%);
      transition: background 180ms ease;
      outline-offset: 6px;
      cursor: pointer;
    }
    .rv-diff__slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #ffffff;
      box-shadow: 0 2px 8px rgba(2, 6, 23, 0.32);
      cursor: grab;
    }
    .rv-diff__slider::-moz-range-thumb {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: none;
      background: #ffffff;
      box-shadow: 0 2px 8px rgba(2, 6, 23, 0.32);
      cursor: grab;
    }
    .rv-diff__toggles {
      display: grid;
      gap: 8px;
      margin: 14px 0 10px;
      position: relative;
      z-index: 1;
    }
    .rv-diff__toggle {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 10px 14px;
      border-radius: 14px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.06);
      color: rgba(226, 232, 240, 0.72);
      font-size: 13px;
      font-family: inherit;
      cursor: pointer;
      text-align: left;
      transition: border-color 200ms ease, background 200ms ease, color 200ms ease;
    }
    .rv-diff__toggle--on {
      border-color: rgba(52, 211, 153, 0.6);
      background: rgba(52, 211, 153, 0.1);
      color: #ffffff;
      box-shadow: 0 0 14px rgba(52, 211, 153, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.12);
    }
    .rv-diff__toggle-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      border: 1.5px solid rgba(255, 255, 255, 0.3);
      background: transparent;
      flex-shrink: 0;
      transition: background 200ms ease, border-color 200ms ease, box-shadow 200ms ease;
    }
    .rv-diff__toggle--on .rv-diff__toggle-dot {
      background: #34d399;
      border-color: #34d399;
      box-shadow: 0 0 6px rgba(52, 211, 153, 0.7);
    }
    .rv-diff__verdict {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      border-radius: 14px;
      border: 1px solid rgba(52, 211, 153, 0.45);
      background: rgba(52, 211, 153, 0.1);
      color: rgba(236, 253, 245, 0.92);
      font-size: 13px;
    }
    .rv-diff__verdict strong { font-weight: 700; color: #ffffff; }
    .rv-diff__verdict-mark {
      display: grid;
      place-items: center;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #34d399;
      color: #022c22;
      font-size: 11px;
      font-weight: 800;
      flex-shrink: 0;
    }
    .rv-diff__verdict--wrong {
      border-color: rgba(248, 113, 113, 0.45);
      background: rgba(248, 113, 113, 0.1);
      color: rgba(254, 242, 242, 0.92);
    }
    .rv-diff__verdict--wrong .rv-diff__verdict-mark {
      background: #f87171;
      color: #450a0a;
    }
    .rv-diff__xp-preview {
      text-align: center;
      font-size: 13px;
      color: rgba(226, 232, 240, 0.6);
      margin-bottom: 14px;
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
    }
    .rv-diff__xp-row {
      display: flex;
      align-items: center;
      gap: 3px;
    }
    .rv-diff__xp-formula {
      font-size: 11px;
      color: rgba(226, 232, 240, 0.42);
      letter-spacing: 0.02em;
      min-height: 14px;
    }
    .rv-diff__xp-label {
      font-size: 13px;
      color: rgba(226, 232, 240, 0.6);
      line-height: 1;
    }
    .rv-diff__xp-val {
      display: inline-block;
      font-weight: 700;
      color: #34d399;
      font-size: 18px;
      line-height: 1;
      transform-origin: center;
      margin: 0 2px;
    }
    .rv-diff__xp-val.rv-diff__xp-pop {
      animation: rv-diff-xp-pop 320ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    @keyframes rv-diff-xp-pop {
      0%   { transform: scale(1); }
      35%  { transform: scale(1.5); }
      100% { transform: scale(1); }
    }
    .rv-diff__actions {
      display: flex;
      gap: 10px;
      justify-content: flex-end;
      position: relative;
      z-index: 1;
    }
    .rv-diff__submit {
      padding: 9px 20px;
      border-radius: 999px;
      border: 0;
      background: rgba(255, 255, 255, 0.92);
      color: #082f49;
      font-size: 13px;
      font-weight: 700;
      font-family: inherit;
      cursor: pointer;
    }
    .rv-diff__skip {
      padding: 9px 16px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.28);
      background: transparent;
      color: rgba(226, 232, 240, 0.78);
      font-size: 13px;
      font-family: inherit;
      cursor: pointer;
    }
    .rv-diff__queue {
      margin: 10px 0 0;
      text-align: center;
      font-size: 11px;
      color: rgba(226, 232, 240, 0.45);
      position: relative;
      z-index: 1;
    }
    #rv-difficulty-popup.rv-diff--enter .rv-diff__card {
      animation: rv-diff-enter 480ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    #rv-difficulty-popup.rv-diff--exit .rv-diff__card {
      animation: rv-diff-exit 280ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
    }
    @keyframes rv-diff-enter {
      0%   { opacity: 0; transform: scale(0.88); filter: blur(6px); }
      60%  { opacity: 1; transform: scale(1.02); filter: blur(0); }
      100% { opacity: 1; transform: scale(1); }
    }
    @keyframes rv-diff-exit {
      0%   { opacity: 1; transform: scale(1); filter: blur(0); }
      100% { opacity: 0; transform: scale(0.92); filter: blur(4px); }
    }

    /* ── Welcome screen ── */
    #rv-welcome {
      position: fixed;
      inset: 0;
      z-index: 2147483645;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      background: radial-gradient(circle at 50% 46%, rgba(7, 30, 40, 0.7), rgba(2, 9, 16, 0.9) 70%);
      backdrop-filter: blur(18px) saturate(130%);
      -webkit-backdrop-filter: blur(18px) saturate(130%);
      opacity: 0;
      transition: opacity 420ms ease;
      font-family: system-ui, sans-serif;
      font-variant-numeric: tabular-nums;
      overflow-y: auto;
    }
    #rv-welcome.rv-wc--enter { opacity: 1; }
    #rv-welcome.rv-wc--exit  { opacity: 0; }
    .rv-wc__card {
      position: relative;
      width: min(860px, calc(100vw - 32px), calc(96vh - 32px));
      height: min(860px, calc(100vw - 32px), calc(96vh - 32px));
      overflow: visible;
      border-radius: 50%;
      border: 1px solid rgba(153, 246, 228, 0.14);
      background:
        radial-gradient(circle at 50% 50%, rgba(94, 234, 212, 0.09), transparent 44%),
        radial-gradient(ellipse at 28% 8%, rgba(255, 255, 255, 0.08), transparent 40%),
        linear-gradient(180deg, #0c1f2a, #06131c);
      box-shadow:
        0 50px 120px rgba(1, 14, 22, 0.75),
        0 0 0 12px rgba(94, 234, 212, 0.025),
        inset 0 1px 0 rgba(255, 255, 255, 0.12),
        inset 0 -40px 80px rgba(1, 10, 16, 0.45);
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      opacity: 0;
      transform: scale(0.9) translateY(24px);
      transition:
        transform 560ms cubic-bezier(0.16, 1, 0.3, 1),
        opacity 420ms ease;
      outline: none;
    }
    #rv-welcome.rv-wc--enter .rv-wc__card {
      opacity: 1;
      transform: scale(1) translateY(0);
    }
    #rv-welcome.rv-wc--exit .rv-wc__card {
      opacity: 0;
      transform: scale(0.94) translateY(12px);
    }
    .rv-wc__blob {
      position: absolute;
      border-radius: 50%;
      filter: blur(60px);
      pointer-events: none;
      will-change: transform, opacity;
    }
    .rv-wc__blob--a {
      width: 260px;
      height: 260px;
      background: rgba(45, 212, 191, 0.12);
      top: -80px;
      left: -60px;
      animation: rv-wc-blob-a 18s ease-in-out infinite;
    }
    .rv-wc__blob--b {
      width: 220px;
      height: 220px;
      background: rgba(94, 234, 212, 0.08);
      bottom: -60px;
      right: -40px;
      animation: rv-wc-blob-b 22s ease-in-out infinite;
    }
    @keyframes rv-wc-blob-a {
      0%, 100% { transform: translate(0, 0) scale(1); opacity: 0.8; }
      40%  { transform: translate(80px, 60px) scale(1.15); opacity: 1; }
      70%  { transform: translate(140px, 120px) scale(0.9); opacity: 0.6; }
    }
    @keyframes rv-wc-blob-b {
      0%, 100% { transform: translate(0, 0) scale(1); opacity: 0.7; }
      35%  { transform: translate(-70px, -50px) scale(1.2); opacity: 1; }
      65%  { transform: translate(-30px, -100px) scale(0.85); opacity: 0.5; }
    }
    /* The circle the bubbles sit on: inset = bubble radius (60) + gutter (10), see orbitRadius. */
    .rv-wc__orbit {
      position: absolute;
      inset: 70px;
      border-radius: 50%;
      border: 1px dashed rgba(153, 246, 228, 0.14);
      pointer-events: none;
      animation: rv-wc-orbit-spin 240s linear infinite;
    }
    @keyframes rv-wc-orbit-spin {
      to { transform: rotate(360deg); }
    }
    .rv-wc__orbital {
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1;
    }
    .rv-wc__center-top {
      position: absolute;
      top: 9.5%;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      max-width: 380px;
      z-index: 2;
      white-space: nowrap;
    }
    .rv-wc__clock {
      padding: 5px 13px;
      border-radius: 999px;
      border: 1px solid rgba(94, 234, 212, 0.24);
      background: rgba(94, 234, 212, 0.07);
      color: #5eead4;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.16em;
      line-height: 1;
    }
    .rv-wc__colon {
      animation: rv-wc-blink 2s steps(1, end) infinite;
    }
    @keyframes rv-wc-blink {
      50% { opacity: 0.25; }
    }
    .rv-wc__hero {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 27px;
      font-weight: 700;
      letter-spacing: -0.025em;
      line-height: 1.2;
      color: rgba(226, 232, 240, 0.66);
    }
    .rv-wc__hero-name { color: #f8fafc; }

    /* Centre piece: level ring over the dimmed ASCII texture. */
    .rv-wc__core {
      position: relative;
      width: 304px;
      height: 304px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      background: radial-gradient(circle, rgba(6, 19, 28, 0.2), rgba(6, 19, 28, 0.75) 72%);
      box-shadow: inset 0 0 60px rgba(94, 234, 212, 0.06);
    }
    .rv-wc__ascii {
      position: absolute;
      inset: 0;
      margin: 0;
      display: grid;
      place-content: center;
      overflow: hidden;
      border-radius: 50%;
      font-family: "Courier New", Courier, monospace;
      font-size: 9.5px;
      line-height: 1.28;
      letter-spacing: 0;
      white-space: pre;
      text-align: left;
      color: #5eead4;
      opacity: 0.2;
      user-select: none;
      pointer-events: none;
      -webkit-mask-image: radial-gradient(circle, #000 34%, transparent 70%);
      mask-image: radial-gradient(circle, #000 34%, transparent 70%);
    }
    .rv-wc__ring {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      transform: rotate(-90deg);
      overflow: visible;
    }
    .rv-wc__ring-track,
    .rv-wc__ring-fill {
      fill: none;
      stroke-width: 3;
    }
    .rv-wc__ring-track { stroke: rgba(255, 255, 255, 0.08); }
    .rv-wc__ring-fill {
      stroke: #5eead4;
      stroke-linecap: round;
      stroke-dasharray: 100 100;
      stroke-dashoffset: 100;
      filter: drop-shadow(0 0 3px rgba(94, 234, 212, 0.55));
      transition: stroke-dashoffset 1200ms cubic-bezier(0.16, 1, 0.3, 1) 300ms;
    }
    #rv-welcome.rv-wc--enter .rv-wc__ring-fill {
      stroke-dashoffset: calc(100 - var(--rv-wc-progress, 0));
    }
    .rv-wc__core-text {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      max-width: 230px;
    }
    .rv-wc__core-label {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.24em;
      text-indent: 0.24em;
      text-transform: uppercase;
      color: rgba(203, 213, 225, 0.55);
    }
    .rv-wc__core-level {
      font-size: 104px;
      font-weight: 800;
      line-height: 1;
      letter-spacing: -0.05em;
      color: #f8fafc;
      text-shadow: 0 8px 36px rgba(94, 234, 212, 0.28);
    }
    .rv-wc__core-sub {
      margin-top: 8px;
      font-size: 12px;
      font-weight: 500;
      color: rgba(203, 213, 225, 0.6);
    }
    .rv-wc__hero-title {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 19px;
      font-weight: 700;
      letter-spacing: -0.01em;
      line-height: 1.3;
      -webkit-text-fill-color: transparent;
      background-clip: text;
      -webkit-background-clip: text;
      background: linear-gradient(135deg, #99f6e4, #5eead4);
    }
    .rv-wc__hero-title--bronze {
      background: linear-gradient(135deg, #cd7f32, #e8a96a);
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
    }
    .rv-wc__hero-title--silver {
      background: linear-gradient(135deg, #c0c0c0, #e8edf0);
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
    }
    .rv-wc__hero-title--gold {
      background: linear-gradient(135deg, #ffe27a, #ffc94d);
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
      filter: drop-shadow(0 0 6px rgba(255, 210, 80, 0.55));
    }
    .rv-wc__hero-title--platinum {
      background: linear-gradient(135deg, #bae6fd, #93c5fd, #dbeafe, #bae6fd);
      background-size: 200% auto;
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
      animation: rv-wc-shimmer-ice 3.4s linear infinite;
    }
    .rv-wc__hero-title--diamond {
      background: linear-gradient(135deg, #a5f3fc, #e0f2fe, #67e8f9, #a5f3fc);
      background-size: 200% auto;
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
      animation: rv-wc-shimmer-ice 4s linear infinite;
    }
    .rv-wc__hero-title--grandmaster {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 24px;
      background: linear-gradient(135deg, #22d3ee, #818cf8, #22d3ee);
      background-size: 200% auto;
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
      animation: rv-wc-shimmer-ice 4.8s linear infinite;
    }
    @keyframes rv-wc-shimmer-ice {
      0%   { background-position: 0% center; }
      100% { background-position: 200% center; }
    }

    .rv-wc__bubbles {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    .rv-wc__bubble {
      position: absolute;
      top: 50%;
      left: 50%;
      margin-top: -60px;
      margin-left: -60px;
      width: 120px;
      height: 120px;
      padding: 12px;
      box-sizing: border-box;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.1);
      background:
        radial-gradient(circle at 30% 18%, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.02) 62%),
        #0b1f2a;
      box-shadow:
        0 16px 32px rgba(1, 14, 22, 0.6),
        inset 0 1px 0 rgba(255, 255, 255, 0.16);
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      cursor: default;
      opacity: 0;
      transform: translate(var(--rv-wc-x, 0), var(--rv-wc-y, 0)) scale(0.6);
      transition:
        transform 640ms cubic-bezier(0.16, 1, 0.3, 1),
        opacity 380ms ease;
      transition-delay: calc(140ms + var(--rv-wc-i, 0) * 55ms);
    }
    #rv-welcome.rv-wc--enter .rv-wc__bubble {
      opacity: 1;
      transform: translate(var(--rv-wc-x, 0), var(--rv-wc-y, 0)) scale(1);
    }
    #rv-welcome.rv-wc--exit .rv-wc__bubble { transition-delay: 0ms; }
    .rv-wc__bubble-label {
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.16em;
      text-indent: 0.16em;
      text-transform: uppercase;
      color: #5eead4;
      opacity: 0.8;
    }
    .rv-wc__bubble-value {
      max-width: 100%;
      font-size: 21px;
      font-weight: 800;
      color: #f8fafc;
      letter-spacing: -0.025em;
      line-height: 1.1;
      overflow-wrap: break-word;
      text-wrap: balance;
    }
    .rv-wc__bubble-value--long {
      font-size: 15px;
      letter-spacing: -0.01em;
      line-height: 1.15;
    }
    .rv-wc__bubble-sub {
      font-style: normal;
      font-size: 10.5px;
      color: rgba(203, 213, 225, 0.55);
      line-height: 1.3;
    }
    .rv-wc__actions {
      position: absolute;
      bottom: 6.5%;
      left: 50%;
      transform: translateX(-50%);
      z-index: 2;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      white-space: nowrap;
    }
    .rv-wc__dismiss {
      padding: 13px 34px;
      border-radius: 999px;
      border: 0;
      background: #f1f5f9;
      color: #06202b;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
      letter-spacing: -0.01em;
      box-shadow:
        0 12px 30px rgba(94, 234, 212, 0.16),
        inset 0 -2px 0 rgba(6, 32, 43, 0.14);
      transition: transform 160ms ease, background 160ms ease, box-shadow 160ms ease;
      font-family: inherit;
    }
    .rv-wc__dismiss:hover {
      background: #ffffff;
      transform: translateY(-2px);
      box-shadow:
        0 16px 36px rgba(94, 234, 212, 0.26),
        inset 0 -2px 0 rgba(6, 32, 43, 0.14);
    }
    .rv-wc__dismiss:active { transform: translateY(0) scale(0.98); }
    .rv-wc__disable {
      padding: 2px 4px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: rgba(203, 213, 225, 0.5);
      font-size: 12px;
      font-weight: 500;
      text-decoration: underline;
      text-decoration-color: rgba(203, 213, 225, 0.25);
      text-underline-offset: 3px;
      cursor: pointer;
      font-family: inherit;
      transition: color 160ms ease, text-decoration-color 160ms ease;
    }
    .rv-wc__disable:hover {
      color: rgba(241, 245, 249, 0.9);
      text-decoration-color: rgba(241, 245, 249, 0.6);
    }
    .rv-wc__dismiss:focus-visible,
    .rv-wc__disable:focus-visible {
      outline: 2px solid #5eead4;
      outline-offset: 3px;
    }

    /* Compact welcome: the orbit does not fit — stack it. */
    @media (max-width: 860px), (max-height: 860px) {
      #rv-welcome { align-items: flex-start; }
      .rv-wc__card {
        width: min(520px, calc(100vw - 24px));
        height: auto;
        max-height: none;
        flex-direction: column;
        gap: 20px;
        border-radius: 32px;
        padding: 26px 20px 22px;
        margin: auto;
      }
      .rv-wc__orbit { display: none; }
      .rv-wc__orbital {
        flex-direction: column;
        gap: 18px;
        height: auto;
      }
      .rv-wc__center-top {
        position: static;
        transform: none;
        white-space: normal;
      }
      .rv-wc__hero { font-size: 22px; }
      .rv-wc__core {
        width: 196px;
        height: 196px;
      }
      .rv-wc__ascii { display: none; }
      .rv-wc__core-level { font-size: 64px; }
      .rv-wc__hero-title { font-size: 16px; }
      .rv-wc__core-sub { margin-top: 4px; font-size: 11px; }
      .rv-wc__bubbles {
        position: static;
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px;
        width: 100%;
      }
      .rv-wc__bubble,
      #rv-welcome.rv-wc--enter .rv-wc__bubble {
        position: static;
        transform: none;
        margin: 0;
        width: auto;
        height: auto;
        min-height: 78px;
        border-radius: 18px;
        padding: 10px 8px;
      }
      .rv-wc__actions {
        position: static;
        transform: none;
        white-space: normal;
      }
    }
    @media (max-width: 420px) {
      .rv-wc__hero { font-size: 19px; }
      .rv-wc__bubbles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .rv-diff__card { padding: 16px 14px 14px; }
      .rv-levelup-overlay__level-num { font-size: 64px; }
    }

    @media (prefers-reduced-motion: reduce) {
      #rv-levelup-overlay, #rv-levelup-overlay *,
      #rv-difficulty-popup, #rv-difficulty-popup *,
      #rv-welcome, #rv-welcome *,
      .rv-glass-toast, .rv-glass-toast *,
      #rv-gamifier-badge {
        animation: none !important;
        transition: none !important;
      }
      #rv-welcome,
      #rv-levelup-overlay,
      .rv-wc__card,
      .rv-glass-toast__card,
      .rv-levelup-overlay__card,
      .rv-levelup-overlay__level-num {
        opacity: 1 !important;
        transform: none !important;
      }
      #rv-welcome.rv-wc--exit,
      #rv-welcome.rv-wc--exit .rv-wc__card {
        opacity: 0 !important;
      }
      .rv-levelup-overlay__particles { display: none !important; }
    }
`;

export function attachStyles() {
  if (document.getElementById(STYLE_ID)) return;

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.documentElement.appendChild(style);
}

export function removeStyles() {
  document.getElementById(STYLE_ID)?.remove();
}

export function prefersReducedMotion() {
  try {
    return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  } catch {
    return false;
  }
}
