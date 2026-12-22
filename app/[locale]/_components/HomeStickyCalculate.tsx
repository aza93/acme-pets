'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from '@/i18n/navigation';

export default function HomeStickyCalculate({ label }: { label: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const heroButton = document.getElementById('home-hero-calculate');
    if (!heroButton) return;

    const mobile = window.matchMedia('(max-width: 767px)');
    const targets = Array.from(document.querySelectorAll<HTMLElement>(
      'a[href$="/kibble-check"], footer',
    )).filter((target) => !target.closest('[data-home-sticky-calculate]'));
    const inView = new Set<Element>();
    const syncVisibility = () => {
      setVisible(
        mobile.matches &&
        heroButton.getBoundingClientRect().bottom <= 0 &&
        inView.size === 0 &&
        document.body.dataset.mobileMenuOpen === undefined &&
        !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName ?? ''),
      );
    };

    // The footer keeps its legal links clear; any visible link to the same
    // page already gives the visitor the same next step.
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        // At threshold 0, an edge contact may be the only entry notification.
        // Check the target's size so hidden links still cannot suppress the bar.
        if (entry.isIntersecting && entry.boundingClientRect.width > 0 && entry.boundingClientRect.height > 0) {
          inView.add(entry.target);
        } else {
          inView.delete(entry.target);
        }
      }
      syncVisibility();
    });
    targets.forEach((target) => observer.observe(target));

    const bodyObserver = new MutationObserver(syncVisibility);
    bodyObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-mobile-menu-open'],
    });
    mobile.addEventListener('change', syncVisibility);
    document.addEventListener('focusin', syncVisibility);
    document.addEventListener('focusout', syncVisibility);

    return () => {
      observer.disconnect();
      bodyObserver.disconnect();
      mobile.removeEventListener('change', syncVisibility);
      document.removeEventListener('focusin', syncVisibility);
      document.removeEventListener('focusout', syncVisibility);
    };
  }, [label]);

  if (!visible) return null;

  return createPortal(
    <div
      data-home-sticky-calculate
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-4 pt-2 backdrop-blur-md [padding-bottom:calc(env(safe-area-inset-bottom)+8px)] dark:border-white/10 dark:bg-slate-900/95 md:hidden"
    >
      <Link
        href="/kibble-check"
        prefetch={false}
        className="mx-auto flex min-h-11 max-w-md items-center justify-center rounded-2xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-orange-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
      >
        {label}
      </Link>
    </div>,
    document.body,
  );
}
