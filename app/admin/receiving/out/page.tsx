'use client';

import AdminLayout from '@/components/admin/AdminLayout';
import AdminPage from '@/components/admin/AdminPage';
import AdminReceivingTabs from '@/components/receiving/AdminReceivingTabs';
import OutList from '@/components/receiving/OutList';

export default function AdminBarangKeluarPage() {
  return (
    <AdminLayout>
      <AdminPage title="Barang Keluar" subtitle="Barang yang keluar dari kantor, dari stok bagus maupun stok reject.">
        <AdminReceivingTabs />
        <OutList view="out" admin />
      </AdminPage>
    </AdminLayout>
  );
}
