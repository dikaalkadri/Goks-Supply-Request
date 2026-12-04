import { redirect } from 'next/navigation';

// Admin (warehouse) now logs in on the single login page "/". proxy.ts sends
// a logged-in warehouse from /admin to the dashboard; this is the fallback.
export default function AdminIndexPage() {
  redirect('/admin/dashboard');
}
