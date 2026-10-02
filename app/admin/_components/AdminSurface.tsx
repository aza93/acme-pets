'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';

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

export function TableScroll({ children, className = '', label }: { children: ReactNode; className?: string; label?: string }) {
  const t = useTranslations('adminUi');
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const measure = () => {
    const node = ref.current;
    if (!node) return;
    const left = node.scrollLeft > 1;
    const right = node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
    setEdges(previous => previous.left === left && previous.right === right ? previous : { left, right });
  };
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    return () => observer.disconnect();
  }, [children]);
  return (
    <div className="admin-table-frame" data-left={edges.left} data-right={edges.right}>
      {(edges.left || edges.right) && <p className="admin-table-hint" aria-hidden="true">↔ {t('tableScroll')}</p>}
      <div ref={ref} role="region" tabIndex={0} aria-label={label ?? `${t('table')} — ${t('tableScroll')}`} onScroll={measure} className={`admin-table-scroll ${className}`}>
        {children}
      </div>
    </div>
  );
}
