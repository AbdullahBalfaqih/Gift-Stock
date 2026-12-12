'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { shortAddr, fmtUsd } from '@/lib/api';
import { LOGO_SRC, logoTypeOf, AmakGlyph } from '@/lib/stocks';
import { SETTLEMENT_CHAIN_NAME } from '@/lib/wallet';

const IMG_ETH_SCULPTURE_LG = 'https://api.builder.io/api/v1/image/assets/TEMP/1e4f3b74c333b099bbb8cfc66cbdb17be3841184?width=356';
const IMG_ETH_SCULPTURE_SM = 'https://api.builder.io/api/v1/image/assets/TEMP/23f030c01624713bd2a9d7f855b27470f8763706?width=142';

// 7 weekdays with EXACT (x, y) mathematical points on the Bezier curve
const CHART_POINTS = [
  { day: 'Mon', x: 10.68, y: 75.57, val: '$420.00' },
  { day: 'Tue', x: 66.73, y: 56.78, val: '$540.00' },
  { day: 'Wed', x: 124.12, y: 60.19, val: '$680.00' },
  { day: 'Thu', x: 180.17, y: 59.77, val: '$610.00' },
  { day: 'Fri', x: 232.22, y: 43.83, val: '$730.00' },
  { day: 'Sat', x: 281.60, y: 33.87, val: '$790.00' },
  { day: 'Sun', x: 336.32, y: 6.97, val: '$820.65' },
];

function StockRow({ holding, pct }: { holding: any; pct: number }) {
  const ticker = String(holding?.ticker || '');
  const lt = logoTypeOf(ticker);
  return (
    <div className="stock-row-item">
      <div className="stock-brand-info">
        <div
          className={`stock-logo-wrap ${lt !== 'generic' ? lt + '-logo' : ''}`}
          style={lt === 'generic' ? { background: '#F1F5F9' } : undefined}
        >
          {lt === 'apple' && <img src={LOGO_SRC.apple} alt="Apple" className="stock-vector-img" />}
          {lt === 'nvda' && <img src={LOGO_SRC.nvda} alt="Nvidia" className="stock-vector-img" />}
          {lt === 'nflx' && <img src={LOGO_SRC.nflx} alt="Netflix" className="stock-vector-img" />}
          {lt === 'amak' && <AmakGlyph size={18} />}
          {lt === 'generic' && <span style={{ fontWeight: 600, fontSize: 10, color: '#0063F2' }}>{ticker.slice(0, 3)}</span>}
        </div>
        <span className="stock-ticker">{ticker || '—'}</span>
      </div>
      <div className="stock-ratio-badge">
        <span>{pct}</span><small>%</small>
      </div>
    </div>
  );
}

export default function FigmaBentoContainer({
  address,
  onDisconnect,
  portfolio,
  baseBalance,
  gifts,
  assetsCount,
}: {
  address?: string | null;
  onDisconnect?: () => void;
  portfolio?: { totalValueUsd?: number; holdings?: any[] } | null;
  baseBalance?: number | null;
  gifts?: any[];
  assetsCount?: number;
}) {
  const [activeIdx, setActiveIdx] = useState<number>(2);

  // Real per-wallet portfolio (from /me/portfolio).
  const holdings = (portfolio?.holdings || [])
    .filter((h: any) => Number(h.units) > 0)
    .sort((a: any, b: any) => (b.valueUsd || 0) - (a.valueUsd || 0));
  const totalValue =
    portfolio?.totalValueUsd != null
      ? Number(portfolio.totalValueUsd)
      : holdings.reduce((s: number, h: any) => s + (h.valueUsd || 0), 0);
  const topHoldings = holdings.slice(0, 4);
  const allocationOf = (h: any) => (totalValue > 0 ? Math.round(((h.valueUsd || 0) / totalValue) * 100) : 0);
  const totalInt = Math.floor(totalValue);
  const totalDec = ((totalValue % 1) * 100).toFixed(0).padStart(2, '0');

  // Real gifting activity derived from the caller's own gifts (trailing 7 days).
  const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const dayLabel = (d: Date) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
  const nowMs = Date.now();
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const allGifts: any[] = gifts || [];
  const recentGifts = allGifts.filter((g: any) => {
    const t = g && g.created_at ? new Date(g.created_at).getTime() : 0;
    return t > 0 && nowMs - t <= weekMs;
  });
  const priceOfSymbol = (symbol: any) => {
    const t = String(symbol || '').replace(/^(sg|t)/i, '').toUpperCase();
    const h = holdings.find((x: any) => x.ticker === t);
    return h && h.priceUsd != null ? Number(h.priceUsd) : null;
  };
  const valueOf = (arr: any[]) =>
    arr.reduce((s: number, g: any) => {
      const p = priceOfSymbol(g.symbol);
      return s + (p != null ? p * Number(g.amount_units || 0) : 0);
    }, 0);
  const countByDay: Record<string, number> = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };
  const valueByDay: Record<string, number> = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };
  recentGifts.forEach((g: any) => {
    const k = dayLabel(new Date(g.created_at));
    countByDay[k] += 1;
    const p = priceOfSymbol(g.symbol);
    if (p != null) valueByDay[k] += p * Number(g.amount_units || 0);
  });
  const giftsThisWeek = recentGifts.length;
  const maxCount = Math.max(1, ...WEEK_DAYS.map((d) => countByDay[d]));
  const barHeight = (d: string) => Math.max(6, Math.round((countByDay[d] / maxCount) * 92));
  const peakDay = WEEK_DAYS.reduce((a, b) => (countByDay[b] > countByDay[a] ? b : a), 'Mon');
  const giftedThisWeek = valueOf(recentGifts);
  const giftedAllTime = valueOf(allGifts);
  const giftedInt = Math.floor(giftedThisWeek);
  const giftedDec = Math.round((giftedThisWeek % 1) * 100).toString().padStart(2, '0');
  const chartPoints = CHART_POINTS.map((pt, i) => ({
    ...pt,
    day: WEEK_DAYS[i],
    val: fmtUsd(valueByDay[WEEK_DAYS[i]] || 0),
  }));
  const activePoint = chartPoints[activeIdx];
  return (
    <div className="bento-perfect-grid">
      {/* 1. Left Column: Gift Shares & Advantages */}
      <div className="bento-col-left">
        <div className="card-top-header">
          <h2>Gift Shares</h2>
          <button className="mini-icon-btn" title="Close">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M3 3L6 6M6 6L9 9M6 6L3 9M6 6L9 3" strokeWidth="0.8" strokeLinecap="round" stroke="#151519"/>
            </svg>
          </button>
        </div>

        <div className="sculpture-wrap">
          <img src={IMG_ETH_SCULPTURE_LG} alt="Ethereum sculpture" className="sculpture-img" />
        </div>

        <div className="advantages-subcard">
          <div className="adv-head">
            <h3>Advantages</h3>
            <span className="adv-badge">15 Days</span>
          </div>
          <p className="adv-sub">Your earnings with the pro version</p>

          <svg className="adv-trend-chart" viewBox="0 0 243 95" fill="none">
            <path d="M2.9 66.3L50.5 47.5C55.7 45.3 60.9 45 66.1 46.7L86.5 50.8C91 51.9 95.6 51.3 100.1 49.1L136 32.8C140.6 30 145.5 29.2 150.7 30.3L165.2 34.4C170.4 36 175.6 35.5 180.8 32.8L242 4.1" strokeWidth="1" stroke="#A2A6AE" fill="none"/>
            <circle cx="2.9" cy="66.3" r="2.5" fill="black"/>
            <circle cx="242" cy="4.1" r="2.5" fill="black"/>
          </svg>

          <button className="adv-action-btn">
            <span>Learn more</span>
            <span className="arrow-circle">
              <svg width="12" height="12" viewBox="0 0 15 15" fill="none">
                <path d="M3.75 11.25L11.25 3.75M11.25 8.25V3.75H6.75" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="white"/>
              </svg>
            </span>
          </button>
        </div>

        <div className="adv-footer-note">
          <span>Join the elite of the crypto world with <strong>Pro Version</strong></span>
        </div>
      </div>

      {/* 2. Right Columns: 2x2 Bento Grid */}
      <div className="bento-col-right">
        {/* Top Row: Activity (250px) + Virtual Assets (1fr) + Base Card (166px) */}
        <div className="bento-row-top">
          {/* Card: Activity */}
          <div className="clean-bento-card card-activity">
            <div className="card-top-header">
              <h2>Activity</h2>
              <div className="card-top-actions">
                <button className="mini-icon-btn">
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M3.6 1.8V4.8M3.6 4.8H2.4V7.2H3.6M3.6 4.8H4.8V7.2H3.6M3.6 7.2V10.2M8.4 1.8V6.6M8.4 6.6H7.2V8.4H8.4M8.4 6.6H9.6V8.4H8.4M8.4 8.4V10.2" strokeWidth="0.8" strokeLinecap="round" stroke="#151519"/>
                  </svg>
                </button>
                <button className="mini-icon-btn">
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M3 9L9 3M9 6.6V3H5.4" strokeWidth="0.8" strokeLinecap="round" stroke="#151519"/>
                  </svg>
                </button>
              </div>
            </div>

            <div className="metric-label">Gifts this week</div>
            <div className="metric-val">
              <span className="val-num">{giftsThisWeek}</span>
              <span className="val-unit">gifts</span>
            </div>

            <div className="bars-container">
              {WEEK_DAYS.map((d) => (
                <div key={d} className={'bar-col' + (d === peakDay && countByDay[d] > 0 ? ' active' : '')}>
                  <div className="bar-fill" style={{ height: barHeight(d) + 'px' }}>
                    {d === peakDay && countByDay[d] > 0 ? <div className="bar-tooltip">{countByDay[d]}</div> : null}
                  </div>
                  <span className="day-name">{d}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Card: Virtual Assets */}
          <div className="clean-bento-card card-virtual">
            <div className="card-top-header">
              <h2>Virtual asesst</h2>
              <button className="mini-icon-btn">
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M4.2 3H9.6M4.2 6H9.6M4.2 9H9.6M2.4 3H2.46M2.4 6H2.46M2.4 9H2.46" strokeWidth="0.8" strokeLinecap="round" stroke="#151519"/>
                </svg>
              </button>
            </div>

            <div className="metric-label">Total Balance</div>
            <div className="metric-val">
              <span className="val-curr">$</span>
              <span className="val-num">{totalInt.toLocaleString()}</span>
              <span className="val-dec">.{totalDec}</span>
            </div>
            <div className="metric-trend up">
              <span>↗</span> &nbsp;{holdings.length} asset{holdings.length === 1 ? '' : 's'} on {SETTLEMENT_CHAIN_NAME}
            </div>

            {/* Tokenized Equities: 2 Columns Layout */}
            <div className="stocks-split-cols">
              <div className="stocks-col">
                {topHoldings.slice(0, 2).map((h) => (
                  <StockRow key={h.assetId} holding={h} pct={allocationOf(h)} />
                ))}
              </div>

              <div className="stocks-col">
                {topHoldings.slice(2, 4).map((h) => (
                  <StockRow key={h.assetId} holding={h} pct={allocationOf(h)} />
                ))}
              </div>
            </div>
            {holdings.length === 0 && (
              <div className="metric-label" style={{ marginTop: 10 }}>
                No tokenized holdings yet — buy on {SETTLEMENT_CHAIN_NAME} to see them here.
              </div>
            )}

            <button className="corner-link-btn" title="Open Virtual Cards">
              <svg width="14" height="14" viewBox="0 0 16 15" fill="none">
                <path d="M4 11.25L12 3.75M12 8.25V3.75H7.2" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" stroke="#151519"/>
              </svg>
            </button>
          </div>

          {/* Card: Base Settlement Card */}
          <div className="clean-bento-card card-base">
            <div className="base-card-brand">
              <div className="base-pill-logo">
                {/* Official Base Symbol: Solid white circle with a horizontal slit from left to center */}
                <svg width="20" height="20" viewBox="0 0 115 115" fill="none">
                  <path fillRule="evenodd" clipRule="evenodd" d="M57.5 115C89.2564 115 115 89.2564 115 57.5C115 25.7436 89.2564 0 57.5 0C25.7436 0 0 25.7436 0 57.5C0 89.2564 25.7436 115 57.5 115ZM14 51.5H62V63.5H14V51.5Z" fill="white"/>
                </svg>
                <span>Base</span>
              </div>
            </div>

            <div className="blue-card-balance">
              <span className="num">{baseBalance != null ? baseBalance.toFixed(4) : '0.0000'}</span>
              <span className="dec"> ETH</span>
            </div>

            <div className="blue-card-footer">
              <button
                onClick={onDisconnect}
                className="disconnect-pill"
              >
                Disconnect
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Row: Share Performance (1fr) + Contract Type (264px) */}
        <div className="bento-row-bottom">
          {/* Card: Share Performance */}
          <div className="clean-bento-card card-perf">
            <div className="card-top-header">
              <h2>Share Performance</h2>
              <div className="card-top-actions">
                <button className="mini-icon-btn">
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M3.6 1.8V4.8M3.6 4.8H2.4V7.2H3.6M3.6 4.8H4.8V7.2H3.6M3.6 7.2V10.2M8.4 1.8V6.6M8.4 6.6H7.2V8.4H8.4M8.4 6.6H9.6V8.4H8.4M8.4 8.4V10.2" strokeWidth="0.8" strokeLinecap="round" stroke="#151519"/>
                  </svg>
                </button>
                <button className="mini-icon-btn">
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M3 9L9 3M9 6.6V3H5.4" strokeWidth="0.8" strokeLinecap="round" stroke="#151519"/>
                  </svg>
                </button>
              </div>
            </div>

            <div className="perf-body-layout">
              {/* Left Column: Metrics & stats capsules */}
              <div className="perf-left-metrics">
                <div className="metric-label">Gifted this week</div>
                <div className="metric-val">
                  <span className="val-curr">$</span>
                  <span className="val-num">{giftedInt.toLocaleString()}</span>
                  <span className="val-dec">.{giftedDec}</span>
                </div>
                <div className="metric-trend up">
                  <span>↗</span> &nbsp;{fmtUsd(giftedAllTime)} all time
                </div>

                <div className="perf-stacked-pills">
                  <div className="stat-capsule">
                    <strong>{holdings.length}</strong> <span>Holdings</span>
                  </div>
                  <div className="stat-capsule">
                    <strong>{assetsCount ?? 0}</strong> <span>Assets</span>
                  </div>
                </div>
              </div>

              {/* Right Column: Chart area stretching to right and bottom edge */}
              <div className="perf-chart-wrap">
                <div className="chart-relative-box">
                  <svg className="perf-wave-svg" viewBox="0 0 347 125" preserveAspectRatio="none" fill="none">
                    <path d="M0 97.62C24 89.65 40 94.63 60 81.68C80 68.73 93.4 67.74 120.1 83.67C146.8 99.61 156.1 89.65 181.5 74.71C206.9 59.77 222.9 59.77 240.2 68.73C257.6 77.7 272.3 71.72 290.9 65.74C309.6 59.77 324.3 73.71 347 86.66V124H0V97.62Z" fill="#F7F7F7"/>
                    <path d="M2.67 85.67C28.03 53.79 37.37 38.85 66.73 56.78C96.09 74.71 106.77 75.71 128.12 56.78C149.48 37.85 162.82 51.8 180.17 59.77C197.52 67.74 210.87 61.76 232.22 43.83C253.57 25.9 261.58 42.83 281.6 33.87C301.62 24.9 308.29 -6.97 336.32 6.97" strokeWidth="1" stroke="#C5C6C9"/>
                    
                    {/* Dynamic Moving Dashed Vertical Line */}
                    <line
                      x1={activePoint.x}
                      y1={activePoint.y}
                      x2={activePoint.x}
                      y2="124"
                      stroke="#C8CF9E"
                      strokeWidth="1.2"
                      strokeDasharray="2 2"
                    />

                    {/* Chart Points: Vector Circles with exact vector radius rendered directly inside SVG to match path coordinate system */}
                    {chartPoints.map((pt, idx) => (
                      <g
                        key={pt.day}
                        style={{ cursor: 'pointer' }}
                        onClick={() => setActiveIdx(idx)}
                        onMouseEnter={() => setActiveIdx(idx)}
                      >
                        <circle cx={pt.x} cy={pt.y} r="10" fill="transparent" />
                        <ellipse
                          cx={pt.x}
                          cy={pt.y}
                          rx={idx === activeIdx ? '3.5' : '2.8'}
                          ry={idx === activeIdx ? '3.5' : '2.8'}
                          fill={idx === activeIdx ? '#0063F2' : '#25252A'}
                        />
                      </g>
                    ))}
                  </svg>

                  {/* Dynamic Tooltip Badge positioned relative to active point */}
                  <div
                    className="chart-tooltip-badge"
                    style={{
                      left: `${(activePoint.x / 347) * 100}%`,
                      top: `${(activePoint.y / 125) * 100}%`,
                      transform: 'translate(-50%, -140%)',
                    }}
                  >
                    {activePoint.val}
                  </div>
                </div>

                <div className="chart-days-row">
                  {chartPoints.map((pt, idx) => (
                    <span
                      key={pt.day}
                      className={idx === activeIdx ? 'active-day' : ''}
                      onClick={() => setActiveIdx(idx)}
                      onMouseEnter={() => setActiveIdx(idx)}
                      style={{ cursor: 'pointer' }}
                    >
                      {pt.day}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Card: Contract Type */}
          <div className="clean-bento-card card-contract">
            <div className="card-top-header">
              <h2>Holdings Mix</h2>
              <button className="mini-icon-btn">
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M3 9L9 3M9 6.6V3H5.4" strokeWidth="0.8" strokeLinecap="round" stroke="#151519"/>
                </svg>
              </button>
            </div>

            <div className="contract-learn-pill">
              <span>Learn more &nbsp; ›</span>
            </div>

            <div className="circles-stage">
              <div className="circle-main">
                <span>{topHoldings[0] ? allocationOf(topHoldings[0]) : 0}</span><small>%</small>
              </div>
              <div className="circle-secondary">
                <span>{topHoldings[1] ? allocationOf(topHoldings[1]) : 0}</span><small>%</small>
              </div>
              <div className="circle-tertiary">
                <span>{topHoldings[2] ? allocationOf(topHoldings[2]) : 0}</span><small>%</small>
              </div>
            </div>

            <div className="contract-metrics-row">
              <div className="contract-m-cell">
                <strong>{holdings.length}</strong>
                <span>Holdings</span>
              </div>
              <div className="contract-m-cell">
                <strong>{allGifts.length}</strong>
                <span>Gifts</span>
              </div>
              <div className="contract-m-cell">
                <strong>{assetsCount ?? 0}</strong>
                <span>Assets</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
