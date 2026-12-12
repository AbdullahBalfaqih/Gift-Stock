'use client';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useWallet } from '@/lib/wallet';
import { shortAddr } from '@/lib/api';
import { AppKitBridge, openWalletModal, signWithAppKit, disconnectAppKit } from '@/lib/appkit-cdn';

/* clean scroll-in motion via Framer Motion (design tokens unchanged) */
const reveal = {
  initial: { opacity: 0, y: 34 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-80px' },
} as const;
const Reveal = ({ children, delay = 0, className = '' }: { children: React.ReactNode; delay?: number; className?: string }) => (
  <motion.div className={className} style={{ transitionDelay: `${delay}ms` }} {...reveal}>
    {children}
  </motion.div>
);


/* design images — gift visuals matching the brand's deep-blue / dark style */
const IMG_HERO_1 = 'https://coresg-normal.trae.ai/api/ide/v1/text_to_image?prompt=3D%20blue%20gift%20box%20opening%20with%20a%20glowing%20checkmark%20token%20inside%2C%20minimal%20icon%2C%20deep%20navy%20background%2C%20premium%20fintech%20style&v=2&image_size=square';
const IMG_HERO_2 = 'https://coresg-normal.trae.ai/api/ide/v1/text_to_image?prompt=3D%20blue%20gift%20box%20with%20a%20golden%20coin%20and%20shield%2C%20minimal%20icon%2C%20deep%20navy%20background%2C%20premium%20fintech%20style&v=2&image_size=square';
const IMG_ICON_1 = 'https://coresg-normal.trae.ai/api/ide/v1/text_to_image?prompt=3D%20glossy%20blue%20gift%20box%20with%20a%20neat%20ribbon%20bow%2C%20minimal%2C%20deep%20navy%20background%2C%20premium%20fintech%20icon%2C%20soft%20lighting&v=3&image_size=square';
const IMG_ICON_2 = 'https://coresg-normal.trae.ai/api/ide/v1/text_to_image?prompt=3D%20blue%20gift%20box%20opening%20with%20a%20glowing%20checkmark%20token%20inside%2C%20minimal%20icon%2C%20deep%20navy%20background%2C%20premium%20fintech%20style&v=2&image_size=square';
const IMG_ICON_3 = 'https://coresg-normal.trae.ai/api/ide/v1/text_to_image?prompt=3D%20blue%20gift%20box%20with%20a%20golden%20coin%20and%20shield%2C%20minimal%20icon%2C%20deep%20navy%20background%2C%20premium%20fintech%20style&v=2&image_size=square';


const FEATURES = [
  { icon: IMG_ICON_1, title: 'Wrap & Send', body: 'Pick a stock, an amount, a design and a message. Funds move into non-custodial escrow in one flow, and a claim link is ready instantly.' },
  { icon: IMG_ICON_2, title: 'Claim & Settle', body: 'The recipient signs one transaction to claim. Settlement is verified from the receipt, with Basescan-confirmed proof on a real public testnet.' },
  { icon: IMG_ICON_3, title: 'Hold & Join', body: 'Real holdings unlock stockholder clubs. Sell below a tier and membership revokes automatically — the on-chain state is the only source of truth.' },
];

const FAQS = [
  ['What is StockGifts?', 'A gifting layer for tokenized stocks — wrap real tokenized equities into claimable gifts with on-chain escrow, settlement proof, and stockholder clubs.'],
  ['Are the stocks real?', 'Yes — the catalog indexes real Coinbase B20 tokenized equities on Base mainnet, shown read-only with live Chainlink oracle prices.'],
  ['Which chain settles the gifts?', 'Gift, escrow and club mechanics settle on Base Sepolia (84532), a real public testnet where every transaction is verifiable on Basescan.'],
  ['How does the gift escrow work?', 'Funds move into a non-custodial escrow when you send a gift. The recipient signs one transaction to claim, and settlement is verified from the receipt.'],
  ['How do stockholder clubs work?', 'Club tiers activate from real on-chain holdings and revoke automatically when a holder sells below the threshold. Holding is the only key.'],
  ['Is this a live testnet demo?', 'Yes — gifting runs live on Base Sepolia with clearly-labeled testnet share units that carry no economic value. Real assets stay read-only.'],
];

export default function Landing() {
  const { user, address, authed, disconnect, connectInjected, connectViaAddress, injectedProviders } = useWallet();
  const router = useRouter();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [signBusy, setSignBusy] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);

  /** Connect (and SIWE sign in) with an injected wallet; navigates on success. */
  const onConnect = async (dest = '/gifts') => {
    setSignError(null);
    // 1. Prioritize EIP-6963 announced providers (e.g. MetaMask/Phantom)
    if (injectedProviders && injectedProviders.length > 0) {
      const targetProvider = injectedProviders.find(p => /metamask/i.test(p.info.name) || /metamask/i.test(p.info.rdns)) ||
                             injectedProviders[0];
      if (targetProvider?.provider) {
        try {
          await connectInjected(targetProvider.provider);
          router.push(dest);
          return;
        } catch (err: any) {
          console.warn('EIP-6963 connect notice:', err);
          if (err?.code === 4001 || /rejected/i.test(err?.message || '')) return;
        }
      }
    }

    // 2. Direct browser check (window.ethereum)
    if (typeof window !== 'undefined' && (window as any).ethereum) {
      try {
        await connectInjected();
        router.push(dest);
        return;
      } catch (err: any) {
        console.warn('Extension connect notice:', err);
        if (err?.code === 4001 || /rejected/i.test(err?.message || '')) return;
      }
    }

    // WalletConnect etc.: the bridge adopts the address; the user then clicks
    // Dashboard in the account menu to sign in from here, on the landing page.
    await openWalletModal();
  };

  /**
   * The ONLY sign-in entry points live on this landing page: the Connect button
   * (fresh connect) and Dashboard / nav links when a wallet is already linked.
   * Signing happens here, on an explicit click, then we navigate — the app
   * shell itself never shows a sign-in card.
   */
  const goTo = async (dest: string) => {
    setMenuOpen(false);
    setSignError(null);
    if (authed) { router.push(dest); return; }
    if (!address) { await onConnect(dest); return; }
    if (signBusy) return;
    setSignBusy(true);
    try {
      const eth = (window as any).ethereum;
      let accounts: string[] = [];
      try { accounts = (await eth?.request({ method: 'eth_accounts' })) ?? []; } catch { accounts = []; }
      const canSignInjected = !!eth?.request && accounts.some((a) => a.toLowerCase() === address.toLowerCase());
      await connectViaAddress(address, (message: string) =>
        canSignInjected
          ? eth.request({ method: 'personal_sign', params: [message, address] })
          : signWithAppKit(message),
      );
      router.push(dest);
    } catch (err: any) {
      setSignError(
        err?.code === 4001 || /rejected|denied/i.test(err?.message || '')
          ? 'Signature rejected — click Dashboard again and confirm it in your wallet.'
          : err?.message || 'Sign-in failed. Please try again.',
      );
      setMenuOpen(true);
    } finally {
      setSignBusy(false);
    }
  };

  const guardNav = (dest: string) => (e: React.MouseEvent) => {
    if (!authed) {
      e.preventDefault();
      void goTo(dest);
    }
  };

  const handleDisconnect = async () => {
    setMenuOpen(false);
    await disconnectAppKit();
    await disconnect();
  };

  return (
    <AppKitBridge>
      <div className="landing" suppressHydrationWarning>
        {/* ===== top nav ===== */}
        <div className="nav-wrap">
          <div className="nav-bar">
            <Link href="/" className="nav-logo" suppressHydrationWarning>
              StockGifts<span className="reg">®</span>
            </Link>
            <div className="nav-pill" suppressHydrationWarning>
              <Link href="/" className="nlink" suppressHydrationWarning>Home</Link>
              <Link href="/assets" className="nlink" suppressHydrationWarning onClick={guardNav('/assets')}>Assets</Link>
              <Link href="/gifts" className="nlink" suppressHydrationWarning onClick={guardNav('/gifts')}>Gifts</Link>
              <Link href="/clubs" className="nlink" suppressHydrationWarning onClick={guardNav('/clubs')}>Clubs</Link>
              <Link href="#faq" className="nlink" suppressHydrationWarning>FAQ</Link>
            </div>
            <div className="nav-actions" style={{ position: 'relative' }}>
              {authed || address ? (
                <div>
                  <button
                    onClick={() => setMenuOpen(!menuOpen)}
                    className="wbtn"
                    style={{ fontFamily: 'monospace', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 8 }}
                  >
                    <span>{shortAddr(address ?? user?.address ?? '')}</span>
                    <span style={{ fontSize: 9, opacity: 0.5 }}>▼</span>
                  </button>

                  {menuOpen && (
                    <div
                      style={{
                        position: 'absolute', right: 0, top: 'calc(100% + 6px)', width: '100%', minWidth: 160,
                        background: '#0a1f44', border: '1px solid rgba(255,255,255,.15)',
                        borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.45)',
                        padding: 6, zIndex: 100, display: 'flex', flexDirection: 'column', gap: 4,
                      }}
                    >
                      <Link
                        href="/gifts"
                        onClick={(e) => { e.preventDefault(); void goTo('/gifts'); }}
                        style={{
                          display: 'block', padding: '9px 12px', borderRadius: 6,
                          fontSize: 13, fontWeight: 500, color: '#fff',
                          textAlign: 'center', textDecoration: 'none', background: 'rgba(255,255,255,.06)',
                        }}
                      >
                        {signBusy ? 'Signing…' : 'Dashboard'}
                      </Link>

                      {signError && (
                        <div role="alert" style={{ padding: '8px 12px', fontSize: 12, lineHeight: 1.5, color: '#ffb3b3', background: 'rgba(255,70,70,.10)', borderRadius: 6 }}>
                          {signError}
                        </div>
                      )}

                      <button
                        onClick={handleDisconnect}
                        style={{
                          width: '100%', padding: '9px 12px', borderRadius: 6, border: 'none',
                          background: 'rgba(255,70,70,.12)', color: '#ff6b6b',
                          fontSize: 13, fontWeight: 600, cursor: 'pointer', textAlign: 'center',
                        }}
                      >
                        Disconnect
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <button className="wbtn" onClick={(e) => { e.preventDefault(); void onConnect(); }}>{signBusy ? 'Signing…' : 'Connect'}</button>
              )}
            </div>
          </div>
        </div>

        {/* ===== hero panel ===== */}
        <section className="wrap" style={{ paddingTop: 40 }}>
          <Reveal>
            <div className="panel panel-hero">
              <div className="panel-pad">
                <div className="hero-block">
                  <div className="hero-text">
                    <div className="kicker">Gifting</div>
                    <h1 className="h-65" style={{ marginTop: 16 }}>Gift tokenized stocks, settle on-chain</h1>
                    <p className="body-20" style={{ marginTop: 22 }}>
                      Forget plain links. StockGifts wraps real tokenized equities into claimable gifts — funds sit in a
                      non-custodial escrow, eligibility is checked on-chain, and settlement is verified from the receipt.
                    </p>
                  </div>
                  <div className="hero-img"><img src={IMG_HERO_1} alt="StockGifts gift flow" /></div>
                </div>

                <div className="hero-block">
                  <div className="hero-text">
                    <div className="kicker">Stockholder clubs</div>
                    <h2 className="h-65" style={{ marginTop: 16 }}>Dynamic clubs, driven by holdings</h2>
                    <p className="body-20" style={{ marginTop: 22 }}>
                      Ditch static memberships. Real holdings unlock stockholder clubs on-chain, and selling below a tier
                      revokes access automatically — holding is the only key.
                    </p>
                  </div>
                  <div className="hero-img"><img src={IMG_HERO_2} alt="StockGifts club flow" /></div>
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        {/* ===== single 100 stat ===== */}
        <section className="wrap" style={{ marginTop: 44 }}>
          <Reveal>
            <div style={{ textAlign: 'center' }}>
              <div className="stat-big">100%</div>
            </div>
          </Reveal>
        </section>

        {/* ===== features panel ===== */}
        <section className="wrap" style={{ marginTop: 44 }}>
          <Reveal>
            <div className="panel panel-features">
              <div className="panel-pad">
                <div className="label-grad" style={{ textAlign: 'center' }}>Beyond Gifting</div>
                <p className="h-40" style={{ textAlign: 'center', maxWidth: 940, margin: '14px auto 0' }}>
                  Give real ownership, keep real custody — your power to gift tokenized stocks with on-chain proof.
                </p>

                <div className="feat-grid" style={{ marginTop: 48 }}>
                  {FEATURES.map((f) => (
                    <motion.div key={f.title} className="feat-item" whileHover={{ y: -6 }}>
                      <div className="feat-icon"><img src={f.icon} alt="" /></div>
                      <div className="feat-title">{f.title}</div>
                      <p className="body-20">{f.body}</p>
                    </motion.div>
                  ))}
                </div>

                <div style={{ textAlign: 'center', marginTop: 46 }}>
                  <motion.div whileHover={{ y: -2 }}>
                    <Link href={user ? '/gifts/new' : '/login'} className="wbtn pill" suppressHydrationWarning>Send a stock gift</Link>
                  </motion.div>
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        {/* ===== FAQ panel ===== */}
        <section id="faq" className="wrap" style={{ marginTop: 40, scrollMarginTop: 90 }}>
          <Reveal>
            <div className="panel panel-faq">
              <div className="panel-pad">
                <div className="qtitle" style={{ textAlign: 'center' }}>Popular questions</div>
                <div className="faq-list" style={{ marginTop: 36, maxWidth: 820, margin: '36px auto 0' }}>
                  {FAQS.map(([q, a], i) => (
                    <div key={q}>
                      <motion.div
                        className="faq-item"
                        onClick={() => setOpenFaq(openFaq === i ? null : i)}
                        whileHover={{ backgroundColor: 'rgba(255,255,255,.1)' }}
                      >
                        <span className="faq-q">{q}</span>
                        <span className="faq-icon" />
                      </motion.div>
                      <div className="faq-divider" />
                      {openFaq === i && (
                        <motion.div className="faq-panel" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
                          <div className="panel-pad"><p className="body-20">{a}</p></div>
                        </motion.div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        {/* ===== footer ===== */}
        <footer className="lfooter">
          <span className="flogo">StockGifts<sup className="freg">®</sup></span>
          <div className="frow">
            <span className="fitem">Built on Base</span>
            <span className="fdiv" />
            <span className="fitem">Base Sepolia · 84532</span>
            <span className="fdiv" />
            <span className="fitem">© 2026 StockGifts</span>
          </div>
        </footer>

      </div>
    </AppKitBridge>
  );
}
