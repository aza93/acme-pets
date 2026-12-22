import Link from 'next/link';
import { PageHeader } from '@/app/admin/_components/ui';

export default function AdminNotFound() {
  return (
    <>
      <PageHeader title="Not found" description="The address is wrong, or this record has been deleted since." />
      <Link href="/admin/bug-reports" className="text-sm text-orange-300 hover:text-orange-200">Bug reports</Link>
    </>
  );
}
