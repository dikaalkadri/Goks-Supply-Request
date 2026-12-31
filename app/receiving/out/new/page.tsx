'use client';

import { use } from 'react';
import PicShell from '@/components/receiving/PicShell';
import OutForm from '@/components/receiving/OutForm';

// ?from=reject opens the form with reject stock selected
export default function NewOutPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = use(searchParams);
  return <PicShell>{(me) => <OutForm me={me} view="out" initialSource={from === 'reject' ? 'reject' : 'good'} />}</PicShell>;
}
