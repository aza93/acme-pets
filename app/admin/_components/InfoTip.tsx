'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle } from 'lucide-react';

// 420, not 320: the journal tooltips carry real content — a quiz question with
// its three options, a list of chosen foods — and at 320 those wrapped into an
// unreadable column. Still clamped to the viewport, so a phone gets the full
// width minus the margins.
const BUBBLE_WIDTH_PX = 420;
const VIEWPORT_MARGIN_PX = 12;

/**
 * Methodology tooltip: the explanation stays one tap away instead of graying
 * out the whole page under paragraphs of caveats. Toggled on CLICK (hover-only
 * tooltips do not exist on touch screens), closed on outside tap, Escape or
 * scroll. The bubble is position:FIXED and clamped inside the viewport: an
 * absolute bubble was clipped by the admin Panel's overflow-hidden, and a
 * trigger near a screen edge would spill the text off-screen on mobile.
 */
export function InfoTip({ text, label = 'Explication' }: { text: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);

  // Two-pass placement: render the bubble hidden first, MEASURE it, then
  // clamp — computing from constants alone let a long text spill past the
  // right edge and below the fold on a phone screen.
  useLayoutEffect(() => {
    if (!open) {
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
    // Below the trigger by default; above it when the bottom edge would leave
    // the viewport (trigger sitting near the bottom of the screen).
    const below = rect.bottom + 6;
    // Taller than the viewport allows (max-h caps it, but a bubble opened low
    // on the screen could still overflow the fold): pin it to the top margin
    // and let its internal scroll do the rest.
    const fitsNowhere = size.height > window.innerHeight - 2 * VIEWPORT_MARGIN_PX;
    const top = fitsNowhere
      ? VIEWPORT_MARGIN_PX
      : below + size.height > window.innerHeight - VIEWPORT_MARGIN_PX
        ? Math.max(VIEWPORT_MARGIN_PX, rect.top - 6 - size.height)
        : below;
    setPosition({ left, top });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      // The bubble lives in a body portal: neither ancestor contains the other.
      if (rootRef.current?.contains(target) || bubbleRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    // A fixed bubble does not follow its trigger — fold it away on scroll
    // rather than letting it float detached over unrelated content. Scrolls
    // INSIDE the bubble are the exception: a long detail table scrolls within
    // its own max-height, and closing on that very gesture locked phones out
    // of the bottom rows (founder 13/08).
    const onScroll = (event: Event) => {
      if (bubbleRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [open]);

  return (
    <span ref={rootRef} className="relative inline-flex align-middle">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex h-5 w-5 items-center justify-center rounded-full transition-colors ${
          open ? 'text-orange-300' : 'text-zinc-600 hover:text-zinc-400'
        }`}
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      {open &&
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
            // based on the BUBBLE's width, not the viewport's — a media query
            // would have given a 420px bubble two columns on a desktop and
            // squeezed them just as badly as before.
            className="@container fixed z-50 block max-h-[70vh] overflow-y-auto overscroll-contain rounded-lg border border-white/10 bg-zinc-900 p-3 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-zinc-300 shadow-xl shadow-black/40"
          >
            {text}
          </span>,
          document.body,
        )}
    </span>
  );
}
