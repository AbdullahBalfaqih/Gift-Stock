'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createPublicClient, http, formatEther } from 'viem';
import { api, shortAddr, timeAgo, fmtNum, fmtUsd } from '@/lib/api';
import { useWallet } from '@/lib/wallet';
import FigmaBentoContainer from '@/components/FigmaBentoContainer';
import SendStockGiftModal from '@/components/SendStockGiftModal';

const IMG_ETH_SCULPTURE_LG = 'https://api.builder.io/api/v1/image/assets/TEMP/1e4f3b74c333b099bbb8cfc66cbdb17be3841184?width=356';
const IMG_ETH_SCULPTURE_SM = 'https://api.builder.io/api/v1/image/assets/TEMP/23f030c01624713bd2a9d7f855b27470f8763706?width=142';

export default function Gifts() {
  const { user, address, disconnect } = useWallet();
  const [gifts, setGifts] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [portfolio, setPortfolio] = useState<any>(null);
  const [baseBalance, setBaseBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [giftModalOpen, setGiftModalOpen] = useState(false);
  const activeUser = user || (address ? { address } : null);

  useEffect(() => {
    if (!activeUser) { setLoading(false); return; }
    Promise.all([
      api.get('/gifts').catch(() => []),
      api.get('/assets').catch(() => []),
      api.get('/me/portfolio').catch(() => null),
    ]).then(([g, a, p]) => {
      setGifts(g || []);
      setAssets(a || []);
      setPortfolio(p);
      setLoading(false);
    });

    // Real native ETH balance on the settlement chain (Base Sepolia).
    const addr = activeUser.address;
    if (addr) {
      const pub = createPublicClient({ transport: http(window.location.origin + '/rpc') });
      pub.getBalance({ address: addr as `0x${string}` })
        .then((wei) => setBaseBalance(Number(formatEther(wei))))
        .catch(() => setBaseBalance(null));
    }
  }, [activeUser]);

  return (
    <div className="figma-dash-content">
      {/* Breadcrumbs + Subheader Title Row */}
      <div className="dash-breadcrumb-row">
        <div className="dash-breadcrumbs">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M1.8 3C1.8 2.68 1.93 2.38 2.15 2.15C2.38 1.93 2.68 1.8 3 1.8H5.4L6.6 3H9C9.32 3 9.62 3.13 9.85 3.35C10.07 3.58 10.2 3.88 10.2 4.2V8.4C10.2 8.72 10.07 9.02 9.85 9.25C9.62 9.47 9.32 9.6 9 9.6H3C2.68 9.6 2.38 9.47 2.15 9.25C1.93 9.02 1.8 8.72 1.8 8.4V3Z" strokeWidth="0.8" strokeLinecap="round" strokeLinejoin="round" stroke="#636369"/>
          </svg>
          <span className="crumb-text">Home Page</span>
          <span className="crumb-arrow">→</span>
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M1.8 3C1.8 2.68 1.93 2.38 2.15 2.15C2.38 1.93 2.68 1.8 3 1.8H5.4L6.6 3H9C9.32 3 9.62 3.13 9.85 3.35C10.07 3.58 10.2 3.88 10.2 4.2V8.4C10.2 8.72 10.07 9.02 9.85 9.25C9.62 9.47 9.32 9.6 9 9.6H3C2.68 9.6 2.38 9.47 2.15 9.25C1.93 9.02 1.8 8.72 1.8 8.4V3Z" strokeWidth="0.8" strokeLinecap="round" strokeLinejoin="round" stroke="#636369"/>
          </svg>
          <span className="crumb-text">Dashboard</span>
        </div>
      </div>

      <div className="dash-title-bar">
        <h1 className="dash-title">Gifting Dashboard</h1>

        <div className="dash-toolbar">
          <button className="round-tool-btn" title="Search">
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
              <path d="M10.5 6.375C10.5 8.65317 8.65317 10.5 6.375 10.5C4.09683 10.5 2.25 8.65317 2.25 6.375C2.25 4.09683 4.09683 2.25 6.375 2.25C8.65317 2.25 10.5 4.09683 10.5 6.375Z" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#151519"/>
              <path d="M9.75 9.75L12.75 12.75" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#151519"/>
            </svg>
          </button>
          <button className="round-tool-btn" title="Filters">
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
              <path d="M4.5 2.25V6M4.5 6H3V9H4.5M4.5 6H6V9H4.5M4.5 9V12.75M10.5 2.25V8.25M10.5 8.25H9V10.5H10.5M10.5 8.25H12V10.5H10.5M10.5 10.5V12.75" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#151519"/>
            </svg>
          </button>
          <div className="dash-pill-btn date-pill">
            <svg width="14" height="14" viewBox="0 0 15 15" fill="none">
              <path d="M3.75 3H11.25C12.0784 3 12.75 3.67157 12.75 4.5V11.25C12.75 12.0784 12.0784 12.75 11.25 12.75H3.75C2.92157 12.75 2.25 12.0784 2.25 11.25V4.5C2.25 3.67157 2.92157 3 3.75 3Z" strokeWidth="1.2" strokeLinecap="round" stroke="#151519"/>
              <path d="M2.25 6H12.75M5.25 1.5V4.5M9.75 1.5V4.5" strokeWidth="1.2" strokeLinecap="round" stroke="#151519"/>
            </svg>
            <span>20–27 Jan, 2026</span>
          </div>
          <Link href="/gifts/new" className="dash-pill-btn">
            <svg width="14" height="14" viewBox="0 0 15 15" fill="none">
              <path d="M3 7.5H7.5M7.5 7.5H12M7.5 7.5V3M7.5 7.5V12" strokeWidth="1.2" strokeLinecap="round" stroke="#151519"/>
            </svg>
            <span>Add Widget</span>
          </Link>
          <button className="dash-pill-btn blue-accent">
            <span>Create a Report</span>
          </button>
        </div>
      </div>

      {/* Direct Figma Container from Builder.io */}
      <FigmaBentoContainer
        address={activeUser?.address}
        onDisconnect={disconnect}
        portfolio={portfolio}
        baseBalance={baseBalance}
        gifts={gifts}
        assetsCount={assets.length}
      />

      {/* Gifts Transaction Table */}
      <div className="recent-gifts-section">
        <div className="sec-head">
          <h2>Recent Gifts & Claims</h2>
          <button
            onClick={() => setGiftModalOpen(true)}
            className="dash-pill-btn blue-accent"
            style={{ cursor: 'pointer', border: 'none' }}
          >
            + New Gift
          </button>
        </div>

        {gifts.length === 0 ? (
          <div className="empty-dash-box">
            <p>No gifts created or claimed yet.</p>
            <button
              onClick={() => setGiftModalOpen(true)}
              className="dash-pill-btn blue-accent"
              style={{ marginTop: 12, cursor: 'pointer', border: 'none' }}
            >
              Send your first gift on Base Sepolia
            </button>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Public ID</th>
                  <th>Stock Asset</th>
                  <th>Units</th>
                  <th>Recipient</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {gifts.map((g) => (
                  <tr key={g.id}>
                    <td className="mono">{g.public_id}</td>
                    <td>
                      <strong>{g.symbol}</strong>{' '}
                      <span className="ticker-badge">{g.provider_id === 'coinbase-b20' ? 'REAL B20' : 'TESTNET'}</span>
                    </td>
                    <td>{fmtNum(g.amount_units, 4)}</td>
                    <td className="mono">{g.recipient_address ? shortAddr(g.recipient_address) : '🔗 Open Link'}</td>
                    <td>
                      <span className={`status-pill ${g.status}`}>
                        {g.status}
                      </span>
                    </td>
                    <td className="muted-date">{timeAgo(g.created_at)}</td>
                    <td>
                      <Link href={`/gifts/${g.id}`} className="open-row-btn">
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Send Stock Gift Modal */}
      <SendStockGiftModal
        isOpen={giftModalOpen}
        onClose={() => setGiftModalOpen(false)}
        onSuccess={() => {
          // Refresh gifts
          api.get('/gifts').then(g => setGifts(g || [])).catch(() => {});
        }}
      />
    </div>
  );
}
