'use client';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createPublicClient, http, formatUnits, parseAbi } from 'viem';
import { api } from '@/lib/api';
import { useWallet } from '@/lib/wallet';

const ERC20_BAL_ABI = parseAbi(['function balanceOf(address owner) view returns (uint256)']);

export default function InteractiveTransferPage() {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const { user, address, sendTx } = useWallet();
  const [assets, setAssets] = useState<any[]>([]);
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [balanceNonce, setBalanceNonce] = useState(0);
  const refreshBalances = useCallback(() => setBalanceNonce((n) => n + 1), []);

  useEffect(() => {
    api.get('/assets').then((res) => {
      if (Array.isArray(res)) setAssets(res);
    }).catch(() => {});
  }, []);

  // Fetch real on-chain ERC-20 balances for connected wallet
  useEffect(() => {
    if (!address || assets.length === 0) {
      setBalances({});
      return;
    }
    const rpcUrl = typeof window !== 'undefined' ? window.location.origin + '/rpc' : '/rpc';
    const client = createPublicClient({ transport: http(rpcUrl) });

    (async () => {
      const next: Record<string, number> = {};
      for (const a of assets) {
        if (!a.address) continue;
        try {
          const raw = await client.readContract({
            address: a.address as `0x${string}`,
            abi: ERC20_BAL_ABI,
            functionName: 'balanceOf',
            args: [address as `0x${string}`],
            // viem 2.58 types require this key on EIP-7702-capable calls; it is unused here.
            authorizationList: undefined,
          });
          const val = Number(formatUnits(raw, a.decimals || 8));
          const cleanSym = a.symbol.replace(/^(sg|t)/i, '').toUpperCase();
          next[cleanSym] = (next[cleanSym] || 0) + val;
          next[a.symbol.toUpperCase()] = val;
        } catch {
          // ignore if contract not on active chain
        }
      }
      setBalances(next);
      iframeRef.current?.contentWindow?.postMessage({ type: 'STOCKGIFTS_BALANCES', balances: next }, '*');
    })();
  }, [address, assets, balanceNonce]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.type !== 'STOCKGIFTS_SEND') return;

      const reply = (payload: any) => {
        iframeRef.current?.contentWindow?.postMessage(payload, '*');
      };

      try {
        if (!user || !address) {
          throw new Error('Please connect your wallet first (top right) to send or buy on-chain.');
        }

        const ticker = String(data.stock?.ticker || '').toUpperCase();
        const matchedAsset =
          assets.find(
            (a) =>
              a.giftable &&
              (a.symbol.toUpperCase() === ticker ||
                a.symbol.toUpperCase() === `SG${ticker}` ||
                a.symbol.toUpperCase() === `T${ticker}`)
          ) || assets.find((a) => a.giftable);

        if (!matchedAsset) {
          throw new Error('No giftable on-chain asset found in database.');
        }

        const owned = Number(balances[ticker] || 0);
        const amountNeeded = Number(data.amountUnits || 1);
        const hasRecipient = Boolean(data.recipientAddress || data.recipientEmail);

        // If user does not own enough shares, acquire real share-units via the TEST faucet
        // (the relayer mints to the caller's wallet — no user signature required).
        if (owned < amountNeeded) {
          reply({ type: 'STOCKGIFTS_STATUS', message: 'Acquiring stock on Base...' });
          try {
            await api.post(`/assets/${matchedAsset.id}/faucet`, { address, amountUnits: String(amountNeeded) });
          } catch (faucetErr: any) {
            throw new Error(faucetErr?.message || `Could not acquire ${ticker} (Owned: ${owned} sh). Please try again.`);
          }
          refreshBalances();
        }

        // No recipient given → the acquired shares simply remain in the buyer's own
        // wallet (real on-chain balance), so they can send them later. No escrow, no fake.
        if (!hasRecipient) {
          reply({
            type: 'STOCKGIFTS_SENT_OK',
            ticker: data.stock?.ticker || matchedAsset.symbol,
            selfAcquired: true,
            ownedUnits: Math.max(owned, amountNeeded),
          });
          return;
        }

        reply({ type: 'STOCKGIFTS_STATUS', message: 'Creating escrow...' });
        const body: any = {
          assetId: matchedAsset.id,
          amountUnits: String(amountNeeded),
          message: `Gifted ${data.stock?.name || matchedAsset.symbol} via StockGifts 3D`,
          design: 'classic',
          expiresAt: new Date(Date.now() + 14 * 86400e3).toISOString(),
        };

        if (data.recipientAddress) {
          body.recipientAddress = data.recipientAddress;
        }
        if (data.recipientEmail) {
          body.recipientEmail = data.recipientEmail;
        }

        const created = await api.post('/gifts', body);
        const txs = created.txs;

        let fundTx = '';
        if (txs?.approve) {
          reply({ type: 'STOCKGIFTS_STATUS', message: 'Sign Approve in Wallet...' });
          await sendTx(txs.approve);
        }
        if (txs?.fund) {
          reply({ type: 'STOCKGIFTS_STATUS', message: 'Sign Escrow in Wallet...' });
          fundTx = await sendTx(txs.fund);
          reply({ type: 'STOCKGIFTS_STATUS', message: 'Confirming on Base...' });
          await api.post(`/gifts/${created.gift.id}/fund`, { txHash: fundTx });
        }

        refreshBalances();
        reply({
          type: 'STOCKGIFTS_SENT_OK',
          ticker: data.stock?.ticker || matchedAsset.symbol,
          recipientAddress: data.recipientAddress,
          txHash: fundTx,
          claimUrl: created.claimUrl,
        });
      } catch (err: any) {
        reply({
          type: 'STOCKGIFTS_SENT_ERR',
          message: err?.message || 'On-chain transaction failed.',
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [user, address, sendTx, assets, balances, refreshBalances]);

  return (
    <div style={{ width: '100%', height: 'calc(100vh - 120px)', minHeight: 620, borderRadius: 24, overflow: 'hidden', border: '1px solid #E2E8F0', background: '#123eb3' }}>
      <iframe
        ref={iframeRef}
        src="/interactive-transfer.html"
        onLoad={() => {
          iframeRef.current?.contentWindow?.postMessage({ type: 'STOCKGIFTS_BALANCES', balances }, '*');
        }}
        title="Interactive 3D Stock Transfer"
        style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
      />
    </div>
  );
}
