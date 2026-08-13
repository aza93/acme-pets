'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle, X } from 'lucide-react';

// 420, not 320: the journal tooltips carry real content — a quiz question with
// its three options, a list of chosen foods — and at 320 those wrapped into an
// unreadable column. Still clamped to the viewport, so a phone gets the full
// width minus the margins.
const BUBBLE_WIDTH_PX = 420;
const VIEWPORT_MARGIN_PX = 12;
// Below this width the floating bubble becomes a bottom sheet. Matches
// Tailwind's `sm` breakpoint so the switch happens where every admin layout
// already reflows.
const SHEET_MAX_WIDTH_PX = 640;

/**
 * Methodology tooltip. Two renderings for one behaviour:
 *
 * - From `sm` up: a floating bubble anchored to the trigger, closed on
 *   outside tap, Escape or page scroll (scrolls INSIDE the bubble excepted).
 * - Below `sm`: a BOTTOM SHEET over a backdrop, closed only by the ✕, the
 *   backdrop or Escape — never by scrolling. The floating variant was
 *   unusable on phones for content-sized details: iOS routes a drag started
 *   on the bubble to the page behind often enough that "close on scroll"
 *   kept eating the gesture (founder 13/08, third report).
 */
export function InfoTip({ text, label = 'Explication' }: { text: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  const [sheetMode, setSheetMode] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);

  // Decided at open time (not at render: SSR has no window) and kept for the
  // whole opening — a mid-open resize flipping the mode would teleport the
  // content under the reader's finger.
  const openAsAppropriate = () => {
    setSheetMode(window.innerWidth < SHEET_MAX_WIDTH_PX);
    setOpen(true);
  };

  // Two-pass placement for the FLOATING variant: render hidden, measure,
  // clamp. The sheet needs no measuring — it owns the bottom of the screen.
  useLayoutEffect(() => {
    if (!open || sheetMode) {
      setPosition(null);
      return;
    }
    const trigger = buttonRef.current;
    const bubble = bubbleRef.current;
    if (!trigger || !bubble) return;
    const rect = trigger.getBoundingClientRect();
    const size = bubble.getBoundingClientRect();
    const left = Math.min(
      Math.max(VIEWPORT_MARGIN_PX, rect.left + rect.width / 2 - size.width / 2),
      Math.max(VIEWPORT_MARGIN_PX, window.innerWidth - VIEWPORT_MARGIN_PX - size.width),
    );
    const below = rect.bottom + 6;
    // Taller than the viewport allows: pin to the top margin and let the
    // internal scroll do the rest.
    const fitsNowhere = size.height > window.innerHeight - 2 * VIEWPORT_MARGIN_PX;
    const top = fitsNowhere
      ? VIEWPORT_MARGIN_PX
      : below + size.height > window.innerHeight - VIEWPORT_MARGIN_PX
        ? Math.max(VIEWPORT_MARGIN_PX, rect.top - 6 - size.height)
        : below;
    setPosition({ left, top });
  }, [open, sheetMode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);

    if (sheetMode) {
      // The sheet closes on ✕, backdrop or Escape ONLY. No pointer or scroll
      // listeners: on touch screens those are exactly the gestures needed to
      // READ a long table.
      return () => document.removeEventListener('keydown', onKeyDown);
    }

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      // The bubble lives in a body portal: neither ancestor contains the other.
      if (rootRef.current?.contains(target) || bubbleRef.current?.contains(target)) return;
      setOpen(false);
    };
    // A fixed bubble does not follow its trigger — fold it away on scroll
    // rather than letting it float detached over unrelated content. Scrolls
    // INSIDE the bubble are the exception (a long detail table scrolls within
    // its own max-height).
    const onScroll = (event: Event) => {
      if (bubbleRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [open, sheetMode]);

  return (
    <span ref={rootRef} className="relative inline-flex align-middle">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openAsAppropriate())}
        className={`inline-flex h-5 w-5 items-center justify-center rounded-full transition-colors ${
          open ? 'text-orange-300' : 'text-zinc-600 hover:text-zinc-400'
        }`}
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      {open &&
        !sheetMode &&
        // Body portal: rendered in place, the admin Panel's backdrop-filter
        // creates a containing block that hijacks position:fixed — the bubble
        // landed offset from its computed coordinates and could leave the
        // viewport.
        createPortal(
          <span
            ref={bubbleRef}
            style={{
              left: position?.left ?? 0,
              top: position?.top ?? 0,
              visibility: position ? 'visible' : 'hidden',
              width: `min(${BUBBLE_WIDTH_PX}px, calc(100vw - ${2 * VIEWPORT_MARGIN_PX}px))`,
            }}
            // @container: the detail table inside switches to two columns
            // based on the BUBBLE's width, not the viewport's.
            className="@container fixed z-50 block max-h-[70vh] overflow-y-auto overscroll-contain rounded-lg border border-white/10 bg-zinc-900 p-3 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-zinc-300 shadow-xl shadow-black/40"
          >
            {text}
          </span>,
          document.body,
        )}
      {open &&
        sheetMode &&
        createPortal(
          <span className="fixed inset-0 z-50 block">
            <span
              aria-hidden
              onClick={() => setOpen(false)}
              className="absolute inset-0 block bg-black/60"
            />
            <span
              role="dialog"
              aria-label={label}
              className="@container absolute inset-x-0 bottom-0 block max-h-[80vh] overflow-y-auto overscroll-contain rounded-t-2xl border-t border-white/10 bg-zinc-900 pb-6 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-zinc-300 shadow-2xl shadow-black/60"
            >
              <span className="sticky top-0 z-10 flex items-center gap-2 border-b border-white/5 bg-zinc-900/95 px-4 py-3 backdrop-blur">
                <span className="min-w-0 flex-1 truncate text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  {label}
                </span>
                <button
                  type="button"
                  aria-label="Fermer"
                  onClick={() => setOpen(false)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/5 text-zinc-300 hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </span>
              <span className="block px-4 pt-3">{text}</span>
            </span>
          </span>,
          document.body,
        )}
    </span>
  );
}
