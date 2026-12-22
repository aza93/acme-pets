'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { BugReportDialog } from './BugReportDialog';

/** The way in for a visitor: the menu that holds the other one needs an account. */
export function ReportProblemButton({ className }: { className: string }) {
  const t = useTranslations('userMenu');
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>{t('reportBug')}</button>
      <BugReportDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
