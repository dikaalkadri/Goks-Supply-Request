'use client';

import AdminLayout from '@/components/admin/AdminLayout';
import AdminPage from '@/components/admin/AdminPage';
import AdminReceivingTabs from '@/components/receiving/AdminReceivingTabs';
import OutList from '@/components/receiving/OutList';

export default function AdminBarangRejectPage() {
  return (
    <AdminLayout>
      <AdminPage title="Barang Reject" subtitle="Barang rusak yang dipisahkan dari stok bagus dan masih di kantor sampai dikeluarkan.">
        <AdminReceivingTabs />
        <OutList view="reject" admin />
      </AdminPage>
    </AdminLayout>
  );
}
