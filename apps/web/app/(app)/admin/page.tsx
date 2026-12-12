'use client';
import { useEffect, useState } from 'react';
import { createPublicClient, http, defineChain } from 'viem';
import { api, shortAddr, fmtNum, timeAgo } from '@/lib/api';
import { Card, Notice, Spinner, Status, Field, Badge, Empty } from '@/components/ui';
import { useWallet, explorerTx, explorerAddress, SETTLEMENT_CHAIN_NAME } from '@/lib/wallet';

const TABS = ['Overview', 'Deployments', 'Catalog', 'Indexer', 'Jobs', 'Audit', 'Users'];

export default function Admin() {
  const { sendTx, chainId, address } = useWallet();
  const [tab, setTab] = useState('Overview');
  const [stats, setStats] = useState<any>(null);
  const [deps, setDeps] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [indexer, setIndexer] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [audit, setAudit] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  // deploy form
  const [dType, setDType] = useState('TestStockToken');
  const [dName, setDName] = useState('StockGifts Testnet Share Unit - NVDA');
  const [dSym, setDSym] = useState('sgNVDA');
  const [dArg, setDArg] = useState('');
  // mint form
  const [mintAsset, setMintAsset] = useState(''); const [mintTo, setMintTo] = useState(''); const [mintAmt, setMintAmt] = useState('100');
  const [testAssets, setTestAssets] = useState<any[]>([]);

  const rpc = typeof window !== 'undefined' ? window.location.origin + '/rpc' : '/rpc';
  const pub = createPublicClient({ chain: defineChain({ id: chainId, name: 'x', nativeCurrency: { name: 'E', symbol: 'E', decimals: 18 }, rpcUrls: { default: { http: [rpc] } } }), transport: http(rpc) });

  const load = () => {
    api.get('/admin/stats').then(setStats).catch(() => {});
    api.get('/admin/deployments').then(setDeps).catch(() => {});
    api.get('/assets?giftable=true').then((a: any[]) => { setTestAssets(a); if (a[0]) setMintAsset(a[0].id); }).catch(() => {});
    if (tab === 'Jobs') api.get('/admin/jobs').then(setJobs).catch(() => {});
    if (tab === 'Indexer') { api.get('/admin/indexer').then(setIndexer).catch(() => {}); api.get('/admin/events?limit=30').then(setEvents).catch(() => {}); }
    if (tab === 'Audit') { api.get('/audit/verify').then(setAudit).catch(() => {}); api.get('/audit?limit=30').then(setAuditLogs).catch(() => {}); }
    if (tab === 'Users') api.get('/admin/users').then(setUsers).catch(() => {});
  };
  useEffect(() => { load(); }, [tab]);

  const run = async (label: string, fn: () => Promise<any>) => {
    setBusy(label); setMsg(null);
    try { const r = await fn(); setMsg(typeof r === 'string' ? r : JSON.stringify(r).slice(0, 200)); load(); }
    catch (e: any) { setMsg('Error: ' + e?.message); } finally { setBusy(''); }
  };

  const deploy = async () => {
    setBusy('deploy'); setMsg(null);
    try {
      const body: any = { contractType: dType, chainId };
      if (dType === 'TestStockToken') { body.name = dName; body.symbol = dSym; body.decimals = 8; }
      if (dType === 'MembershipManager') body.registryAddress = dArg;
      if (dType === 'CampaignManager') body.escrowAddress = dArg;
      const prep = await api.post('/admin/deploy/prepare', body);
      const hash = await sendTx({ data: prep.data, deploy: true });
      const rc: any = await pub.waitForTransactionReceipt({ hash: hash as `0x${string}` });
      const addr = rc.contractAddress;
      await api.post('/admin/deployments', { contractType: dType, address: addr, txHash: hash, chainId, label: 'admin-ui' });
      setMsg(`Deployed ${dType} at ${addr}`); load();
    } catch (e: any) { setMsg('Error: ' + e?.message); } finally { setBusy(''); }
  };

  const mint = async () => {
    setBusy('mint'); setMsg(null);
    try {
      const prep = await api.post('/admin/mint/prepare', { assetId: mintAsset, to: mintTo, amountUnits: mintAmt });
      const hash = await sendTx(prep.tx);
      setMsg(`Minted ${mintAmt} TEST tokens to ${shortAddr(mintTo)} · tx ${shortAddr(hash)}`);
    } catch (e: any) { setMsg('Error: ' + e?.message); } finally { setBusy(''); }
  };

  return (
    <div>
      <div className="tabs">{TABS.map(t => <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>
      {msg && <Notice kind={msg.startsWith('Error') ? 'error' : 'success'}>{msg}</Notice>}

      {tab === 'Overview' && stats && (
        <div className="grid cols-4">
          {['users', 'assets', 'gifts', 'transfers', 'clubs', 'memberships', 'campaigns', 'blockchain_events'].map(k => (
            <Card key={k} className="stat"><div className="num">{stats[k]}</div><div className="lbl">{k}</div></Card>
          ))}
          <Card style={{ gridColumn: 'span 2' }}><h3>Gifts by status</h3><div className="row wrap" style={{ marginTop: 10 }}>{stats.giftsByStatus?.map((s: any) => <span key={s.status}><Status s={s.status} /> {s.n}</span>)}</div></Card>
          <Card style={{ gridColumn: 'span 2' }}><h3>Chains</h3><p className="muted small" style={{ marginTop: 8 }}>Settlement: <strong>{SETTLEMENT_CHAIN_NAME} ({stats.settlementChainId})</strong> — real public testnet · Catalog: Base mainnet ({stats.catalogChainId}) · Confirmations: {stats.confirmationsRequired}</p></Card>
        </div>
      )}

      {tab === 'Deployments' && (
        <>
          <Card>
            <h2>Deploy a contract</h2>
            <div className="grid cols-2">
              <Field label="Contract"><select value={dType} onChange={e => setDType(e.target.value)}>{['TestStockToken', 'GiftEscrow', 'ClubRegistry', 'MembershipManager', 'CampaignManager'].map(c => <option key={c}>{c}</option>)}</select></Field>
              {dType === 'TestStockToken' && <><Field label="Name"><input value={dName} onChange={e => setDName(e.target.value)} /></Field><Field label="Symbol"><input value={dSym} onChange={e => setDSym(e.target.value)} /></Field></>}
              {dType === 'MembershipManager' && <Field label="ClubRegistry address"><input value={dArg} onChange={e => setDArg(e.target.value)} placeholder="0x…" /></Field>}
              {dType === 'CampaignManager' && <Field label="GiftEscrow address"><input value={dArg} onChange={e => setDArg(e.target.value)} placeholder="0x…" /></Field>}
            </div>
            <button className="btn blue" disabled={!!busy} onClick={deploy}>{busy === 'deploy' ? <><Spinner /> Deploying…</> : 'Deploy'}</button>
          </Card>
          <Card>
            <h2>Testnet share-unit faucet (mint)</h2>
            <div className="grid cols-3">
              <Field label="Asset"><select value={mintAsset} onChange={e => setMintAsset(e.target.value)}>{testAssets.map(a => <option key={a.id} value={a.id}>{a.symbol}</option>)}</select></Field>
              <Field label="To address"><input value={mintTo} onChange={e => setMintTo(e.target.value)} placeholder="0x…" /></Field>
              <Field label="Amount"><input type="number" value={mintAmt} onChange={e => setMintAmt(e.target.value)} /></Field>
            </div>
            <button className="btn" disabled={!mintTo || !!busy} onClick={mint}>{busy === 'mint' ? <Spinner /> : 'Mint testnet units'}</button>
          </Card>
          <Card>
            <h2>Registered deployments</h2>
            <p className="muted small" style={{ marginBottom: 12 }}>Every row is a real contract on {SETTLEMENT_CHAIN_NAME}. Click through to verify the code and the deployment transaction on Basescan.</p>
            <table className="table"><thead><tr><th>Type</th><th>Address</th><th>Chain</th><th>Deployer</th><th>Deployment tx (proof)</th></tr></thead>
              <tbody>{deps.map(d => <tr key={d.id}><td>{d.contract_type}</td><td className="mono"><a href={explorerAddress(d.address)} target="_blank" rel="noreferrer">{shortAddr(d.address)} (Basescan)</a></td><td>{d.chain_id}</td><td className="mono">{shortAddr(d.deployer)}</td><td className="mono"><a href={explorerTx(d.tx_hash)} target="_blank" rel="noreferrer">{shortAddr(d.tx_hash)} (Basescan)</a></td></tr>)}</tbody></table>
          </Card>
        </>
      )}

      {tab === 'Catalog' && (
        <Card>
          <h2>Real asset catalog</h2>
          <p className="muted small" style={{ marginBottom: 14 }}>Syncs the live Coinbase B20 tokenized-stocks API (Base mainnet). Read-only; these are never marked giftable on the test chain.</p>
          <button className="btn blue" disabled={!!busy} onClick={() => run('sync', () => api.post('/admin/catalog/sync'))}>{busy === 'sync' ? <><Spinner /> Syncing…</> : 'Sync catalog now'}</button>
          {stats && <p className="muted small" style={{ marginTop: 12 }}>{stats.assets} assets indexed.</p>}
        </Card>
      )}

      {tab === 'Indexer' && (
        <>
          <Card>
            <div className="row between"><h2>Indexer state</h2><button className="btn sm" disabled={!!busy} onClick={() => run('isync', () => api.post('/admin/indexer/sync'))}>{busy === 'isync' ? <Spinner /> : 'Sync now'}</button></div>
            <table className="table"><thead><tr><th>Contract</th><th>Last block</th><th>Updated</th></tr></thead>
              <tbody>{indexer.map((s: any) => <tr key={s.contract_address}><td>{s.contract_type} <span className="mono tiny">{shortAddr(s.contract_address)}</span></td><td>{s.last_block}</td><td className="muted small">{timeAgo(s.updated_at)}</td></tr>)}</tbody></table>
          </Card>
          <Card>
            <h2>Recent chain events</h2>
            <table className="table"><thead><tr><th>Event</th><th>Contract</th><th>Block</th><th>Tx</th></tr></thead>
              <tbody>{events.map((e: any) => <tr key={e.id}><td>{e.event_name}</td><td>{e.contract_type}</td><td>{e.block_number}</td><td className="mono">{shortAddr(e.tx_hash)}</td></tr>)}</tbody></table>
          </Card>
        </>
      )}

      {tab === 'Jobs' && (
        <Card>
          <h2>BullMQ queues</h2>
          <table className="table"><thead><tr><th>Queue</th><th>Completed</th><th>Failed</th><th>Active</th><th></th></tr></thead>
            <tbody>{jobs.map(j => <tr key={j.name}><td>{j.name}</td><td>{j.completed}</td><td>{j.failed}</td><td>{j.active}</td><td><button className="btn sm secondary" disabled={!!busy} onClick={() => run('job', () => api.post(`/admin/jobs/${j.name}/run`))}>Run</button></td></tr>)}</tbody></table>
        </Card>
      )}

      {tab === 'Audit' && (
        <>
          <Card>
            <div className="row between"><h2>Tamper-evident audit log</h2><button className="btn sm" disabled={!!busy} onClick={() => run('verify', () => api.get('/audit/verify'))}>Verify chain</button></div>
            {audit && <Notice kind={audit.ok ? 'success' : 'error'}>{audit.ok ? `✅ Hash chain intact · ${audit.entries} entries` : `❌ Broken at #${audit.brokenAt}: ${audit.reason}`}</Notice>}
          </Card>
          <Card>
            <table className="table"><thead><tr><th>#</th><th>Action</th><th>Actor</th><th>Entity</th><th>When</th></tr></thead>
              <tbody>{auditLogs.map((l: any) => <tr key={l.id}><td>{l.id}</td><td>{l.action}</td><td className="mono">{shortAddr(l.actor_address)}</td><td>{l.entity}</td><td className="muted small">{timeAgo(l.created_at)}</td></tr>)}</tbody></table>
          </Card>
        </>
      )}

      {tab === 'Users' && (
        <Card>
          <h2>Users</h2>
          <table className="table"><thead><tr><th>Wallet</th><th>Role</th><th>Joined</th></tr></thead>
            <tbody>{users.map((u: any) => <tr key={u.id}><td className="mono">{shortAddr(u.address)}</td><td><Badge kind={u.role === 'platform_admin' ? 'red' : 'gray'}>{u.role}</Badge></td><td className="muted small">{timeAgo(u.created_at)}</td></tr>)}</tbody></table>
        </Card>
      )}
    </div>
  );
}
