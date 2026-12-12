'use client';
import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { shortAddr, api } from '@/lib/api';
import { useWallet, SETTLEMENT_CHAIN_NAME } from '@/lib/wallet';
import { encodeFunctionData, parseUnits, type Address } from 'viem';
import { LOGO_SRC, logoTypeOf, AmakGlyph } from '@/lib/stocks';
import SendStockGiftModal from '@/components/SendStockGiftModal';
import {
  TrendUp,
  Coins,
  PaperPlaneTilt,
  Clipboard,
  CaretDown,
} from '@phosphor-icons/react';

interface Holding {
  assetId: string;
  symbol: string;
  ticker: string;
  name: string;
  iconUrl?: string | null;
  contractAddress: string;
  chainId: number;
  decimals: number;
  units: number;
  price: number | null;
  value: number;
  source: string;
  lastSyncedAt: string;
  providerId?: string | null;
}

// Public market metadata (not per-user). The per-wallet balances come from /me/portfolio.
const MARKET_META: Record<string, { change24h: number; marketCap: string; isin: string }> = {
  AAPL: { change24h: 1.85, marketCap: '$3.48T', isin: 'US0378331005' },
  NVDA: { change24h: 3.42, marketCap: '$3.52T', isin: 'US67066G1040' },
  NFLX: { change24h: -0.65, marketCap: '$295B', isin: 'US64110L1061' },
  AMAK: { change24h: 2.10, marketCap: '$1.92B', isin: 'SA0007879127' },
  TSLA: { change24h: 4.12, marketCap: '$792B', isin: 'US88160R1014' },
  MSFT: { change24h: 0.92, marketCap: '$3.14T', isin: 'US5949181045' },
  GOOGL: { change24h: 1.15, marketCap: '$2.21T', isin: 'US02079K3059' },
  AMZN: { change24h: 2.04, marketCap: '$2.03T', isin: 'US0231351067' },
  META: { change24h: 1.45, marketCap: '$1.44T', isin: 'US30303M1027' },
  COIN: { change24h: 5.60, marketCap: '$52.1B', isin: 'US19260Q1076' },
  MSTR: { change24h: 8.20, marketCap: '$78.4B', isin: 'US5949724083' },
};

const ERC20_TRANSFER_ABI = [
  {
    type: 'function',
    name: 'transfer',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'to', type: 'address' }, { name: 'amount', type: 'uint256' }],
    outputs: [{ type: 'bool' }],
  },
] as const;

export default function AssetsPage() {
  const { authed, sendTx } = useWallet();

  const [portfolio, setPortfolio] = useState<any>(null);
  const [portfolioNonce, setPortfolioNonce] = useState(0);
  const [loading, setLoading] = useState(true);

  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [inlineAssetId, setInlineAssetId] = useState<string | null>(null);
  const [assetMenuOpen, setAssetMenuOpen] = useState<boolean>(false);
  const assetMenuRef = useRef<HTMLDivElement>(null);

  // Real on-chain transfer modal
  const [transferOpen, setTransferOpen] = useState<boolean>(false);
  const [transferAmount, setTransferAmount] = useState<string>('');
  const [transferRecipient, setTransferRecipient] = useState<string>('');
  const [transferBusy, setTransferBusy] = useState<boolean>(false);

  // Inline quick-gift → opens the real escrow modal
  const [giftAmount, setGiftAmount] = useState<string>('');
  const [giftRecipient, setGiftRecipient] = useState<string>('');
  const [giftModalOpen, setGiftModalOpen] = useState<boolean>(false);
  const [giftTicker, setGiftTicker] = useState<string | undefined>(undefined);
  const [giftPrefillUnits, setGiftPrefillUnits] = useState<number | undefined>(undefined);
  const [giftPrefillRecipient, setGiftPrefillRecipient] = useState<string | undefined>(undefined);

  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Real per-wallet holdings (balances synced on-chain by the API).
  const holdings: Holding[] = (portfolio?.holdings || []).map((h: any) => {
    const units = Number(h.units || 0);
    const price = h.priceUsd != null ? Number(h.priceUsd) : null;
    const value = h.valueUsd != null ? Number(h.valueUsd) : price != null ? units * price : 0;
    return { ...h, units, price, value };
  });

  const totalPortfolioValue =
    portfolio?.totalValueUsd != null
      ? Number(portfolio.totalValueUsd)
      : holdings.reduce((s, h) => s + h.value, 0);

  const selected = holdings.find((h) => h.assetId === selectedAssetId) || holdings[0] || null;
  const inlineAsset = holdings.find((h) => h.assetId === inlineAssetId) || holdings[0] || null;
  const allocOf = (h: Holding) =>
    totalPortfolioValue > 0 ? Math.round((h.value / totalPortfolioValue) * 100) : 0;

  useEffect(() => {
    if (!authed) {
      setPortfolio(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .get('/me/portfolio')
      .then((p) => {
        if (!cancelled) setPortfolio(p);
      })
      .catch(() => {
        if (!cancelled) setPortfolio(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authed, portfolioNonce]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (assetMenuRef.current && !assetMenuRef.current.contains(event.target as Node)) {
        setAssetMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const flash = (msg: string) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 6000);
  };

  const handlePasteAddress = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setGiftRecipient(text.trim());
    } catch {
      // Clipboard access denied or unavailable
    }
  };

  const openGift = (ticker?: string, units?: number, recipient?: string) => {
    setGiftTicker(ticker || selected?.ticker || undefined);
    setGiftPrefillUnits(units);
    setGiftPrefillRecipient(recipient);
    setGiftModalOpen(true);
  };

  // Inline quick-gift hands off to the real on-chain escrow modal.
  const handleInlineGift = (e: React.FormEvent) => {
    e.preventDefault();
    openGift(inlineAsset?.ticker, parseFloat(giftAmount) || undefined, giftRecipient.trim() || undefined);
  };

  const openTransfer = (h: Holding) => {
    setSelectedAssetId(h.assetId);
    setTransferAmount(String(h.units));
    setTransferRecipient('');
    setTransferOpen(true);
  };

  const handleExecuteTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const amountNum = parseFloat(transferAmount);
    if (!amountNum || amountNum <= 0) return;
    const to = transferRecipient.trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(to)) {
      flash('Enter a valid 0x recipient address');
      return;
    }
    setTransferBusy(true);
    try {
      const data = encodeFunctionData({
        abi: ERC20_TRANSFER_ABI,
        functionName: 'transfer',
        args: [to as Address, parseUnits(String(amountNum), selected.decimals)],
      });
      const hash = await sendTx({ to: selected.contractAddress, data });
      setTransferOpen(false);
      setPortfolioNonce((n) => n + 1);
      flash(`Transferred ${amountNum} ${selected.ticker} to ${shortAddr(to)} on ${SETTLEMENT_CHAIN_NAME}. Tx ${shortAddr(hash)}`);
    } catch (err: any) {
      flash(err?.message || 'Transfer failed');
    } finally {
      setTransferBusy(false);
    }
  };

  return (
    <div className="figma-dash-content assets-pro-container">
      {/* Toast Notification */}
      {successToast && (
        <div className="action-success-toast">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="10" stroke="#0063F2" strokeWidth="2" fill="#EBF3FF"/>
            <path d="M8 12L11 15L16 9" stroke="#0063F2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          <span>{successToast}</span>
          <button onClick={() => setSuccessToast(null)} className="toast-close-btn">✕</button>
        </div>
      )}

      {/* Breadcrumb Row */}
      <div className="dash-breadcrumb-row">
        <div className="dash-breadcrumbs">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M1.8 3C1.8 2.68 1.93 2.38 2.15 2.15C2.38 1.93 2.68 1.8 3 1.8H5.4L6.6 3H9C9.32 3 9.62 3.13 9.85 3.35C10.07 3.58 10.2 3.88 10.2 4.2V8.4C10.2 8.72 10.07 9.02 9.85 9.25C9.62 9.47 9.32 9.6 9 9.6H3C2.68 9.6 2.38 9.47 2.15 9.25C1.93 9.02 1.8 8.72 1.8 8.4V3Z" strokeWidth="0.8" strokeLinecap="round" strokeLinejoin="round" stroke="#636369"/>
          </svg>
          <Link href="/gifts" className="crumb-text">Home Page</Link>
          <span className="crumb-arrow">→</span>
          <span className="crumb-text">Virtual Assets</span>
        </div>
      </div>

      {/* Header bar matching Gifting Dashboard */}
      <div className="dash-title-bar">
        <div>
          <h1 className="dash-title">Tokenized Portfolio</h1>
        </div>

        <div className="dash-toolbar">
          <div className="dash-pill-btn date-pill">
            <svg width="14" height="14" viewBox="0 0 15 15" fill="none">
              <path d="M3.75 3H11.25C12.0784 3 12.75 3.67157 12.75 4.5V11.25C12.75 12.0784 12.0784 12.75 11.25 12.75H3.75C2.92157 12.75 2.25 12.0784 2.25 11.25V4.5C2.25 3.67157 2.92157 3 3.75 3Z" strokeWidth="1.2" strokeLinecap="round" stroke="#151519"/>
              <path d="M2.25 6H12.75M5.25 1.5V4.5M9.75 1.5V4.5" strokeWidth="1.2" strokeLinecap="round" stroke="#151519"/>
            </svg>
            <span>Live On Base</span>
          </div>

          <button
            onClick={() => openGift()}
            className="dash-pill-btn blue-accent"
            disabled={holdings.length === 0}
          >
            <svg width="14" height="14" viewBox="0 0 15 15" fill="none">
              <path d="M3 7.5H7.5M7.5 7.5H12M7.5 7.5V3M7.5 7.5V12" strokeWidth="1.2" strokeLinecap="round" stroke="#fff"/>
            </svg>
            <span>Gift Shares</span>
          </button>
        </div>
      </div>

      {/* TOP STATS CARDS ROW (3 Bento Cards) */}
      <div className="assets-top-stats-row">
        {/* Card 1: Total Equities Balance */}
        <div className="clean-bento-card stat-summary-card">
          <div className="card-top-header">
            <h2>Total Equities Balance</h2>
            <div className="mini-icon-btn">
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M3 9L9 3M9 6.6V3H5.4" strokeWidth="0.8" strokeLinecap="round" stroke="#151519"/>
              </svg>
            </div>
          </div>
          <div className="metric-label">Tokenized Portfolio Value</div>
          <div className="metric-val">
            <span className="val-curr">$</span>
            <span className="val-num">{Math.floor(totalPortfolioValue).toLocaleString()}</span>
            <span className="val-dec">.{(totalPortfolioValue % 1).toFixed(2).slice(2)}</span>
          </div>
          <div className="metric-trend up">
            <span>↗</span> &nbsp;{holdings.length} position{holdings.length === 1 ? '' : 's'} synced on {SETTLEMENT_CHAIN_NAME}
          </div>
        </div>

        {/* Card 2: Send Stock Gift (Direct Inline Inputs) */}
        <div className={`clean-bento-card stat-summary-card gift-feature-card inline-gift-card ${assetMenuOpen ? 'menu-open' : ''}`}>
          <div className="gift-floating-img-wrap">
            <img src="/gift-box-3d.png" alt="Gift Box" className="gift-floating-img" />
          </div>

          <div className="card-top-header">
            <div>
              <h2>Send Stock Gift</h2>
              <div className="metric-label" style={{ marginTop: '2px' }}>Instant On-Chain Escrow</div>
            </div>
          </div>

          {/* Direct Inline Form - No Popup needed */}
          <form onSubmit={handleInlineGift} className="inline-gift-form">
            <div className="inline-gift-fields-grid">
              <div className="inline-input-group" ref={assetMenuRef}>
                <label className="inline-field-label">
                  <TrendUp size={15} weight="fill" color="#0063F2" className="inline-label-icon" />
                  <span>Stock asset</span>
                </label>

                <div className="inline-custom-select-wrap">
                  <button
                    type="button"
                    onClick={() => setAssetMenuOpen((prev) => !prev)}
                    className="inline-custom-select-btn"
                    disabled={holdings.length === 0}
                  >
                    <span className="inline-select-left">
                      {inlineAsset ? (
                        <>
                          <span className={`inline-mini-logo ${logoTypeOf(inlineAsset.ticker) !== 'generic' ? logoTypeOf(inlineAsset.ticker) + '-logo' : ''}`}>
                            {logoTypeOf(inlineAsset.ticker) === 'apple' && <img src={LOGO_SRC.apple} alt="Apple" />}
                            {logoTypeOf(inlineAsset.ticker) === 'nvda' && <img src={LOGO_SRC.nvda} alt="Nvidia" />}
                            {logoTypeOf(inlineAsset.ticker) === 'nflx' && <img src={LOGO_SRC.nflx} alt="Netflix" />}
                            {logoTypeOf(inlineAsset.ticker) === 'amak' && <AmakGlyph size={12} />}
                            {logoTypeOf(inlineAsset.ticker) === 'generic' && <span style={{ fontSize: 9, fontWeight: 600, color: '#0063F2' }}>{inlineAsset.ticker.slice(0, 3)}</span>}
                          </span>
                          <span className="inline-select-ticker">{inlineAsset.ticker}</span>
                          <span className="inline-select-meta">· {inlineAsset.units} sh</span>
                        </>
                      ) : (
                        <span className="inline-select-ticker" style={{ color: '#94A3B8' }}>No holdings yet</span>
                      )}
                    </span>
                    <CaretDown size={12} weight="bold" color="#636369" className={`inline-select-chevron ${assetMenuOpen ? 'open' : ''}`} />
                  </button>

                  {assetMenuOpen && holdings.length > 0 && (
                    <div className="inline-custom-dropdown">
                      {holdings.map((h) => {
                        const lt = logoTypeOf(h.ticker);
                        return (
                          <button
                            key={h.assetId}
                            type="button"
                            onClick={() => {
                              setInlineAssetId(h.assetId);
                              setAssetMenuOpen(false);
                            }}
                            className={`inline-dropdown-item ${h.assetId === inlineAsset?.assetId ? 'active' : ''}`}
                          >
                            <span className="inline-select-left">
                              <span className={`inline-mini-logo ${lt !== 'generic' ? lt + '-logo' : ''}`}>
                                {lt === 'apple' && <img src={LOGO_SRC.apple} alt="Apple" />}
                                {lt === 'nvda' && <img src={LOGO_SRC.nvda} alt="Nvidia" />}
                                {lt === 'nflx' && <img src={LOGO_SRC.nflx} alt="Netflix" />}
                                {lt === 'amak' && <AmakGlyph size={12} />}
                                {lt === 'generic' && <span style={{ fontSize: 9, fontWeight: 600, color: '#0063F2' }}>{h.ticker.slice(0, 3)}</span>}
                              </span>
                              <span className="inline-dropdown-text">
                                <strong>{h.ticker}</strong>
                                <small>{h.units} shares</small>
                              </span>
                            </span>
                            <span className="inline-dropdown-price">{h.price != null ? `$${h.price.toFixed(0)}` : '—'}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="inline-input-group">
                <label className="inline-field-label">
                  <Coins size={15} weight="fill" color="#0063F2" className="inline-label-icon" />
                  <span>Amount (shares)</span>
                </label>
                <div className="inline-input-with-action">
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={giftAmount}
                    onChange={(e) => setGiftAmount(e.target.value)}
                    placeholder="1.0"
                    required
                    className="inline-text-field inline-amount-field"
                  />
                  <button
                    type="button"
                    onClick={() => setGiftAmount(inlineAsset ? String(inlineAsset.units) : '')}
                    className="inline-field-pill-btn"
                  >
                    Max
                  </button>
                </div>
              </div>
            </div>

            <div className="inline-input-group" style={{ marginTop: '4px' }}>
              <label className="inline-field-label">
                <PaperPlaneTilt size={15} weight="fill" color="#0063F2" className="inline-label-icon" />
                <span>Recipient address</span>
              </label>
              <div className="inline-address-action-row">
                <div className="inline-input-with-action inline-address-input-wrap">
                  <input
                    type="text"
                    value={giftRecipient}
                    onChange={(e) => setGiftRecipient(e.target.value)}
                    placeholder="0x... or friend.eth"
                    required
                    className="inline-text-field inline-address-field"
                  />
                  <button
                    type="button"
                    onClick={handlePasteAddress}
                    className="inline-paste-icon-btn"
                    title="Paste address"
                    aria-label="Paste address"
                  >
                    <Clipboard size={16} weight="fill" />
                  </button>
                </div>
                <button
                  type="submit"
                  className="dash-pill-btn blue-accent inline-send-submit-btn"
                  disabled={!inlineAsset}
                >
                  <span>+ Send Gift</span>
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Card 3: Active Holdings & Escrow */}
        <div className="clean-bento-card stat-summary-card blue-highlight-card">
          <div className="card-top-header">
            <h2 style={{ color: '#fff' }}>Base Custody</h2>
            <div className="base-pill-logo" style={{ color: '#fff' }}>
              <svg width="18" height="18" viewBox="0 0 115 115" fill="none">
                <circle cx="57.5" cy="57.5" r="57.5" fill="white"/>
                <path d="M57.5 98C80.4198 98 99 79.4198 99 56.5C99 33.5802 80.4198 15 57.5 15C34.5802 15 16 33.5802 16 56.5C16 79.4198 34.5802 98 57.5 98Z" fill="#0063F2"/>
                <path d="M14 51.5H62V63.5H14V51.5Z" fill="white"/>
              </svg>
              <span>Base</span>
            </div>
          </div>
          <div className="metric-label" style={{ color: 'rgba(255,255,255,0.8)' }}>Active Equities Contract</div>
          <div className="metric-val" style={{ color: '#fff' }}>
            <span className="val-curr" style={{ color: '#fff' }}>{holdings.length}</span>
            <span className="val-num" style={{ color: '#fff', fontSize: '24px', marginLeft: '6px' }}>Tokenized Stocks</span>
          </div>
          <div className="metric-trend" style={{ color: '#fff', opacity: 0.9 }}>
            <span>✓</span> &nbsp;Escrow smart contracts verified
          </div>
        </div>
      </div>

      {/* BENTO EQUITIES GRID: REAL HOLDINGS AS PREMIUM CARDS */}
      {loading ? (
        <div className="empty-dash-box"><p>Syncing your portfolio from {SETTLEMENT_CHAIN_NAME}…</p></div>
      ) : holdings.length === 0 ? (
        <div className="empty-dash-box">
          <p>No tokenized positions yet. Your wallet holds 0 shares on {SETTLEMENT_CHAIN_NAME}.</p>
          <Link href="/stocks" className="dash-pill-btn blue-accent" style={{ marginTop: 12 }}>
            Browse tokenized stocks
          </Link>
        </div>
      ) : (
        <div className="assets-bento-equities-grid">
          {holdings.map((h) => {
            const lt = logoTypeOf(h.ticker);
            const meta = MARKET_META[h.ticker.toUpperCase()];
            const change = meta?.change24h ?? 0;
            const isSelected = selected?.assetId === h.assetId;

            return (
              <div
                key={h.assetId}
                onClick={() => setSelectedAssetId(h.assetId)}
                className={`clean-bento-card equity-bento-card ${isSelected ? 'is-selected' : ''}`}
              >
                <div className="card-top-header">
                  <div className="equity-card-brand">
                    <div className={`stock-logo-wrap ${lt !== 'generic' ? lt + '-logo' : ''}`} style={lt === 'generic' ? { background: '#F1F5F9' } : undefined}>
                      {lt === 'apple' && <img src={LOGO_SRC.apple} alt="Apple" className="stock-vector-img" />}
                      {lt === 'nvda' && <img src={LOGO_SRC.nvda} alt="Nvidia" className="stock-vector-img" />}
                      {lt === 'nflx' && <img src={LOGO_SRC.nflx} alt="Netflix" className="stock-vector-img" />}
                      {lt === 'amak' && <AmakGlyph size={18} />}
                      {lt === 'generic' && <span style={{ fontWeight: 600, fontSize: 10, color: '#0063F2' }}>{h.ticker.slice(0, 3)}</span>}
                    </div>
                    <div>
                      <h3 className="equity-ticker">{h.ticker}</h3>
                      <div className="equity-company-name">{h.name}</div>
                    </div>
                  </div>

                  <div className="equity-alloc-badge">
                    <span>{allocOf(h)}%</span>
                  </div>
                </div>

                {/* Price & Value section */}
                <div className="equity-price-block">
                  <div className="equity-holding-total">
                    <span className="curr">$</span>
                    <span className="num">{Math.floor(h.value).toLocaleString()}</span>
                    <span className="dec">.{(h.value % 1).toFixed(2).slice(2)}</span>
                  </div>
                  <div className="equity-sub-metrics">
                    <span>{h.units} Shares @ {h.price != null ? `$${h.price.toFixed(2)}` : '—'}</span>
                    <span className={`equity-pct-pill ${change >= 0 ? 'up' : 'down'}`}>
                      {change >= 0 ? `+${change}%` : `${change}%`}
                    </span>
                  </div>
                </div>

                {/* Mini Sparkline Curve */}
                <div className="equity-sparkline-wrap">
                  <svg viewBox="0 0 200 45" preserveAspectRatio="none" className="sparkline-svg">
                    <path
                      d={`M0 35 Q30 25, 60 28 T120 18 T160 22 T200 ${change >= 0 ? 8 : 38}`}
                      fill="none"
                      stroke={change >= 0 ? '#146FF3' : '#888'}
                      strokeWidth="1.8"
                    />
                  </svg>
                </div>

                {/* Interactive Quick-Action Toolbar inside each card */}
                <div className="equity-actions-bar">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openGift(h.ticker, h.units);
                    }}
                    className="equity-act-btn gift"
                    title="Send as Gift"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                      <path d="M20 12V22H4V12M22 7H2V12H22V7ZM12 22V7M12 7H7.5C6.11929 7 5 5.88071 5 4.5C5 3.11929 6.11929 2 7.5 2C9.5 2 12 7 12 7ZM12 7H16.5C17.8807 7 19 5.88071 19 4.5C19 3.11929 17.8807 2 16.5 2C14.5 2 12 7 12 7Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                    <span>Gift</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openTransfer(h);
                    }}
                    className="equity-act-btn transfer"
                    title="Transfer to Wallet"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                      <path d="M5 12H19M19 12L12 5M19 12L12 19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                    <span>Transfer</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SELECTED ASSET PROTOCOL & CONTRACT DETAILS CARD */}
      {selected && (
        <div className="clean-bento-card asset-protocol-drawer">
          <div className="card-top-header">
            <div className="protocol-head-left">
              <h2>{selected.name} — Settlement &amp; Contract Details</h2>
              <span className="protocol-subtitle">
                Base ERC-20 Escrow Standard · ISIN: {MARKET_META[selected.ticker.toUpperCase()]?.isin || '—'}
              </span>
            </div>
            <div className="card-top-actions">
              <button className="mini-icon-btn">
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M3 9L9 3M9 6.6V3H5.4" strokeWidth="0.8" strokeLinecap="round" stroke="#151519"/>
                </svg>
              </button>
            </div>
          </div>

          <div className="protocol-grid-cols">
            <div className="protocol-col-box">
              <span className="proto-label">Contract Address</span>
              <div className="proto-val-row">
                <span className="mono">{selected.contractAddress}</span>
                <button
                  onClick={() => navigator.clipboard.writeText(selected.contractAddress)}
                  className="proto-copy-btn"
                  title="Copy Address"
                >
                  Copy
                </button>
              </div>
            </div>

            <div className="protocol-col-box">
              <span className="proto-label">Settlement Chain</span>
              <div className="proto-val-row">
                <strong>{SETTLEMENT_CHAIN_NAME} ({selected.chainId})</strong>
                <span className="proto-live-pill">Live On-Chain</span>
              </div>
            </div>

            <div className="protocol-col-box">
              <span className="proto-label">Share Multiplier &amp; Weight</span>
              <div className="proto-val-row">
                <strong>1.0000x</strong>
                <span className="proto-weight-pill">{allocOf(selected)}% Portfolio</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Real on-chain Transfer Modal */}
      {transferOpen && selected && (
        <div className="action-modal-backdrop" onClick={() => !transferBusy && setTransferOpen(false)}>
          <div className="clean-bento-card action-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="card-top-header">
              <h2>Transfer {selected.ticker}</h2>
              <button className="mini-icon-btn" onClick={() => !transferBusy && setTransferOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleExecuteTransfer} className="modal-form-body">
              <div className="modal-asset-preview">
                <div className={`stock-logo-wrap ${logoTypeOf(selected.ticker) !== 'generic' ? logoTypeOf(selected.ticker) + '-logo' : ''}`} style={logoTypeOf(selected.ticker) === 'generic' ? { background: '#F1F5F9' } : undefined}>
                  {logoTypeOf(selected.ticker) === 'apple' && <img src={LOGO_SRC.apple} alt="Apple" className="stock-vector-img" />}
                  {logoTypeOf(selected.ticker) === 'nvda' && <img src={LOGO_SRC.nvda} alt="Nvidia" className="stock-vector-img" />}
                  {logoTypeOf(selected.ticker) === 'nflx' && <img src={LOGO_SRC.nflx} alt="Netflix" className="stock-vector-img" />}
                  {logoTypeOf(selected.ticker) === 'amak' && <AmakGlyph size={18} />}
                  {logoTypeOf(selected.ticker) === 'generic' && <span style={{ fontWeight: 600, fontSize: 10, color: '#0063F2' }}>{selected.ticker.slice(0, 3)}</span>}
                </div>
                <div>
                  <strong>{selected.name}</strong>
                  <div className="sub">Market Price: {selected.price != null ? `$${selected.price.toFixed(2)}` : '—'} / Share</div>
                </div>
              </div>

              <div className="form-group">
                <label>Number of Shares to transfer</label>
                <div className="input-with-max">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={selected.units}
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(e.target.value)}
                    placeholder="e.g. 1.0"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setTransferAmount(String(selected.units))}
                    className="max-btn"
                  >
                    MAX ({selected.units})
                  </button>
                </div>
                {transferAmount && (
                  <span className="calc-value-note">
                    ≈ ${(parseFloat(transferAmount || '0') * (selected.price || 0)).toFixed(2)} USD
                  </span>
                )}
              </div>

              <div className="form-group">
                <label>Destination Wallet Address (0x...)</label>
                <input
                  type="text"
                  value={transferRecipient}
                  onChange={(e) => setTransferRecipient(e.target.value)}
                  placeholder="0x..."
                  required
                />
              </div>

              <div className="modal-buttons-row">
                <button type="button" onClick={() => !transferBusy && setTransferOpen(false)} className="btn-cancel">
                  Cancel
                </button>
                <button type="submit" className="btn-confirm blue-accent" disabled={transferBusy}>
                  {transferBusy ? 'Executing on Base…' : 'Confirm Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Real on-chain escrow gift modal */}
      <SendStockGiftModal
        isOpen={giftModalOpen}
        onClose={() => setGiftModalOpen(false)}
        preselectedTicker={giftTicker}
        initialAmountUnits={giftPrefillUnits}
        initialRecipient={giftPrefillRecipient}
        onSuccess={(msg) => {
          flash(msg);
          setPortfolioNonce((n) => n + 1);
        }}
      />
    </div>
  );
}
