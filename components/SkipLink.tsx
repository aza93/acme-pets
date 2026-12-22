'use client';

import { useTranslations } from 'next-intl';
import { SKIP_LINK_CLASS_NAME } from './skip-link-styles';

/**
 * Skip Link component for keyboard accessibility
 * Allows users to skip directly to main content
 */
export function SkipLink() {
  const t = useTranslations('nav');
  return (
    <a
      href="#main-content"
      className={SKIP_LINK_CLASS_NAME}
    >
      {t('skipToContent')}
    </a>
  );
}
