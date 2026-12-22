import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AlreadySignedIn } from '@/components/auth/AlreadySignedIn';
import { getAuthSession } from '@/lib/auth';
import { constructMetadata } from '@/lib/seo';
import { RegisterForm } from './RegisterForm';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ plan?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'seo' });
  return constructMetadata({ title: t('register.title'), locale, path: '/register', noIndex: true });
}

export default async function RegisterPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await getAuthSession();
  if (session) return <AlreadySignedIn email={session.user.email} />;

  const { plan } = await searchParams;
  // Only a plan somebody picked is named on the page; the trial is Premium otherwise.
  return <RegisterForm chosenPlan={plan === 'essential' || plan === 'premium' ? plan : null} />;
}
