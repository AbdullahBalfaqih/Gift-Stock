'use client';
/**
 * Reown AppKit — loaded from CDN at runtime (NOT bundled).
 *
 * The full `@reown/appkit` bundle is far too heavy to compile in this
 * memory-constrained environment (the bundler OOMs/hangs on it). Instead we
 * import the framework-agnostic core `createAppKit` from a jsDelivr CDN URL
 * at runtime. The modal is a web component (`<w3m-modal>`) injected into the
 * DOM, so no React context sharing is required — the landing "Connect" button
 * just calls `openWalletModal()`.
 *
 * `webpackIgnore: true` keeps the bundler from trying to process the CDN URL.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { useWallet } from './wallet';

const PROJECT_ID = '67f34381083587b27e807ef27b042a51';

/* Minimal chain objects — AppKit normalizes these to CAIP networks internally. */
const base = {
  id: 8453,
  name: 'Base',
  rpcUrls: { default: { http: ['https://mainnet.base.org'] } },
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  explorers: [{ name: 'Basescan', url: 'https://basescan.org', standard: 'EIP3747' }],
};
const baseSepolia = {
  id: 84532,
  name: 'Base Sepolia',
  rpcUrls: { default: { http: ['https://sepolia.base.org'] } },
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  explorers: [{ name: 'Basescan', url: 'https://sepolia.basescan.org', standard: 'EIP3747' }],
};

type AppKitLike = {
  open: (opts?: { view?: string; namespace?: string }) => Promise<unknown>;
  getAddress: (namespace?: string) => string | undefined;
  isOpen: () => boolean;
};

let appkitPromise: Promise<AppKitLike | null> | null = null;

/** Lazily create the AppKit instance from CDN. Resolves to null on failure. */
export function loadAppKit(): Promise<AppKitLike | null> {
  if (appkitPromise) return appkitPromise;
  appkitPromise = (async () => {
    if (typeof window === 'undefined') return null;
    try {
      // Assemble the URL at runtime so the bundler cannot statically resolve it.
      const url = 'https://cdn.jsdelivr.net/npm/@reown/appkit@2.0.0/' + '+esm';
      const mod: any = await import(/* webpackIgnore: true */ url);
      const createAppKit = mod.createAppKit ?? mod.default?.createAppKit;
      if (typeof createAppKit !== 'function') return null;
      // Load Ethers adapter from CDN so Reown AppKit has an EVM adapter to detect injected wallets
      let adapters: any[] = [];
      try {
        const adapterUrl = 'https://cdn.jsdelivr.net/npm/@reown/appkit-adapter-ethers@2.0.0/' + '+esm';
        const adapterMod: any = await import(/* webpackIgnore: true */ adapterUrl);
        const EthersAdapter = adapterMod.EthersAdapter ?? adapterMod.default?.EthersAdapter;
        if (typeof EthersAdapter === 'function') {
          adapters = [new EthersAdapter()];
        }
      } catch (adapterErr) {
        console.warn('[AppKit] EthersAdapter CDN load optional notice:', adapterErr);
      }

      const appkit: AppKitLike = createAppKit({
        adapters,
        projectId: PROJECT_ID,
        networks: [baseSepolia, base],
        defaultNetwork: baseSepolia,
        metadata: {
          name: 'StockGifts',
          description: 'Non-custodial tokenized equities gifting',
          url: typeof window !== 'undefined' ? window.location.origin : 'https://stockgifts.io',
          icons: ['https://avatars.githubusercontent.com/u/179229932'],
        },
        enableInjected: true,
        enableCoinbase: true,
        enableEIP6963: true,
        allWallets: 'SHOW',
        featuredWalletIds: [
          'c57ca95b47569778a828d19178114f4db188b89b763c899ba0be274e97267d96', // MetaMask
          'fd20dc426fb37566d803205b19bbc1d4096b248ac04548e3cfb6b3a38bd033aa', // Coinbase Wallet
          '18388be9ac2d02ee6ed75b161c991404e25299064730e7d813437d10996b5472', // Rabby
        ],
        features: {
          analytics: false,
          email: false,
          socials: [],
        },
        themeMode: 'dark',
        themeVariables: {
          '--apkt-accent': '#0063f2',
          '--apkt-color-mix': 'in srgb, #0063f2 25%, #0B2A75',
          '--apkt-border-radius-master': '14px',
          '--apkt-font-family': 'Inter, system-ui, sans-serif',
        },
      });
      (window as any).__sgAppkit = appkit;
      return appkit;
    } catch (err) {
      console.warn('[AppKit] CDN load failed:', err);
      appkitPromise = null;
      return null;
    }
  })();
  return appkitPromise;
}

/** Open the AppKit connect modal (Ethereum namespace). */
export async function openWalletModal(): Promise<void> {
  const appkit = await loadAppKit();
  if (appkit) {
    appkit.open({ view: 'Connect', namespace: 'eip155' });
    return;
  }
  // Fallback flag so the landing can show its lightweight modal if CDN fails.
  (window as any).__sgAppkitFailed = true;
}

/** Accepts a plain address or a CAIP-10 string (`eip155:84532:0x…`) and returns the 0x address. */
function normalizeAddress(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const s = raw.includes(':') ? (raw.split(':').pop() as string) : raw;
  return /^0x[0-9a-fA-F]{40}$/.test(s) ? s : undefined;
}

/**
 * Mounts AppKit + wires a connected address into the SIWE session.
 *
 * AppKit only tracks its own connection; the app needs a *server session* (SIWE).
 * We poll `getAddress()` (the documented core API — no namespace arg) and also
 * hook `subscribeProvider` when available. As soon as an address appears and we
 * are not already signed in, we run the SIWE flow via `connectViaAddress`.
 */
export function AppKitBridge({ children }: { children: ReactNode }) {
  const { connectViaAddress, authed } = useWallet();
  const authedRef = useRef(authed);
  useEffect(() => { authedRef.current = authed; }, [authed]);

  useEffect(() => {
    let cancelled = false;
    let lastTried: string | null = null;
    let cooldown: number | undefined;
    let timer: number | undefined;
    let unsubProvider: unknown;

    (async () => {
      const appkit: any = await loadAppKit();
      if (cancelled || !appkit) return;

      const readAddress = (): string | undefined => {
        try {
          const direct = normalizeAddress(appkit.getAddress?.());
          if (direct) return direct;
          const acc = appkit.getAccount?.();
          return normalizeAddress(acc?.address ?? acc?.caipAddress);
        } catch {
          return undefined;
        }
      };

      const tryWire = (raw?: string) => {
        // Already have a real session — never re-prompt.
        if (authedRef.current) return;
        const addr = normalizeAddress(raw) ?? readAddress();
        if (!addr) return;
        const lc = addr.toLowerCase();
        if (lc === lastTried) return;
        lastTried = lc;
        connectViaAddress(addr).catch((err: any) => {
          console.warn('[AppKit] SIWE sign-in after connect failed:', err);
          // A user rejection (4001) should not nag; other errors may be transient.
          if (err?.code === 4001 || /rejected|denied/i.test(err?.message || '')) return;
          if (cooldown) window.clearTimeout(cooldown);
          cooldown = window.setTimeout(() => { lastTried = null; }, 6000);
        });
      };

      // Immediate attempt + light polling fallback (covers persisted connections).
      tryWire();
      timer = window.setInterval(() => tryWire(), 1200);

      // Push-based hook (fires the moment the wallet connects) when present.
      try {
        if (typeof appkit.subscribeProvider === 'function') {
          unsubProvider = appkit.subscribeProvider((state: any) => {
            if (state?.isConnected) tryWire(state?.address);
          });
        }
      } catch { /* optional */ }
    })();

    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
      if (cooldown) window.clearTimeout(cooldown);
      try { if (typeof unsubProvider === 'function') (unsubProvider as () => void)(); } catch { /* ignore */ }
    };
  }, [connectViaAddress]);

  return <>{children}</>;
}

export { PROJECT_ID };
