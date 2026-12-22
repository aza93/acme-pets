import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { signInAsCustomer, signOutCustomer } from '@/app/demo-actions';
import { ReportBugButton } from '@/components/demo/ReportBugButton';
import { getAuthSession } from '@/lib/auth';
import { APP_LOCALES, isAppLocale } from '@/lib/locales';

// STAND-IN for the customer's space: just enough to open the bug report
// window, with or without an account, in the five languages.
export default async function CustomerPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isAppLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('demo');
  const session = await getAuthSession();

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-4 py-10">
      <nav aria-label={t('languages')} className="mb-4 flex gap-1">
        {APP_LOCALES.map((code) => (
          <Link
            key={code}
            href={`/${code}`}
            aria-current={code === locale ? 'page' : undefined}
            className="inline-flex h-11 min-w-11 items-center justify-center rounded-xl text-sm font-medium uppercase text-slate-500 hover:text-slate-950 aria-[current=page]:bg-white aria-[current=page]:text-slate-950 aria-[current=page]:shadow-sm"
          >
            {code}
          </Link>
        ))}
      </nav>

      <section className="app-surface-panel rounded-[28px] p-6 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950">{t('title')}</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600 [overflow-wrap:anywhere]">
          {session ? t('signedIn', { email: session.user.email }) : t('visitor')}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <ReportBugButton />
          <form action={(session ? signOutCustomer : signInAsCustomer).bind(null, locale)}>
            <button
              type="submit"
              className="app-control inline-flex min-h-12 items-center justify-center rounded-[1.1rem] px-5 py-3 text-sm font-semibold text-slate-700"
            >
              {session ? t('signOut') : t('signIn')}
            </button>
          </form>
        </div>
      </section>

      <p className="mt-6 px-1 text-sm text-slate-600">
        <Link href="/admin/bug-reports" className="font-medium text-orange-700 underline-offset-2 hover:underline">
          {t('backOffice')}
        </Link>
      </p>
    </main>
  );
}
