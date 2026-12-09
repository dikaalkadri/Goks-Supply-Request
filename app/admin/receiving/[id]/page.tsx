'use client';

import { use } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminReceivingTabs from '@/components/receiving/AdminReceivingTabs';
import ReceivingDetailLoader from '@/components/receiving/ReceivingDetailLoader';

export default function AdminReceivingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <AdminLayout>
      <div className="w-full px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
        <AdminReceivingTabs />
        <ReceivingDetailLoader
          apiUrl={`/api/admin/receiving/${id}`}
          itemsUrl="/api/admin/receiving/items"
          backHref="/admin/receiving/history"
          backLabel="Kembali ke riwayat penerimaan"
        />
      </div>
    </AdminLayout>
  );
}
