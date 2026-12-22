import { PRODUCT_NAME } from '@/constants/brand';

/** The product's logo is an image. The extract writes a neutral name instead. */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`font-display whitespace-nowrap font-bold leading-none tracking-[-0.03em] text-orange-600 dark:text-orange-400 ${className}`}>
      {PRODUCT_NAME}
    </span>
  );
}
