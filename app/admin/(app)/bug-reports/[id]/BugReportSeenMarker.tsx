'use client';

import { useEffect } from 'react';

export function BugReportSeenMarker({
  reportId,
  alreadySeen,
}: {
  reportId: string;
  alreadySeen: boolean;
}) {
  useEffect(() => {
    if (alreadySeen) {
      return;
    }

    fetch(`/api/admin/bug-reports/${reportId}/seen`, {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => {
      // Best effort: this only clears the admin notification badge.
    });
  }, [alreadySeen, reportId]);

  return null;
}
