'use client';
import React, { useEffect } from 'react';
import { WalletProvider } from '@/lib/wallet';

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    // Intercept internal extension communication errors (e.g. MetaMask inpage.js)
    // so Turbopack/Next.js runtime overlay doesn't treat extension background noise as app crash
    const handleRejection = (event: PromiseRejectionEvent) => {
      const msg = event?.reason?.message || String(event?.reason || '');
      if (/MetaMask extension not found/i.test(msg) || /Failed to connect to MetaMask/i.test(msg)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    const handleError = (event: ErrorEvent) => {
      const msg = event?.message || '';
      const src = event?.filename || '';
      if (/inpage\.js/i.test(src) || /MetaMask/i.test(msg)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener('unhandledrejection', handleRejection);
    window.addEventListener('error', handleError);
    return () => {
      window.removeEventListener('unhandledrejection', handleRejection);
      window.removeEventListener('error', handleError);
    };
  }, []);

  return <WalletProvider>{children}</WalletProvider>;
}
