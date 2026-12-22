'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export function PageHeaderFrame({ children, compact = false }: { children: ReactNode; compact?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const header = ref.current;
    const content = header?.closest<HTMLElement>('.admin-content');
    if (!header || !content) return;
    // The tabs pin right under a sticky header; on a phone the full header
    // scrolls away (admin.css, < 640 px) and takes no room above them. Wider,
    // its height is kept as before: the anchors' scroll margin counts it.
    const phone = window.matchMedia('(max-width: 639px)');
    const measure = () => content.style.setProperty(
      '--admin-page-header-height',
      `${phone.matches && getComputedStyle(header).position !== 'sticky' ? 0 : header.getBoundingClientRect().height}px`,
    );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} className={compact ? 'admin-page-header admin-page-header--compact' : 'admin-page-header'}>{children}</div>;
}
