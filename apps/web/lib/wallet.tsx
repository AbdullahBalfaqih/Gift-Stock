'use client';
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { createWalletClient, createPublicClient, http, custom, defineChain, getAddress, type Address, type Hex } from 'viem';
import { appendDataSuffix } from '@stockgifts/builder-attribution';
import { privateKeyToAccount } from 'viem/accounts';
import { SiweMessage } from 'siwe';
import { api } from './api';

// Real public testnet: Base Sepolia (84532). No demo keys, no mock chain.
export const SETTLEMENT_CHAIN_ID = Number(process.env.NEXT_PUBLIC_SETTLEMENT_CHAIN_ID || 84532);
export const EXPLORER_URL = process.env.NEXT_PUBLIC_EXPLORER_URL || 'https://sepolia.basescan.org';
export const SETTLEMENT_CHAIN_NAME = SETTLEMENT_CHAIN_ID === 84532 ? 'Base Sepolia' : `Chain ${SETTLEMENT_CHAIN_ID}`;
export const explorerTx = (h: string) => `${EXPLORER_URL}/tx/${h}`;
export const explorerAddress = (a: string) => `${EXPLORER_URL}/address/${a}`;

// EIP-6963 types
interface EIP6963ProviderDetail {
  info: {
    uuid: string;
    name: string;
    icon: string;
    rdns: string;
  };
  provider: any;
}

interface WalletCtx {
  user: any | null;
  address: string | null;
  authed: boolean;
  chainId: number;
  ready: boolean;
  busy: boolean;
  mode: 'injected' | 'burner' | null;
  hasInjected: boolean;
  injectedProviders: EIP6963ProviderDetail[];
  connectInjected: (customProvider?: any) => Promise<void>;
  connectViaAddress: (addr: string, signer?: (message: string) => Promise<string>) => Promise<void>;
  adoptAddress: (addr: string) => void;
  connect: (key: string) => Promise<void>;
  disconnect: () => Promise<void>;
  sendTx: (tx: { to?: string; data: string; value?: string; deploy?: boolean }) => Promise<string>;
  refreshUser: () => Promise<void>;
}

const Ctx = createContext<WalletCtx>(null as any);
export const useWallet = () => useContext(Ctx);

const hexChain = (id: number) => '0x' + id.toString(16);

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [authed, setAuthed] = useState(false);
  const [chainId, setChainId] = useState(SETTLEMENT_CHAIN_ID);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const [mode, setMode] = useState<'injected' | 'burner' | null>(null);
  const [hasInjected, setHasInjected] = useState(false);
  const [injectedProviders, setInjectedProviders] = useState<EIP6963ProviderDetail[]>([]);
  const [activeProvider, setActiveProvider] = useState<any>(null);

  // Discover EIP-6963 injected wallets (MetaMask, Rabby, Coinbase, etc.)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onAnnounce = (e: any) => {
      const detail = e.detail as EIP6963ProviderDetail;
      if (!detail?.info?.uuid) return;
      setInjectedProviders((prev) => {
        if (prev.some((p) => p.info.uuid === detail.info.uuid)) return prev;
        return [...prev, detail];
      });
      setHasInjected(true);
    };
    window.addEventListener('eip6963:announceProvider', onAnnounce);
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    if ((window as any).ethereum) setHasInjected(true);

    return () => window.removeEventListener('eip6963:announceProvider', onAnnounce);
  }, []);

  // Browser RPC goes through the Next.js /rpc proxy to the configured public RPC.
  const rpcUrl = typeof window !== 'undefined' ? window.location.origin + '/rpc' : '/rpc';
  const chain = defineChain({
    id: chainId,
    name: SETTLEMENT_CHAIN_NAME,
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
    blockExplorers: { default: { name: 'Basescan', url: EXPLORER_URL } },
    testnet: true,
  });

  useEffect(() => {
    setHasInjected(typeof window !== 'undefined' && !!(window as any).ethereum);
    (async () => {
      try {
        const h = await api.get('/health');
        if (h.settlementChainId) setChainId(h.settlementChainId);
      } catch { }

      // 1. Check active server session (this is the ONLY real "signed in" state)
      let activeAddr: string | null = null;
      try {
        const me = await api.get('/auth/me');
        if (me.user) {
          setUser(me.user);
          setAddress(me.user.address);
          setAuthed(true);
          activeAddr = me.user.address;
        }
      } catch { }

      // 2. Remember a previously connected address for display only (NOT a server session)
      const savedAddr = typeof window !== 'undefined' ? localStorage.getItem('sg_address') : null;
      if (savedAddr && !activeAddr) {
        setAddress(savedAddr);
      }

      // 3. Check if browser wallet has accounts unlocked
      if (typeof window !== 'undefined') {
        const w = window as any;
        const eth = w.ethereum?.providers?.find((p: any) => p.isMetaMask && !p.isPhantom) ||
                    w.ethereum?.providers?.find((p: any) => p.isMetaMask) ||
                    w.ethereum;
        if (eth?.request) {
          try {
            const accs = await eth.request({ method: 'eth_accounts' });
            if (accs && accs.length > 0) {
              setAddress((prev: string | null) => prev ?? accs[0]);
              localStorage.setItem('sg_address', accs[0]);
            }
          } catch {}
        }
      }

      const k = typeof window !== 'undefined' ? localStorage.getItem('sg_key') : null;
      if (k) { setKey(k); setMode('burner'); }
      const m = typeof window !== 'undefined' ? localStorage.getItem('sg_mode') : null;
      if (m === 'injected') setMode('injected');
      setReady(true);
    })();
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const me = await api.get('/auth/me');
      setUser(me.user ?? null);
      if (me.user) { setAddress(me.user.address); setAuthed(true); } else { setAuthed(false); }
    } catch { }
  }, []);

  /** SIWE sign-in with any signer function. */
  const signIn = useCallback(async (rawAddr: string, signMessage: (m: string) => Promise<string>) => {
    // SIWE requires an EIP-55 checksummed address; AppKit/injected accounts may
    // arrive lowercase, which the siwe parser rejects outright.
    const addr = getAddress(rawAddr as Address);
    const { nonce } = await api.get('/auth/nonce');
    const msg = new SiweMessage({
      domain: window.location.host, address: addr,
      statement: 'Sign in to StockGifts. Non-custodial stock gifting on Base Sepolia.',
      uri: window.location.origin, version: '1', chainId, nonce,
      issuedAt: new Date().toISOString(),
    });
    const message = msg.prepareMessage();
    const signature = await signMessage(message);
    const r = await api.post('/auth/verify', { message, signature });
    setUser(r.user);
    setAddress(addr);
    setAuthed(true);
    localStorage.setItem('sg_address', addr);
  }, [chainId]);

  /** Connect a real browser wallet (MetaMask / Rabby / Coinbase Wallet) on Base Sepolia. */
  const connectInjected = useCallback(async (customProvider?: any) => {
    if (typeof window === 'undefined') return;
    let eth = customProvider;

    // Detect actual provider safely without triggering inpage.js unhandled rejection
    if (!eth) {
      const w = window as any;
      if (w.ethereum?.providers?.length) {
        eth = w.ethereum.providers.find((p: any) => p.isMetaMask && !p.isPhantom) ||
          w.ethereum.providers.find((p: any) => p.isMetaMask) ||
          w.ethereum.providers.find((p: any) => !p.isPhantom) ||
          w.ethereum.providers[0];
      } else if (w.ethereum) {
        eth = w.ethereum;
      }
    }

    if (!eth) throw new Error('No browser wallet found.');
    setBusy(true);
    try {
      // 1. Request accounts safely
      let accounts: string[] = [];
      try {
        accounts = await eth.request({ method: 'eth_accounts' });
        if (!accounts || accounts.length === 0) {
          accounts = await eth.request({ method: 'eth_requestAccounts' });
        }
      } catch (err: any) {
        // If request pending (-32002), try reading active eth_accounts
        try {
          accounts = await eth.request({ method: 'eth_accounts' });
        } catch {}
        if (!accounts || accounts.length === 0) throw err;
      }
      if (!accounts || accounts.length === 0) throw new Error('No accounts selected in wallet');

      // 2. Perform SIWE Sign-In (triggers signature popup)
      try {
        await signIn(accounts[0], (m) => eth.request({ method: 'personal_sign', params: [m, accounts[0]] }));
      } catch (signErr) {
        // Keep the address for display, but do NOT mark as signed in (no server session).
        setAddress(accounts[0]);
        localStorage.setItem('sg_address', accounts[0]);
        throw signErr;
      }

      // 3. Optional: Switch chain in the background without blocking login
      try {
        const current = await eth.request({ method: 'eth_chainId' });
        if (Number(current) !== chainId) {
          await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hexChain(chainId) }] });
        }
      } catch (chainErr: any) {
        if (chainErr?.code === 4902 || /Unrecognized chain/i.test(chainErr?.message ?? '')) {
          try {
            await eth.request({
              method: 'wallet_addEthereumChain',
              params: [{
                chainId: hexChain(chainId), chainName: SETTLEMENT_CHAIN_NAME,
                nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
                rpcUrls: [process.env.NEXT_PUBLIC_SETTLEMENT_RPC_URL || 'https://sepolia.base.org'],
                blockExplorerUrls: [EXPLORER_URL],
              }],
            });
          } catch { }
        }
      }

      setActiveProvider(eth);
      localStorage.setItem('sg_mode', 'injected');
      localStorage.setItem('sg_address', accounts[0]);
      localStorage.removeItem('sg_key');
      setKey(null);
      setMode('injected');
    } finally { setBusy(false); }
  }, [chainId, signIn]);

  /**
   * Remember a wallet address even before the SIWE session exists, so the UI can
   * show the connected account (header chip) the moment the wallet is linked.
   */
  const adoptAddress = useCallback((addr: string) => {
    if (!addr) return;
    setAddress(addr);
    localStorage.setItem('sg_address', addr);
  }, []);

  /** Connect a wallet whose account was already requested (e.g. via the Reown AppKit modal). */
  const connectViaAddress = useCallback(async (addr: string, signer?: (message: string) => Promise<string>) => {
    // Show the address immediately — signing can be rejected or retried later.
    adoptAddress(addr);
    const eth = (window as any).ethereum;
    let ethSign: ((message: string) => Promise<string>) | undefined;
    if (eth?.request) {
      try {
        const accounts: string[] = await eth.request({ method: 'eth_accounts' });
        if (accounts?.some((a) => a.toLowerCase() === addr.toLowerCase())) {
          ethSign = (m) => eth.request({ method: 'personal_sign', params: [m, addr] });
        }
      } catch { /* no injected signer */ }
    }
    const sign = signer ?? ethSign ?? (eth ? (m: string) => eth.request({ method: 'personal_sign', params: [m, addr] }) : undefined);
    if (!sign) throw new Error('No signer available. Connect MetaMask / Coinbase Wallet for this browser.');
    setBusy(true);
    try {
      if (eth) {
        try {
          const cur = await eth.request({ method: 'eth_chainId' });
          if (Number(cur) !== chainId) {
            await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hexChain(chainId) }] });
          }
        } catch { /* switch may be handled by the wallet */ }
      }
      try {
        await signIn(addr, sign);
      } catch (err: any) {
        // A custom signer (e.g. WalletConnect) may be unavailable while an
        // injected wallet for this exact account is ready — try it once.
        const rejected = err?.code === 4001 || /rejected|denied/i.test(err?.message || '');
        if (sign === signer && ethSign && !rejected) {
          await signIn(addr, ethSign);
        } else {
          throw err;
        }
      }
      localStorage.setItem('sg_mode', 'injected');
      localStorage.removeItem('sg_key');
      setKey(null);
      setMode('injected');
    } finally { setBusy(false); }
  }, [chainId, signIn, adoptAddress]);

  /** Connect a testnet burner key held only in this browser. */
  const connect = useCallback(async (k: string) => {
    setBusy(true);
    try {
      const account = privateKeyToAccount(k as Hex);
      await signIn(account.address, (m) => account.signMessage({ message: m }));
      localStorage.setItem('sg_key', k);
      localStorage.setItem('sg_mode', 'burner');
      setKey(k);
      setMode('burner');
    } finally { setBusy(false); }
  }, [signIn]);

  const disconnect = useCallback(async () => {
    try { await api.post('/auth/logout'); } catch { }
    localStorage.removeItem('sg_key');
    localStorage.removeItem('sg_mode');
    localStorage.removeItem('sg_address');
    setKey(null); setMode(null); setUser(null); setAddress(null); setAuthed(false);
  }, []);

  const sendTx = useCallback(async (tx: { to?: string; data: string; value?: string; deploy?: boolean }) => {
    const eth = activeProvider || (window as any).ethereum;
    // ERC-8021 attribution: only data-bearing contract calls are eligible.
    // Contract deployments (init code) and empty calldata are left untouched.
    const data = !tx.deploy && tx.data && tx.data !== '0x' ? appendDataSuffix(tx.data) : tx.data;
    if (mode === 'injected' && eth) {
      const from = address ?? (await eth.request({ method: 'eth_requestAccounts' }))?.[0];
      if (!from) throw new Error('Connect a wallet first');
      const params: any = { from, data, value: tx.value && tx.value !== '0' ? '0x' + BigInt(tx.value).toString(16) : '0x0' };
      if (!tx.deploy && tx.to) params.to = tx.to;
      const hash: string = await eth.request({ method: 'eth_sendTransaction', params: [params] });
      const pub = createPublicClient({ chain, transport: http(rpcUrl) });
      await pub.waitForTransactionReceipt({ hash: hash as Hex, confirmations: 2, timeout: 180_000 });
      return hash;
    }
    if (!key) throw new Error('Connect a wallet first');
    const account = privateKeyToAccount(key as Hex);
    const wallet = createWalletClient({ account, chain, transport: http(rpcUrl) });
    const pub = createPublicClient({ chain, transport: http(rpcUrl) });
    const hash = await wallet.sendTransaction({
      to: tx.deploy ? undefined : (tx.to as Address),
      data: data as Hex, value: BigInt(tx.value ?? '0'), chain, account,
    } as any);
    await pub.waitForTransactionReceipt({ hash, confirmations: 2, timeout: 180_000 });
    return hash;
  }, [key, mode, address, chain, rpcUrl]);

  return <Ctx.Provider value={{ user, address, authed, chainId, ready, busy, mode, hasInjected, injectedProviders, connectInjected, connectViaAddress, adoptAddress, connect, disconnect, sendTx, refreshUser }}>{children}</Ctx.Provider>;
}
