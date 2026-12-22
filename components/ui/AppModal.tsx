'use client';

import { useCallback, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useFocusTrap } from '@/hooks/useFocusTrap';

interface AppModalProps {
  titleId: string;
  title: string;
  description?: string;
  /** Id of a description rendered inside the body instead of the header. */
  describedById?: string;
  icon?: ReactNode;
  closeLabel?: string;
  onClose?: () => void;
  onBackdropClick?: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'md' | 'lg' | 'xl';
  bodyClassName?: string;
  panelClassName?: string;
  stickyHeader?: boolean;
  bodyScrollable?: boolean;
}

const SIZE_CLASSNAME: Record<NonNullable<AppModalProps['size']>, string> = {
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
};

const subscribeToClientSnapshot = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function AppModal({
  titleId,
  title,
  description,
  describedById,
  icon,
  closeLabel,
  onClose,
  onBackdropClick,
  children,
  footer,
  size = 'md',
  bodyClassName = '',
  panelClassName = '',
  stickyHeader = false,
  bodyScrollable = true,
}: AppModalProps) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const handleEscape = useCallback(() => {
    onCloseRef.current?.();
  }, []);
  const mounted = useSyncExternalStore(
    subscribeToClientSnapshot,
    getClientSnapshot,
    getServerSnapshot
  );
  const panelRef = useFocusTrap(mounted, onClose ? handleEscape : undefined);

  // Lock body scroll while the modal is open so touch-scrolling over the
  // backdrop doesn't scroll the page behind it (matches Header / UserMenu).
  useEffect(() => {
    if (!mounted) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mounted]);

  // Selecting text in a field and letting go outside the panel is a click on the
  // backdrop for the browser. It used to close the form, and empty it.
  const pressStartedOnBackdrop = useRef(false);

  const hasBody = children !== undefined && children !== null && children !== false;

  const headerClassName = stickyHeader
    ? 'sticky top-0 z-10 border-b border-slate-200/80 bg-white/92 backdrop-blur-md dark:border-white/8 dark:bg-slate-950/88'
    : 'border-b border-slate-200/80 dark:border-white/8';

  if (!mounted) {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/48 p-3 backdrop-blur-md sm:items-center sm:p-6"
      onPointerDown={(event) => {
        pressStartedOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={() => {
        if (pressStartedOnBackdrop.current) onBackdropClick?.();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? `${titleId}-description` : describedById}
        onClick={(event) => event.stopPropagation()}
        tabIndex={-1}
        className={`app-modal-panel app-modal-shell ${SIZE_CLASSNAME[size]} flex w-full max-h-[min(92vh,54rem)] flex-col overflow-hidden rounded-[30px] ${panelClassName}`.trim()}
      >
        <div className={`flex shrink-0 items-start gap-4 px-5 py-5 sm:px-6 ${headerClassName}`.trim()}>
          {icon ? (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] bg-slate-950/[0.03] text-slate-700 dark:bg-white/6 dark:text-slate-200">
              {icon}
            </div>
          ) : null}

          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-lg font-semibold tracking-tight text-slate-950 dark:text-white sm:text-xl">
              {title}
            </h2>
            {description ? (
              <p id={`${titleId}-description`} className="mt-1.5 text-sm leading-6 text-slate-600 dark:text-slate-300">
                {description}
              </p>
            ) : null}
          </div>

          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="app-icon-button relative flex h-10 w-10 before:absolute before:-inset-[3px] shrink-0 items-center justify-center rounded-[16px]"
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          ) : null}
        </div>

        {/* Body uses flex-1 + min-h-0 so it absorbs the remaining space and
            scrolls internally; the footer below stays anchored at the bottom
            instead of being pushed off the panel by overflowing content. */}
        {hasBody ? (
          <div className={`min-h-0 flex-1 ${bodyScrollable ? 'overflow-y-auto' : 'overflow-hidden'} px-5 py-5 sm:px-6 ${bodyClassName}`.trim()}>
            {children}
          </div>
        ) : null}

        {footer ? (
          <div className={`shrink-0 ${hasBody ? 'border-t border-slate-200/80 dark:border-white/8' : ''} px-5 py-5 sm:px-6`.trim()}>
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
