'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Bug } from 'lucide-react';
import { BugReportDialog } from '@/components/bug-report/BugReportDialog';

export function ReportBugButton() {
  const t = useTranslations('demo');
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="auth-primary-button inline-flex min-h-12 items-center justify-center gap-2 px-5 py-3 text-sm font-semibold"
      >
        <Bug aria-hidden="true" className="h-4 w-4" />
        {t('reportBug')}
      </button>
      <BugReportDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
