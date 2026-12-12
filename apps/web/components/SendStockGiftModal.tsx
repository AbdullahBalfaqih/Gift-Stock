'use client';
import React, { useState, useEffect, useRef } from 'react';
import {
  TrendUp,
  Coins,
  PaperPlaneTilt,
  Clipboard,
  CaretDown,
  X as CloseIcon,
  CheckCircle,
  WarningCircle,
  Link as LinkIcon,
  CalendarBlank,
  Copy,
  Check,
} from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { useWallet } from '@/lib/wallet';

export interface GiftOptionStock {
  id: string;
  ticker: string;
  name: string;
  shares: number;
  marketPrice: number;
  dbAssetId?: string;
  contractAddress?: string;
  logoType?: 'apple' | 'nvda' | 'nflx' | 'amak' | 'tsla' | 'msft' | 'generic';
}

const DEFAULT_GIFT_STOCKS: GiftOptionStock[] = [
  { id: 'aapl', ticker: 'AAPL', name: 'Apple Inc.', shares: 12.5, marketPrice: 228.40, logoType: 'apple' },
  { id: 'nvda', ticker: 'NVDA', name: 'NVIDIA Corp.', shares: 11.2, marketPrice: 142.60, logoType: 'nvda' },
  { id: 'tsla', ticker: 'TSLA', name: 'Tesla Inc.', shares: 5.0, marketPrice: 248.50, logoType: 'tsla' },
  { id: 'msft', ticker: 'MSFT', name: 'Microsoft Corp.', shares: 4.0, marketPrice: 422.80, logoType: 'msft' },
  { id: 'nflx', ticker: 'NFLX', name: 'Netflix Inc.', shares: 1.8, marketPrice: 685.20, logoType: 'nflx' },
  { id: 'amak', ticker: 'AMAK', name: 'Al Masane Mining', shares: 42.0, marketPrice: 21.45, logoType: 'amak' },
];

interface SendStockGiftModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedTicker?: string;
  initialAmountUnits?: number;
  initialRecipient?: string;
  onSuccess?: (msg: string) => void;
}

export default function SendStockGiftModal({
  isOpen,
  onClose,
  preselectedTicker,
  initialAmountUnits,
  initialRecipient,
  onSuccess,
}: SendStockGiftModalProps) {
  const { user, sendTx } = useWallet();
  const [stocks, setStocks] = useState<GiftOptionStock[]>(DEFAULT_GIFT_STOCKS);
  const [selectedStockId, setSelectedStockId] = useState<string>(DEFAULT_GIFT_STOCKS[0].id);

  // Fractional / USD vs Shares mode
  const [amountMode, setAmountMode] = useState<'shares' | 'usd'>('usd');
  const [inputValue, setInputValue] = useState<string>('50');

  // Recipient mode: Direct wallet vs Open Claim Link
  const [recipientMode, setRecipientMode] = useState<'wallet' | 'link'>('link');
  const [recipientAddress, setRecipientAddress] = useState<string>('');

  // Optional scheduling
  const [scheduleEnabled, setScheduleEnabled] = useState<boolean>(false);
  const [unlockDate, setUnlockDate] = useState<string>('');
  const [giftMessage, setGiftMessage] = useState<string>('Happy investing!');

  const [stockMenuOpen, setStockMenuOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sentSuccess, setSentSuccess] = useState<boolean>(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [claimUrl, setClaimUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Fetch giftable assets from backend API
  useEffect(() => {
    api.get('/assets').then((res: any[]) => {
      if (Array.isArray(res) && res.length > 0) {
        const mapped = DEFAULT_GIFT_STOCKS.map((def) => {
          const found = res.find((a) =>
            a.symbol.toLowerCase() === def.ticker.toLowerCase() ||
            a.symbol.toLowerCase() === `sg${def.ticker.toLowerCase()}` ||
            a.symbol.toLowerCase() === `t${def.ticker.toLowerCase()}`
          );
          if (found) {
            return {
              ...def,
              dbAssetId: found.id,
              contractAddress: found.address,
            };
          }
          return def;
        });
        setStocks(mapped);
      }
    }).catch(() => {});
  }, []);

  // Set initial stock if preselectedTicker is provided
  useEffect(() => {
    if (preselectedTicker) {
      const match = stocks.find(
        (s) => s.ticker.toLowerCase() === preselectedTicker.toLowerCase() || s.id === preselectedTicker.toLowerCase()
      );
      if (match) setSelectedStockId(match.id);
    }
  }, [preselectedTicker, stocks]);

  // Apply prefill (amount / recipient) handed off from other surfaces when the modal opens.
  useEffect(() => {
    if (!isOpen) return;
    if (initialAmountUnits != null && initialAmountUnits > 0) {
      setAmountMode('shares');
      setInputValue(String(initialAmountUnits));
    }
    if (initialRecipient) {
      setRecipientMode('wallet');
      setRecipientAddress(initialRecipient);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Handle outside click for custom dropdown
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setStockMenuOpen(false);
      }
    };
    if (stockMenuOpen) document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [stockMenuOpen]);

  if (!isOpen) return null;

  const currentStock = stocks.find((s) => s.id === selectedStockId) || stocks[0];
  const numericInput = parseFloat(inputValue) || 0;
  const computedShares =
    amountMode === 'usd'
      ? Number((numericInput / currentStock.marketPrice).toFixed(6))
      : numericInput;
  const computedUsd =
    amountMode === 'usd'
      ? numericInput
      : Number((numericInput * currentStock.marketPrice).toFixed(2));

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setRecipientAddress(text.trim());
    } catch {
      // ignore
    }
  };

  const handleCopyLink = async () => {
    if (!claimUrl) return;
    try {
      await navigator.clipboard.writeText(claimUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (computedShares <= 0) return;
    if (recipientMode === 'wallet' && !recipientAddress.trim()) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setTxHash(null);
    setClaimUrl(null);

    try {
      if (!user) {
        throw new Error('Please connect your wallet first to sign the on-chain escrow transaction.');
      }
      if (!currentStock.dbAssetId) {
        throw new Error(`Asset ${currentStock.ticker} is not registered for on-chain gifting yet.`);
      }

      setStatusMessage('Creating gift escrow agreement...');
      const body: any = {
        assetId: currentStock.dbAssetId,
        amountUnits: String(computedShares),
        message: giftMessage.trim() || 'Gifted with StockGifts on Base',
        design: 'classic',
        expiresAt: new Date(Date.now() + 14 * 86400e3).toISOString(),
      };

      if (recipientMode === 'wallet') {
        body.recipientAddress = recipientAddress.trim();
      }
      if (scheduleEnabled && unlockDate) {
        body.unlockAt = new Date(unlockDate).toISOString();
      }

      const created = await api.post('/gifts', body);
      const txs = created.txs;

      let fundTx = '';
      if (txs?.approve) {
        setStatusMessage('Signing ERC20 token escrow approval on Base...');
        await sendTx(txs.approve);
      }

      if (txs?.fund) {
        setStatusMessage('Signing gift funding on Base Escrow contract...');
        fundTx = await sendTx(txs.fund);
        setTxHash(fundTx);

        setStatusMessage('Verifying settlement on Base blockchain...');
        await api.post(`/gifts/${created.gift.id}/fund`, { txHash: fundTx });
      }

      if (created.claimUrl) {
        setClaimUrl(created.claimUrl);
      } else if (created.gift?.public_id && created.secret) {
        setClaimUrl(`${window.location.origin}/claim/${created.gift.public_id}#s=${created.secret}`);
      }

      setIsSubmitting(false);
      setSentSuccess(true);

      const successMsg =
        recipientMode === 'link'
          ? `Gift link created for ${computedShares} ${currentStock.ticker} ($${computedUsd})! Escrowed on Base.`
          : `Successfully gifted ${computedShares} ${currentStock.ticker} to ${recipientAddress}! Verified on Base.`;
      if (onSuccess) onSuccess(successMsg);
    } catch (err: any) {
      console.error('Gift execution error:', err);
      setIsSubmitting(false);
      setErrorMessage(err?.message || 'Transaction failed or rejected by user.');
    }
  };

  return (
    <div className="member-modal-backdrop" onClick={onClose} style={{ zIndex: 9999 }}>
      <div
        className="member-modal-card gift-feature-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          maxWidth: 530,
          width: '92%',
          background: '#FFFFFF',
          borderRadius: 24,
          padding: '28px 30px',
          overflow: 'visible',
          fontFamily: 'Outfit, sans-serif',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.15)',
        }}
      >
        {/* Floating 3D Gift Box */}
        <div
          className="gift-floating-img-wrap"
          style={{
            position: 'absolute',
            top: -46,
            right: 56,
            width: 95,
            height: 95,
            pointerEvents: 'none',
            zIndex: 10,
            filter: 'drop-shadow(0 14px 22px rgba(0, 0, 0, 0.15))',
          }}
        >
          <img src="/gift-box-3d.png" alt="Gift Box" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </div>

        {/* Modal Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 }}>
          <div>
            <h2 className="dash-title" style={{ fontSize: 26, fontWeight: 400, color: '#151519', margin: 0, letterSpacing: '-0.8px' }}>
              Send Stock Gift
            </h2>
            <div style={{ fontSize: 13, color: '#64748B', marginTop: 3, fontWeight: 400 }}>
              Real On-Chain Escrow · Base Network
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="member-modal-close"
            style={{
              position: 'relative',
              top: -6,
              right: -6,
              background: '#F1F5F9',
              border: 'none',
              borderRadius: '50%',
              width: 32,
              height: 32,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#475569',
            }}
          >
            <CloseIcon size={14} weight="bold" />
          </button>
        </div>

        {sentSuccess ? (
          <div style={{ textAlign: 'center', padding: '18px 8px' }}>
            <div
              style={{
                width: 58,
                height: 58,
                borderRadius: 29,
                background: '#ECFDF5',
                color: '#059669',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 14px auto',
              }}
            >
              <CheckCircle size={34} weight="fill" />
            </div>
            <h3 style={{ fontSize: 20, fontWeight: 500, color: '#0F172A', margin: '0 0 6px 0' }}>
              Stock Gift Escrowed!
            </h3>
            <p style={{ fontSize: 13, color: '#64748B', margin: '0 0 14px 0' }}>
              {computedShares} {currentStock.ticker} (~${computedUsd}) locked on Base.
            </p>

            {claimUrl && (
              <div
                style={{
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: 14,
                  padding: '10px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  marginBottom: 12,
                }}
              >
                <span style={{ fontSize: 12, color: '#0F172A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {claimUrl}
                </span>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  style={{
                    background: '#0063F2',
                    color: '#FFF',
                    border: 'none',
                    borderRadius: 10,
                    padding: '6px 12px',
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    flexShrink: 0,
                  }}
                >
                  {copiedLink ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
                </button>
              </div>
            )}

            {txHash && (
              <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 10, padding: '8px 12px', fontSize: 11, color: '#0063F2', wordBreak: 'break-all' }}>
                Tx: {txHash.slice(0, 10)}...{txHash.slice(-8)} (Confirmed on Base)
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Row 1: Stock Asset + Fractional USD / Shares Amount */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {/* Field: Stock Asset */}
              <div style={{ position: 'relative' }} ref={dropdownRef}>
                <label className="inline-field-label" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, fontSize: 13, fontWeight: 500, color: '#334155' }}>
                  <TrendUp size={15} weight="fill" color="#0063F2" />
                  <span>Stock asset</span>
                </label>

                <button
                  type="button"
                  onClick={() => setStockMenuOpen((prev) => !prev)}
                  className="inline-custom-select-btn"
                  style={{
                    width: '100%',
                    height: 44,
                    padding: '0 12px',
                    borderRadius: 14,
                    border: '1px solid #E2E8F0',
                    background: '#F8FAFC',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ width: 20, height: 20, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {currentStock.logoType === 'apple' && <img src="https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/apple.svg" alt="Apple" style={{ width: 15, height: 15 }} />}
                      {currentStock.logoType === 'nvda' && <img src="https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/nvidia.svg" alt="Nvidia" style={{ width: 15, height: 15 }} />}
                      {currentStock.logoType === 'nflx' && <img src="https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/netflix.svg" alt="Netflix" style={{ width: 15, height: 15 }} />}
                      {currentStock.logoType === 'tsla' && <img src="https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/tesla.svg" alt="Tesla" style={{ width: 15, height: 15 }} />}
                      {currentStock.logoType === 'msft' && <img src="https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/microsoft.svg" alt="Microsoft" style={{ width: 15, height: 15 }} />}
                      {currentStock.logoType === 'amak' && (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                          <polygon points="12,2 22,20 2,20" stroke="#E5A93C" strokeWidth="2" fill="#0A3254" />
                          <polygon points="12,7 18,18 6,18" fill="#E5A93C" />
                        </svg>
                      )}
                    </span>
                    <strong style={{ fontSize: 14, color: '#0F172A', fontWeight: 500 }}>{currentStock.ticker}</strong>
                    <span style={{ fontSize: 12, color: '#64748B' }}>${currentStock.marketPrice}</span>
                  </span>
                  <CaretDown size={14} weight="bold" color="#64748B" />
                </button>

                {stockMenuOpen && (
                  <div
                    className="inline-custom-dropdown"
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      left: 0,
                      right: 0,
                      background: '#FFFFFF',
                      borderRadius: 14,
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 12px 28px rgba(0, 0, 0, 0.08)',
                      zIndex: 100,
                      padding: 6,
                      maxHeight: 220,
                      overflowY: 'auto',
                    }}
                  >
                    {stocks.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setSelectedStockId(st.id);
                          setStockMenuOpen(false);
                        }}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 10px',
                          border: 'none',
                          background: st.id === selectedStockId ? '#F0F5FF' : 'transparent',
                          borderRadius: 10,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <span style={{ width: 20, height: 20, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          {st.logoType === 'apple' && <img src="https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/apple.svg" alt="Apple" style={{ width: 14, height: 14 }} />}
                          {st.logoType === 'nvda' && <img src="https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/nvidia.svg" alt="Nvidia" style={{ width: 14, height: 14 }} />}
                          {st.logoType === 'nflx' && <img src="https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/netflix.svg" alt="Netflix" style={{ width: 14, height: 14 }} />}
                          {st.logoType === 'tsla' && <img src="https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/tesla.svg" alt="Tesla" style={{ width: 14, height: 14 }} />}
                          {st.logoType === 'msft' && <img src="https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/microsoft.svg" alt="Microsoft" style={{ width: 14, height: 14 }} />}
                          {st.logoType === 'amak' && (
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                              <polygon points="12,2 22,20 2,20" stroke="#E5A93C" strokeWidth="2" fill="#0A3254" />
                              <polygon points="12,7 18,18 6,18" fill="#E5A93C" />
                            </svg>
                          )}
                        </span>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 500, color: '#0F172A' }}>{st.ticker}</div>
                          <div style={{ fontSize: 11, color: '#64748B' }}>${st.marketPrice}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Field: Amount (USD or Shares) */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label className="inline-field-label" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 500, color: '#334155', margin: 0 }}>
                    <Coins size={15} weight="fill" color="#0063F2" />
                    <span>{amountMode === 'usd' ? 'Amount (USD)' : 'Amount (shares)'}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (amountMode === 'usd') {
                        setAmountMode('shares');
                        setInputValue(String(computedShares || 1));
                      } else {
                        setAmountMode('usd');
                        setInputValue(String(Math.round(computedUsd) || 50));
                      }
                    }}
                    style={{
                      border: 'none',
                      background: '#EFF6FF',
                      color: '#0063F2',
                      fontSize: 11,
                      fontWeight: 500,
                      padding: '2px 8px',
                      borderRadius: 8,
                      cursor: 'pointer',
                    }}
                  >
                    Switch to {amountMode === 'usd' ? 'Shares' : 'USD $'}
                  </button>
                </div>

                <div
                  style={{
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    background: '#F8FAFC',
                    borderRadius: 14,
                    border: '1px solid #E2E8F0',
                    height: 44,
                    padding: '0 12px',
                  }}
                >
                  {amountMode === 'usd' && <span style={{ color: '#64748B', fontSize: 14, marginRight: 4 }}>$</span>}
                  <input
                    type="number"
                    step="any"
                    min="0.0001"
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    placeholder={amountMode === 'usd' ? '50' : '1.0'}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      width: '100%',
                      outline: 'none',
                      fontSize: 14,
                      fontWeight: 500,
                      color: '#0F172A',
                    }}
                  />
                  <span style={{ fontSize: 11, color: '#64748B', whiteSpace: 'nowrap' }}>
                    {amountMode === 'usd' ? `≈ ${computedShares} sh` : `≈ $${computedUsd}`}
                  </span>
                </div>
              </div>
            </div>

            {/* Quick USD Presets */}
            {amountMode === 'usd' && (
              <div style={{ display: 'flex', gap: 8 }}>
                {['25', '50', '100', '250'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setInputValue(preset)}
                    style={{
                      flex: 1,
                      padding: '5px 0',
                      borderRadius: 10,
                      border: inputValue === preset ? '1px solid #0063F2' : '1px solid #E2E8F0',
                      background: inputValue === preset ? '#EFF6FF' : '#F8FAFC',
                      color: inputValue === preset ? '#0063F2' : '#475569',
                      fontSize: 12,
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    ${preset}
                  </button>
                ))}
              </div>
            )}

            {/* Delivery Mode: Open Claim Link (No Wallet Needed) vs Direct Wallet */}
            <div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                <button
                  type="button"
                  onClick={() => setRecipientMode('link')}
                  style={{
                    flex: 1,
                    padding: '8px 10px',
                    borderRadius: 12,
                    border: recipientMode === 'link' ? '1px solid #0063F2' : '1px solid #E2E8F0',
                    background: recipientMode === 'link' ? '#EFF6FF' : '#F8FAFC',
                    color: recipientMode === 'link' ? '#0063F2' : '#475569',
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <LinkIcon size={14} weight="bold" />
                  <span>Claim Link (No wallet needed)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRecipientMode('wallet')}
                  style={{
                    flex: 1,
                    padding: '8px 10px',
                    borderRadius: 12,
                    border: recipientMode === 'wallet' ? '1px solid #0063F2' : '1px solid #E2E8F0',
                    background: recipientMode === 'wallet' ? '#EFF6FF' : '#F8FAFC',
                    color: recipientMode === 'wallet' ? '#0063F2' : '#475569',
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <PaperPlaneTilt size={14} weight="bold" />
                  <span>Direct Wallet (0x...)</span>
                </button>
              </div>

              {recipientMode === 'wallet' && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    background: '#F8FAFC',
                    borderRadius: 14,
                    border: '1px solid #E2E8F0',
                    height: 44,
                    padding: '0 12px',
                    marginBottom: 8,
                  }}
                >
                  <input
                    type="text"
                    value={recipientAddress}
                    onChange={(e) => setRecipientAddress(e.target.value)}
                    placeholder="0x... recipient wallet address"
                    style={{
                      border: 'none',
                      background: 'transparent',
                      width: '100%',
                      outline: 'none',
                      fontSize: 13,
                      color: '#0F172A',
                    }}
                  />
                  <button
                    type="button"
                    onClick={handlePaste}
                    title="Paste from clipboard"
                    style={{
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      color: '#64748B',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    <Clipboard size={16} />
                  </button>
                </div>
              )}

              {/* Message + Optional Schedule */}
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 6 }}>
                <input
                  type="text"
                  value={giftMessage}
                  onChange={(e) => setGiftMessage(e.target.value)}
                  placeholder="Gift note (e.g. Happy Birthday!)"
                  style={{
                    flex: 1,
                    height: 40,
                    padding: '0 12px',
                    borderRadius: 12,
                    border: '1px solid #E2E8F0',
                    background: '#F8FAFC',
                    fontSize: 13,
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setScheduleEnabled((p) => !p)}
                  title="Schedule unlock date"
                  style={{
                    height: 40,
                    padding: '0 12px',
                    borderRadius: 12,
                    border: scheduleEnabled ? '1px solid #0063F2' : '1px solid #E2E8F0',
                    background: scheduleEnabled ? '#EFF6FF' : '#F8FAFC',
                    color: scheduleEnabled ? '#0063F2' : '#475569',
                    fontSize: 12,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <CalendarBlank size={15} />
                  <span>Schedule</span>
                </button>
              </div>

              {scheduleEnabled && (
                <div style={{ marginTop: 8 }}>
                  <input
                    type="datetime-local"
                    value={unlockDate}
                    onChange={(e) => setUnlockDate(e.target.value)}
                    style={{
                      width: '100%',
                      height: 38,
                      padding: '0 12px',
                      borderRadius: 12,
                      border: '1px solid #E2E8F0',
                      background: '#F8FAFC',
                      fontSize: 12,
                    }}
                  />
                </div>
              )}
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isSubmitting || computedShares <= 0 || (recipientMode === 'wallet' && !recipientAddress.trim())}
              style={{
                height: 46,
                width: '100%',
                borderRadius: 14,
                background: isSubmitting ? '#93C5FD' : '#0063F2',
                border: 'none',
                color: '#FFFFFF',
                fontSize: 14,
                fontWeight: 500,
                cursor: isSubmitting ? 'wait' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                boxShadow: '0 4px 14px rgba(0, 99, 242, 0.25)',
              }}
            >
              {isSubmitting ? (
                <span>Executing on Base...</span>
              ) : (
                <span>
                  {recipientMode === 'link' ? '+ Create Gift Link' : '+ Send Gift'} ({computedShares} {currentStock.ticker})
                </span>
              )}
            </button>

            {isSubmitting && statusMessage && (
              <div style={{ fontSize: 12, color: '#0063F2', display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>● {statusMessage}</span>
              </div>
            )}

            {errorMessage && (
              <div style={{ fontSize: 12, color: '#DC2626', display: 'flex', alignItems: 'center', gap: 6 }}>
                <WarningCircle size={15} weight="fill" />
                <span>{errorMessage}</span>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
