/** Classes of a sign-in or sign-up field with an icon on its left. */
export function authFieldClass(state: 'neutral' | 'error'): string {
  return `auth-input-base w-full py-3.5 pl-12 pr-4 auth-input-${state}`;
}

export const authSubmitClass = 'auth-primary-button flex w-full items-center justify-center gap-2 px-6 py-3.5 text-base font-semibold aria-disabled:cursor-wait sm:text-[1.02rem]';
export const authLabelClass = 'mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200';
export const authErrorClass = 'text-sm font-medium text-red-600 dark:text-red-400';
