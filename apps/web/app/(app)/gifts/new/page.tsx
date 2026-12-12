'use client';
import { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import SendStockGiftModal from '@/components/SendStockGiftModal';

function NewGiftRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const asset = searchParams.get('asset') || undefined;

  return (
    <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <SendStockGiftModal
        isOpen={true}
        preselectedTicker={asset}
        onClose={() => router.push('/gifts')}
        onSuccess={() => router.push('/gifts')}
      />
    </div>
  );
}

export default function NewGiftPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: 'center' }}>Loading...</div>}>
      <NewGiftRedirect />
    </Suspense>
  );
}
