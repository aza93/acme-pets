import { getLocale } from 'next-intl/server';
import { NotFoundMessage } from '@/components/NotFoundMessage';

export default async function NotFound() {
  return <NotFoundMessage locale={await getLocale()} />;
}
