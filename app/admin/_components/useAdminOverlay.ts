'use client';

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { usePathname } from 'next/navigation';

type ElementRef = RefObject<HTMLElement | null>;
type OverlayRegistration = { close: () => void };
let currentOverlay: OverlayRegistration | null = null;
const scrollLocks = new Set<symbol>();
let unlockedOverflow = '';

function lockPageScroll() {
  const owner = Symbol('admin-overlay');
  if (scrollLocks.size === 0) unlockedOverflow = document.body.style.overflow;
  scrollLocks.add(owner);
  document.body.style.overflow = 'hidden';
  return () => {
    scrollLocks.delete(owner);
    if (scrollLocks.size === 0) document.body.style.overflow = unlockedOverflow;
  };
}

/** Coordinates transient admin panels, including portals and native dialogs. */
export function useAdminOverlay({
  open,
  onClose,
  triggerRef,
  contentRef,
  dismissOutside = true,
  lockScroll = false,
}: {
  open: boolean;
  onClose: () => void;
  triggerRef?: ElementRef;
  contentRef?: ElementRef;
  dismissOutside?: boolean;
  lockScroll?: boolean;
}) {
  const pathname = usePathname();
  const closeRef = useRef(onClose);
  useLayoutEffect(() => { closeRef.current = onClose; }, [onClose]);

  useLayoutEffect(() => {
    if (!open) return;
    const registration = { close: () => closeRef.current() };
    currentOverlay?.close();
    currentOverlay = registration;
    return () => {
      if (currentOverlay === registration) currentOverlay = null;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trigger = triggerRef?.current;
    const content = contentRef?.current;
    const unlockScroll = lockScroll ? lockPageScroll() : undefined;
    const close = () => {
      closeRef.current();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!dismissOutside || trigger?.contains(target)) return;
      const content = contentRef?.current;
      if (content?.contains(target) && !(content instanceof HTMLDialogElement && target === content)) return;
      // A native dialog receives backdrop events on itself.
      if (contentRef?.current instanceof HTMLDialogElement && target === contentRef.current) {
        const rect = contentRef.current.getBoundingClientRect();
        if (event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom) return;
      }
      close();
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    const navigation = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[href]')) close();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', keydown);
    // Bubble phase, never capture: React dispatches clicks from its own
    // document listener, registered earlier. Closing in the capture phase
    // unmounted a panel's <Link> before its onClick could run, so every bell
    // line fell back to a full page reload, and that reload could render the
    // bell before the line's « seen » request landed.
    document.addEventListener('click', navigation);
    window.addEventListener('popstate', close);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', keydown);
      document.removeEventListener('click', navigation);
      window.removeEventListener('popstate', close);
      unlockScroll?.();
      if (!currentOverlay && trigger?.isConnected && (document.activeElement === document.body || content?.contains(document.activeElement))) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [open, triggerRef, contentRef, dismissOutside, lockScroll]);

  useEffect(() => {
    if (!open) return;
    return () => { closeRef.current(); };
  }, [pathname, open]);
}
