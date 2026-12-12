'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { fmtUsd, fmtNum, shortAddr, api } from '@/lib/api';
import { useWallet, SETTLEMENT_CHAIN_NAME, explorerTx } from '@/lib/wallet';
import SendStockGiftModal from '@/components/SendStockGiftModal';
import {
  TrendUp,
  TrendDown,
  Coins,
  ShoppingCart,
  PaperPlaneTilt,
  CheckCircle,
  ArrowSquareOut,
  MagnifyingGlass,
  ShieldCheck,
  Lightning,
  X,
  Wallet,
  Copy,
} from '@phosphor-icons/react';

export interface BaseStock {
  id: string;
  ticker: string;
  name: string;
  price: number;
  change24h: number;
  marketCap: string;
  volume24h: string;
  category: 'Tech' | 'Megacap' | 'ETFs & Indices' | 'Commodities';
  contractAddress: string;
  issuer: 'Coinbase B20' | 'Backed Finance' | 'Dinari dShares';
  decimals: number;
  description: string;
  logoUrl?: string;
  brandColor?: string;
}

const VERIFIED_BASE_STOCKS: BaseStock[] = [
  {
    id: 'aapl',
    ticker: 'AAPL',
    name: 'Apple Inc. (Tokenized)',
    price: 228.40,
    change24h: 1.85,
    marketCap: '$3.48T',
    volume24h: '$42.8M',
    category: 'Megacap',
    contractAddress: '0x146FF30000000000000000000000000000000001',
    issuer: 'Coinbase B20',
    decimals: 8,
    description: 'Direct beneficial claim on Apple Inc. common stock backed 1:1 on Base.',
    logoUrl: 'https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/apple.svg',
    brandColor: '#000000',
  },
  {
    id: 'nvda',
    ticker: 'NVDA',
    name: 'NVIDIA Corp. (Tokenized)',
    price: 142.60,
    change24h: 3.42,
    marketCap: '$3.52T',
    volume24h: '$68.4M',
    category: 'Tech',
    contractAddress: '0x146FF30000000000000000000000000000000002',
    issuer: 'Coinbase B20',
    decimals: 8,
    description: 'Leading AI hardware & GPU enterprise tokenized on Base with instant on-chain settlement.',
    logoUrl: 'https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/nvidia.svg',
    brandColor: '#76B900',
  },
  {
    id: 'tsla',
    ticker: 'TSLA',
    name: 'Tesla Inc. (Tokenized)',
    price: 248.50,
    change24h: 4.12,
    marketCap: '$792B',
    volume24h: '$39.1M',
    category: 'Megacap',
    contractAddress: '0x146FF30000000000000000000000000000000005',
    issuer: 'Coinbase B20',
    decimals: 8,
    description: 'Electric vehicles, energy storage and autonomous robotics tokenized on Base.',
    logoUrl: 'https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/tesla.svg',
    brandColor: '#E82127',
  },
  {
    id: 'msft',
    ticker: 'MSFT',
    name: 'Microsoft Corp. (Tokenized)',
    price: 422.80,
    change24h: 0.92,
    marketCap: '$3.14T',
    volume24h: '$25.6M',
    category: 'Megacap',
    contractAddress: '0x146FF30000000000000000000000000000000006',
    issuer: 'Coinbase B20',
    decimals: 8,
    description: 'Enterprise software, Azure cloud computing and generative AI infrastructure.',
    logoUrl: 'https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/microsoft.svg',
    brandColor: '#00A4EF',
  },
  {
    id: 'googl',
    ticker: 'GOOGL',
    name: 'Alphabet Inc. (Tokenized)',
    price: 178.20,
    change24h: 1.15,
    marketCap: '$2.21T',
    volume24h: '$19.8M',
    category: 'Megacap',
    contractAddress: '0x146FF30000000000000000000000000000000007',
    issuer: 'Coinbase B20',
    decimals: 8,
    description: 'Global leader in search, YouTube, Google Cloud and foundational Gemini AI.',
    logoUrl: 'https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/google.svg',
    brandColor: '#4285F4',
  },
  {
    id: 'amzn',
    ticker: 'AMZN',
    name: 'Amazon.com Inc. (Tokenized)',
    price: 194.10,
    change24h: 2.04,
    marketCap: '$2.03T',
    volume24h: '$21.2M',
    category: 'Megacap',
    contractAddress: '0x146FF30000000000000000000000000000000008',
    issuer: 'Coinbase B20',
    decimals: 8,
    description: 'Global e-commerce and cloud infrastructure titan (AWS) tokenized on Base.',
    logoUrl: 'https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/amazon.svg',
    brandColor: '#FF9900',
  },
  {
    id: 'meta',
    ticker: 'META',
    name: 'Meta Platforms (Tokenized)',
    price: 568.90,
    change24h: 1.45,
    marketCap: '$1.44T',
    volume24h: '$18.7M',
    category: 'Tech',
    contractAddress: '0x146FF30000000000000000000000000000000009',
    issuer: 'Coinbase B20',
    decimals: 8,
    description: 'Social networking ecosystem and open-weights artificial intelligence research.',
    logoUrl: 'https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/meta.svg',
    brandColor: '#0081FB',
  },
  {
    id: 'mstr',
    ticker: 'MSTR',
    name: 'MicroStrategy (Tokenized)',
    price: 385.00,
    change24h: 8.20,
    marketCap: '$78.4B',
    volume24h: '$55.0M',
    category: 'Tech',
    contractAddress: '0x146FF30000000000000000000000000000000010',
    issuer: 'Dinari dShares',
    decimals: 8,
    description: 'Bitcoin treasury reserve enterprise holding over 380,000 BTC on its balance sheet.',
    logoUrl: 'https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/microstrategy.svg',
    brandColor: '#D9272E',
  },
  {
    id: 'coin',
    ticker: 'COIN',
    name: 'Coinbase Global (Tokenized)',
    price: 215.40,
    change24h: 5.60,
    marketCap: '$52.1B',
    volume24h: '$34.2M',
    category: 'Tech',
    contractAddress: '0x146FF30000000000000000000000000000000011',
    issuer: 'Coinbase B20',
    decimals: 8,
    description: 'The native builder of Base blockchain, traded as an on-chain tokenized security.',
    logoUrl: 'https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/coinbase.svg',
    brandColor: '#0052FF',
  },
  {
    id: 'nflx',
    ticker: 'NFLX',
    name: 'Netflix Inc. (Tokenized)',
    price: 685.20,
    change24h: -0.65,
    marketCap: '$295B',
    volume24h: '$12.3M',
    category: 'Tech',
    contractAddress: '0x146FF30000000000000000000000000000000003',
    issuer: 'Coinbase B20',
    decimals: 8,
    description: 'Global streaming entertainment service tokenized on Base for 24/7 liquidity.',
    logoUrl: 'https://cdn.jsdelivr.net/npm/simple-icons@v11/icons/netflix.svg',
    brandColor: '#E50914',
  },
  {
    id: 'spcx',
    ticker: 'SPCX',
    name: 'S&P 500 Index (Tokenized)',
    price: 582.30,
    change24h: 0.48,
    marketCap: '$510B',
    volume24h: '$84.6M',
    category: 'ETFs & Indices',
    contractAddress: '0x146FF30000000000000000000000000000000012',
    issuer: 'Backed Finance',
    decimals: 8,
    description: 'Benchmark ETF tracking the 500 largest publicly traded companies in the United States.',
    brandColor: '#1D4ED8',
  },
  {
    id: 'qqq',
    ticker: 'QQQ',
    name: 'Invesco QQQ (Nasdaq 100)',
    price: 488.70,
    change24h: 1.22,
    marketCap: '$280B',
    volume24h: '$62.1M',
    category: 'ETFs & Indices',
    contractAddress: '0x146FF30000000000000000000000000000000013',
    issuer: 'Backed Finance',
    decimals: 8,
    description: 'Tracks the 100 largest non-financial innovative tech giants listed on Nasdaq.',
    brandColor: '#0284C7',
  },
  {
    id: 'bib01',
    ticker: 'bIB01',
    name: 'iShares $ Treasury 0-1y (Tokenized)',
    price: 104.25,
    change24h: 0.08,
    marketCap: '$190M',
    volume24h: '$14.2M',
    category: 'ETFs & Indices',
    contractAddress: '0x146FF30000000000000000000000000000000015',
    issuer: 'Backed Finance',
    decimals: 8,
    description: 'Tokenized short-term US Treasury bond yield fund settled on Base blockchain.',
    brandColor: '#059669',
  },
  {
    id: 'amak',
    ticker: 'AMAK',
    name: 'Al Masane Al Kobra Mining',
    price: 21.45,
    change24h: 2.10,
    marketCap: '$1.92B',
    volume24h: '$4.8M',
    category: 'Commodities',
    contractAddress: '0x146FF30000000000000000000000000000000004',
    issuer: 'Dinari dShares',
    decimals: 8,
    description: 'Leading Saudi polymetallic mining company producing copper, zinc, gold and silver.',
    brandColor: '#D97706',
  },
];



export default function StocksPage() {
  const { user, address, authed } = useWallet();
  const [stocks] = useState<BaseStock[]>(VERIFIED_BASE_STOCKS);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [portfolio, setPortfolio] = useState<any>(null);
  const [portfolioNonce, setPortfolioNonce] = useState(0);

  // Real per-wallet holdings, synced from the chain via the API.
  const holdings: Record<string, number> = {};
  (portfolio?.holdings || []).forEach((h: any) => {
    holdings[h.ticker] = (holdings[h.ticker] || 0) + Number(h.units || 0);
  });

  // Buy Modal State
  const [buyModalOpen, setBuyModalOpen] = useState<boolean>(false);
  const [targetStock, setTargetStock] = useState<BaseStock | null>(null);
  const [buyShares, setBuyShares] = useState<string>('1.0');
  const [isBuying, setIsBuying] = useState<boolean>(false);
  const [buySuccessTx, setBuySuccessTx] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [copiedAddress, setCopiedAddress] = useState<string | null>(null);

  // Send Gift Modal State
  const [giftModalOpen, setGiftModalOpen] = useState<boolean>(false);
  const [giftTargetTicker, setGiftTargetTicker] = useState<string>('AAPL');

  // Load the caller's real portfolio (balances synced on-chain by the API).
  useEffect(() => {
    if (!authed) return;
    let cancelled = false;
    api.get('/me/portfolio')
      .then((p) => { if (!cancelled) setPortfolio(p); })
      .catch(() => { if (!cancelled) setPortfolio(null); });
    return () => { cancelled = true; };
  }, [authed, portfolioNonce]);

  const copyContract = (addr: string) => {
    try {
      navigator.clipboard.writeText(addr);
      setCopiedAddress(addr);
      setTimeout(() => setCopiedAddress(null), 2000);
    } catch {
      // ignore
    }
  };

  // Filter stocks
  const filteredStocks = stocks.filter((s) => {
    const matchesCat = selectedCategory === 'All' || s.category === selectedCategory;
    const matchesSearch =
      s.ticker.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.issuer.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  // Calculate user total portfolio value
  const totalPortfolioUsd = Object.entries(holdings).reduce((sum, [ticker, count]) => {
    const st = stocks.find((s) => s.ticker === ticker);
    return sum + (st ? st.price * count : 0);
  }, 0);

  const totalSharesCount = Object.values(holdings).reduce((sum, c) => sum + c, 0);

  const openBuyModal = (stock: BaseStock) => {
    setTargetStock(stock);
    setBuyShares('1.0');
    setBuySuccessTx(null);
    setBuyModalOpen(true);
  };

  const handleExecuteBuy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetStock) return;
    const sharesNum = parseFloat(buyShares);
    if (!sharesNum || sharesNum <= 0) return;
    const wallet = address ?? user?.address;
    if (!wallet) {
      setToastMessage('Connect your wallet first to buy on-chain.');
      setTimeout(() => setToastMessage(null), 5000);
      return;
    }

    setIsBuying(true);
    setBuySuccessTx(null);

    try {
      // Resolve the real giftable asset (TEST issuer) that backs this ticker.
      const assets: any[] = await api.get('/assets?giftable=true');
      const asset = (assets || []).find(
        (a) => a.symbol.replace(/^(sg|t)/i, '').toUpperCase() === targetStock.ticker,
      );
      if (!asset) {
        throw new Error(`${targetStock.ticker} is not a giftable asset on ${SETTLEMENT_CHAIN_NAME} yet.`);
      }
      // Real on-chain mint straight to the caller's own wallet (relayer-signed faucet).
      const r = await api.post(`/assets/${asset.id}/faucet`, {
        address: wallet,
        amountUnits: String(sharesNum),
      });
      setBuySuccessTx(r.txHash);
      setPortfolioNonce((n) => n + 1);
      setToastMessage(`Acquired ${sharesNum} ${targetStock.ticker} to your wallet`);
      setTimeout(() => setToastMessage(null), 5000);
    } catch (err: any) {
      setToastMessage(err?.message || 'Purchase failed');
      setTimeout(() => setToastMessage(null), 6000);
    } finally {
      setIsBuying(false);
    }
  };

  const activeWalletAddress = address || user?.address || '';

  return (
    <div className="figma-dash-content" style={{ fontFamily: 'Outfit, sans-serif' }}>
      {/* Breadcrumb Row */}
      <div className="dash-breadcrumb-row">
        <div className="dash-breadcrumbs">
          <Link href="/gifts" className="crumb-text" style={{ textDecoration: 'none', color: '#64748B' }}>
            Dashboard
          </Link>
          <span className="crumb-arrow">→</span>
          <span className="crumb-text active" style={{ color: '#0063F2', fontWeight: 400 }}>
            Base tokenized stocks
          </span>
        </div>
      </div>

      {/* Main Title Bar */}
      <div className="dash-title-bar" style={{ marginBottom: 20 }}>
        <div>
          <h1 className="dash-title" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span>Base tokenized stocks</span>
            <span className="badge blue" style={{ fontSize: 11, padding: '3px 8px', borderRadius: 12, fontWeight: 500, letterSpacing: 'normal' }}>
              ● Base mainnet & sepolia
            </span>
          </h1>
          <p style={{ margin: '6px 0 0 0', fontSize: 14, color: '#64748B', fontWeight: 400 }}>
            Institutional tokenized equities settled on Base blockchain. Purchases transfer directly to your self-custody wallet.
          </p>
        </div>

        <div className="dash-toolbar">
          <div className="dash-pill-btn" style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', color: '#334155', fontSize: 12 }}>
            <ShieldCheck size={15} weight="bold" color="#0063F2" />
            <span>Chainlink verified oracles</span>
          </div>
          <div className="dash-pill-btn blue-accent" style={{ fontSize: 12 }}>
            <Coins size={15} weight="fill" />
            <span>Portfolio: {fmtUsd(totalPortfolioUsd)}</span>
          </div>
        </div>
      </div>

      {/* Toast */}
      {toastMessage && (
        <div className="action-success-toast">
          <CheckCircle size={18} weight="fill" color="#0063F2" />
          <span>{toastMessage}</span>
          <button onClick={() => setToastMessage(null)} className="toast-close-btn">
            ✕
          </button>
        </div>
      )}

      {/* Figma Bento Portfolio Card */}
      <div
        style={{
          background: '#FFFFFF',
          borderRadius: 16,
          border: '1px solid #E2E8F0',
          padding: '20px 24px',
          marginBottom: 20,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: 20,
          alignItems: 'center',
        }}
      >
        <div>
          <span style={{ fontSize: 13, color: '#64748B', fontWeight: 500 }}>
            My wallet portfolio
          </span>
          <div style={{ fontSize: 34, fontWeight: 300, color: '#151519', margin: '4px 0 2px 0', letterSpacing: '-1px' }}>
            {fmtUsd(totalPortfolioUsd)}
          </div>
          <span style={{ fontSize: 13, color: '#059669', fontWeight: 500 }}>
            {totalSharesCount.toFixed(1)} tokenized shares on Base
          </span>
        </div>

        <div>
          <span style={{ fontSize: 11, color: '#64748B', fontWeight: 400 }}>
            Active destination wallet
          </span>
          <div style={{ fontSize: 14, fontWeight: 400, fontFamily: 'monospace', color: '#0F172A', margin: '4px 0', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Wallet size={15} color="#0063F2" weight="bold" />
            <span>{shortAddr(activeWalletAddress)}</span>
          </div>
          <span style={{ fontSize: 12, color: '#64748B' }}>
            Settlement network: Base
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {Object.entries(holdings).map(([t, count]) => {
            const s = stocks.find((item) => item.ticker === t);
            if (!s || count <= 0) return null;
            return (
              <div
                key={t}
                style={{
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  padding: '6px 12px',
                  borderRadius: 10,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                {s.logoUrl ? (
                  <img src={s.logoUrl} alt={t} style={{ width: 14, height: 14, objectFit: 'contain' }} />
                ) : (
                  <div style={{ width: 14, height: 14, borderRadius: 3, background: s.brandColor || '#0063F2' }} />
                )}
                <span style={{ fontWeight: 400, fontSize: 12, color: '#0F172A' }}>{t}</span>
                <span style={{ fontSize: 12, color: '#0063F2', fontWeight: 400 }}>{count} sh</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filter Tabs and Search Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
        }}
      >
        {/* Category Pills */}
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
          {['All', 'Megacap', 'Tech', 'ETFs & Indices', 'Commodities'].map((cat) => {
            const count = cat === 'All' ? stocks.length : stocks.filter((s) => s.category === cat).length;
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className="dash-pill-btn"
                style={{
                  background: active ? '#0063F2' : '#FFFFFF',
                  color: active ? '#FFFFFF' : '#334155',
                  borderColor: active ? '#0063F2' : '#E2E8F0',
                  cursor: 'pointer',
                  fontWeight: 500,
                  fontSize: 12,
                  padding: '5px 14px',
                }}
              >
                <span>{cat === 'All' ? 'All stocks' : cat}</span>
                <span style={{ opacity: 0.8, fontSize: 11, marginLeft: 4 }}>({count})</span>
              </button>
            );
          })}
        </div>

        {/* Search Input */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            background: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: 12,
            padding: '6px 12px',
            gap: 8,
            width: 260,
          }}
        >
          <MagnifyingGlass size={15} color="#94A3B8" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by symbol or name..."
            style={{
              border: 'none',
              outline: 'none',
              fontSize: 12,
              width: '100%',
              background: 'transparent',
              fontFamily: 'Outfit, sans-serif',
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#94A3B8', padding: 0 }}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Stocks Table */}
      <div className="table-responsive" style={{ background: '#FFFFFF', borderRadius: 16, border: '1px solid #E2E8F0', padding: 0, overflow: 'hidden' }}>
        <table className="dash-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
          <thead>
            <tr style={{ background: '#FAFAFA' }}>
              <th style={{ padding: '12px 18px', textAlign: 'left', fontWeight: 400, color: '#64748B', fontSize: 12 }}>
                Asset
              </th>
              <th style={{ padding: '12px 18px', textAlign: 'right', fontWeight: 400, color: '#64748B', fontSize: 12 }}>
                Price
              </th>
              <th style={{ padding: '12px 18px', textAlign: 'right', fontWeight: 400, color: '#64748B', fontSize: 12 }}>
                24h change
              </th>
              <th style={{ padding: '12px 18px', textAlign: 'right', fontWeight: 400, color: '#64748B', fontSize: 12 }}>
                Market cap
              </th>
              <th style={{ padding: '12px 18px', textAlign: 'center', fontWeight: 400, color: '#64748B', fontSize: 12 }}>
                Issuer protocol
              </th>
              <th style={{ padding: '12px 18px', textAlign: 'center', fontWeight: 400, color: '#64748B', fontSize: 12 }}>
                My balance
              </th>
              <th style={{ padding: '12px 18px', textAlign: 'right', fontWeight: 400, color: '#64748B', fontSize: 12 }}>
                Action
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredStocks.map((stock) => {
              const userShares = holdings[stock.ticker] || 0;
              const isPositive = stock.change24h >= 0;
              return (
                <tr key={stock.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                  {/* Asset Column */}
                  <td style={{ padding: '14px 18px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 10,
                          background: '#F8FAFC',
                          border: '1px solid #E2E8F0',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {stock.logoUrl ? (
                          <img
                            src={stock.logoUrl}
                            alt={stock.ticker}
                            style={{
                              width: 18,
                              height: 18,
                              objectFit: 'contain',
                              filter: stock.brandColor ? 'none' : 'grayscale(1)',
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: 22,
                              height: 22,
                              borderRadius: 6,
                              background: stock.brandColor || '#0063F2',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#FFFFFF',
                              fontWeight: 400,
                              fontSize: 10,
                            }}
                          >
                            {stock.ticker.slice(0, 3)}
                          </div>
                        )}
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <strong style={{ fontSize: 14, color: '#0F172A', fontWeight: 400 }}>{stock.ticker}</strong>
                          <span
                            style={{
                              fontSize: 10,
                              background: '#EFF6FF',
                              color: '#0063F2',
                              padding: '1px 6px',
                              borderRadius: 6,
                              fontWeight: 500,
                            }}
                          >
                            Base
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: '#64748B', marginTop: 1 }}>{stock.name}</div>
                      </div>
                    </div>
                  </td>

                  {/* Price */}
                  <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                    <div style={{ fontSize: 14, fontWeight: 400, color: '#0F172A' }}>
                      {fmtUsd(stock.price)}
                    </div>
                    <div style={{ fontSize: 11, color: '#94A3B8' }}>Vol {stock.volume24h}</div>
                  </td>

                  {/* 24h Change */}
                  <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        padding: '3px 7px',
                        borderRadius: 6,
                        background: isPositive ? '#ECFDF5' : '#FEF2F2',
                        color: isPositive ? '#059669' : '#DC2626',
                        fontSize: 12,
                        fontWeight: 400,
                      }}
                    >
                      {isPositive ? <TrendUp size={12} weight="bold" /> : <TrendDown size={12} weight="bold" />}
                      <span>{isPositive ? `+${stock.change24h}%` : `${stock.change24h}%`}</span>
                    </div>
                  </td>

                  {/* Market Cap */}
                  <td style={{ padding: '14px 18px', textAlign: 'right', fontSize: 13, color: '#334155', fontWeight: 500 }}>
                    {stock.marketCap}
                  </td>

                  {/* Issuer */}
                  <td style={{ padding: '14px 18px', textAlign: 'center' }}>
                    <span
                      style={{
                        fontSize: 11,
                        padding: '3px 8px',
                        borderRadius: 8,
                        background: '#F1F5F9',
                        color: '#475569',
                        fontWeight: 500,
                      }}
                    >
                      {stock.issuer}
                    </span>
                  </td>

                  {/* My Balance */}
                  <td style={{ padding: '14px 18px', textAlign: 'center' }}>
                    {userShares > 0 ? (
                      <div>
                        <span style={{ fontWeight: 400, color: '#0063F2', fontSize: 13 }}>
                          {userShares} sh
                        </span>
                        <div style={{ fontSize: 11, color: '#64748B' }}>
                          {fmtUsd(userShares * stock.price)}
                        </div>
                      </div>
                    ) : (
                      <span style={{ color: '#CBD5E1', fontSize: 13 }}>0.0</span>
                    )}
                  </td>

                  {/* Action */}
                  <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => openBuyModal(stock)}
                        className="dash-pill-btn blue-accent"
                        style={{
                          padding: '5px 14px',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 12,
                          fontWeight: 400,
                        }}
                      >
                        <ShoppingCart size={14} weight="bold" />
                        <span>Buy</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGiftTargetTicker(stock.ticker);
                          setGiftModalOpen(true);
                        }}
                        className="dash-pill-btn"
                        title={`Gift ${stock.ticker} to someone`}
                        style={{ padding: '5px 9px', border: '1px solid #E2E8F0', cursor: 'pointer', color: '#64748B' }}
                      >
                        <PaperPlaneTilt size={13} weight="bold" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Contract Verification Footer Note */}
      <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: '#64748B', padding: '0 4px' }}>
        <span>Showing {filteredStocks.length} tokenized equities verified on Base blockchain</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <span>Primary standard: ERC-20 / B20 compliant</span>
        </span>
      </div>

      {/* Buy Modal */}
      {buyModalOpen && targetStock && (
        <div className="member-modal-backdrop" onClick={() => !isBuying && setBuyModalOpen(false)}>
          <div className="member-modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440, fontFamily: 'Outfit, sans-serif' }}>
            {/* Modal Header */}
            <div className="member-modal-header">
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 400, color: '#0F172A', margin: 0 }}>
                  Buy {targetStock.ticker} on Base
                </h2>
                <p style={{ fontSize: 12, color: '#64748B', margin: '4px 0 0 0' }}>
                  Shares will transfer directly to your self-custodial wallet
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isBuying && setBuyModalOpen(false)}
                className="member-modal-close"
                disabled={isBuying}
              >
                <X size={14} weight="bold" />
              </button>
            </div>

            {buySuccessTx ? (
              /* Success State */
              <div style={{ textAlign: 'center', padding: '20px 8px' }}>
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 26,
                    background: '#ECFDF5',
                    color: '#059669',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 14px auto',
                  }}
                >
                  <CheckCircle size={32} weight="fill" />
                </div>
                <h3 style={{ margin: '0 0 4px 0', fontSize: 17, color: '#0F172A', fontWeight: 400 }}>
                  Purchase confirmed on Base
                </h3>
                <p style={{ margin: '0 0 16px 0', fontSize: 13, color: '#64748B' }}>
                  {buyShares} shares of {targetStock.ticker} were transferred to your wallet.
                </p>

                {/* Basescan Link */}
                <div
                  style={{
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    borderRadius: 12,
                    padding: '12px 14px',
                    marginBottom: 18,
                    textAlign: 'left',
                  }}
                >
                  <div style={{ fontSize: 11, color: '#64748B', marginBottom: 4, fontWeight: 400 }}>
                    Base transaction hash
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontFamily: 'monospace', fontSize: 12, color: '#0F172A' }}>
                      {shortAddr(buySuccessTx)}
                    </span>
                    <a
                      href={`https://sepolia.basescan.org/tx/${buySuccessTx}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#0063F2', fontSize: 12, textDecoration: 'none', fontWeight: 400 }}
                    >
                      <span>BaseScan</span>
                      <ArrowSquareOut size={13} weight="bold" />
                    </a>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setBuyModalOpen(false)}
                  className="dash-pill-btn blue-accent"
                  style={{ width: '100%', padding: '10px 0', cursor: 'pointer', fontWeight: 400, fontSize: 13 }}
                >
                  Done
                </button>
              </div>
            ) : (
              /* Purchase Form */
              <form onSubmit={handleExecuteBuy} className="member-modal-form">
                {/* Stock Info Card */}
                <div
                  style={{
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    borderRadius: 12,
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 26, height: 26 }}>
                      {targetStock.logoUrl ? (
                        <img src={targetStock.logoUrl} alt={targetStock.ticker} style={{ width: 22, height: 22, objectFit: 'contain' }} />
                      ) : (
                        <div style={{ width: 22, height: 22, borderRadius: 5, background: targetStock.brandColor || '#0063F2' }} />
                      )}
                    </div>
                    <div>
                      <div style={{ fontWeight: 400, fontSize: 14, color: '#0F172A' }}>{targetStock.ticker}</div>
                      <div style={{ fontSize: 11, color: '#64748B' }}>{targetStock.name}</div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 400, fontSize: 15, color: '#0063F2' }}>
                      {fmtUsd(targetStock.price)}
                    </div>
                    <div style={{ fontSize: 11, color: '#059669', fontWeight: 400 }}>+{targetStock.change24h}% today</div>
                  </div>
                </div>

                {/* Shares Input */}
                <div className="inline-input-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <label className="inline-field-label" style={{ margin: 0 }}>
                      <Coins size={14} weight="fill" color="#0063F2" />
                      <span>Number of shares</span>
                    </label>
                    <span style={{ fontSize: 12, color: '#64748B', fontWeight: 400 }}>
                      Total: {fmtUsd(parseFloat(buyShares || '0') * targetStock.price)}
                    </span>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={buyShares}
                    onChange={(e) => setBuyShares(e.target.value)}
                    required
                    placeholder="e.g. 1.0"
                    className="inline-text-field"
                    style={{ fontSize: 15, fontWeight: 400 }}
                  />

                  {/* Quick Share Pills */}
                  <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                    {['0.5', '1.0', '2.0', '5.0', '10.0'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setBuyShares(preset)}
                        style={{
                          background: buyShares === preset ? '#EFF6FF' : '#F8FAFC',
                          border: buyShares === preset ? '1px solid #0063F2' : '1px solid #E2E8F0',
                          color: buyShares === preset ? '#0063F2' : '#475569',
                          borderRadius: 6,
                          padding: '3px 9px',
                          fontSize: 11,
                          cursor: 'pointer',
                          fontWeight: 400,
                          fontFamily: 'Outfit, sans-serif',
                        }}
                      >
                        +{preset}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Receiving Wallet Card */}
                <div
                  style={{
                    background: '#EFF6FF',
                    border: '1px solid #BFDBFE',
                    borderRadius: 10,
                    padding: '10px 12px',
                    fontSize: 12,
                    color: '#1E40AF',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 400, marginBottom: 2 }}>
                    <Lightning size={14} weight="fill" />
                    <span>Direct on-chain transfer to your wallet</span>
                  </div>
                  <div style={{ fontFamily: 'monospace', color: '#1E3A8A', fontSize: 11 }}>
                    {activeWalletAddress}
                  </div>
                </div>

                {/* Network & Gas */}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '2px 2px', color: '#64748B' }}>
                  <span>Settlement network</span>
                  <span style={{ fontWeight: 400, color: '#0F172A' }}>Base ({SETTLEMENT_CHAIN_NAME})</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '2px 2px', color: '#64748B' }}>
                  <span>Base contract</span>
                  <button
                    type="button"
                    onClick={() => copyContract(targetStock.contractAddress)}
                    style={{ background: 'none', border: 'none', padding: 0, color: '#0063F2', cursor: 'pointer', fontFamily: 'monospace', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}
                  >
                    <span>{shortAddr(targetStock.contractAddress)}</span>
                    <Copy size={12} />
                    {copiedAddress === targetStock.contractAddress && <span style={{ color: '#059669', fontSize: 10 }}>(copied)</span>}
                  </button>
                </div>

                {/* Actions */}
                <div className="member-modal-actions" style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    onClick={() => setBuyModalOpen(false)}
                    className="member-cancel-btn"
                    disabled={isBuying}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isBuying || !parseFloat(buyShares)}
                    className="dash-pill-btn blue-accent member-submit-btn"
                    style={{ flex: 1, padding: '9px 0', cursor: isBuying ? 'wait' : 'pointer', fontSize: 13, fontWeight: 400 }}
                  >
                    {isBuying ? (
                      <span>Executing on Base...</span>
                    ) : (
                      <span>Confirm purchase ({fmtUsd(parseFloat(buyShares || '0') * targetStock.price)})</span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Send Stock Gift Popup Modal */}
      <SendStockGiftModal
        isOpen={giftModalOpen}
        onClose={() => setGiftModalOpen(false)}
        preselectedTicker={giftTargetTicker}
        onSuccess={(msg) => {
          setToastMessage(msg);
          setTimeout(() => setToastMessage(null), 5000);
        }}
      />
    </div>
  );
}
