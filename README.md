# StockGifts

**Non-custodial tokenized-stock gifting, escrowed claim links, and holder-gated stockholder clubs.**

StockGifts is a full-stack protocol for gifting tokenized equities. A sender wraps shares into an on-chain escrow, the recipient claims with a single signature, and settlement is verified from the transaction receipt. Holdings unlock stockholder clubs that revoke automatically when a holder sells below a tier. All gift, escrow, and club mechanics run live on **Base Sepolia (`chainId 84532`)**, a real public testnet, while the equity catalog is read live from **Base Mainnet (`chainId 8453`)**.

[![Network](https://img.shields.io/badge/Settlement-Base%20Sepolia%2084532-0052FF)](https://sepolia.basescan.org)
[![Catalog](https://img.shields.io/badge/Catalog-Base%20Mainnet%208453-0052FF)](https://basescan.org)
[![Solidity](https://img.shields.io/badge/Solidity-0.8.24-363636)](https://soliditylang.org)
[![OpenZeppelin](https://img.shields.io/badge/OpenZeppelin-5.0.2-4E5EE4)](https://www.openzeppelin.com)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000)](https://nextjs.org)
[![NestJS](https://img.shields.io/badge/NestJS-10-E0234E)](https://nestjs.com)
[![License](https://img.shields.io/badge/License-MIT-blue)](./LICENSE)

![StockGifts](./docs/assets/gift-banner.svg)

---

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Deployed Contracts - Base Sepolia](#deployed-contracts---base-sepolia)
- [On-Chain Lifecycle Proofs](#on-chain-lifecycle-proofs)
- [Tokenized Equity Catalog](#tokenized-equity-catalog)
- [Stockholder Clubs](#stockholder-clubs)
- [Tech Stack](#tech-stack)
- [Repository Layout](#repository-layout)
- [Getting Started](#getting-started)
- [Verification and Tests](#verification-and-tests)
- [Regulatory and Security Disclosures](#regulatory-and-security-disclosures)
- [License](#license)

---

## Overview

StockGifts addresses a single gap: transferring tokenized equity to another person with verifiable, non-custodial guarantees. The protocol is built around three primitives.

| Primitive | Description |
|---|---|
| Wrap and Send | A sender selects a stock, an amount, and a message. Funds move into a non-custodial escrow in one flow and a claim link is generated instantly. |
| Claim and Settle | The recipient signs one transaction to claim. Settlement is confirmed from the receipt and indexed into PostgreSQL with a Basescan-verifiable proof. |
| Hold and Join | Real holdings activate stockholder-club tiers. Selling below the threshold revokes membership automatically; on-chain state is the only source of truth. |

The escrow contract is deliberately minimal in its trust assumptions: funds are pulled from the sender at creation and can only move to the designated recipient (or the first holder of the claim secret), or back to the sender on cancel or expiry. No administrative role can move escrowed funds.

---

## Architecture

StockGifts is a TypeScript monorepo orchestrated with npm workspaces. The settlement layer is fully on-chain; the service layer only indexes verified on-chain state and serves authenticated, read-mostly API responses.

```
Sender (wallet)
      |
      v
apps/web  (Next.js 16 / React 19 / Reown AppKit / viem)
      |  SIWE session, typed API client
      v
backend   (NestJS 10 / Drizzle ORM / PostgreSQL / Redis / BullMQ)
      |  indexer reads receipts, verifies settlement from chain
      v
contracts (Solidity 0.8.24 / OpenZeppelin 5.0.2)
      |  GiftEscrow, ClubRegistry, MembershipManager, CampaignManager, TestStockToken
      v
Base Sepolia 84532  (settlement)        Base Mainnet 8453 (catalog: Coinbase B20 + Chainlink)
```

- The chain is the source of truth. The database is a derived, rebuildable index of Gas-verified events.
- Authentication uses Sign-In with Ethereum (SIWE); sessions are issued as signed JWTs (`jose`).
- Background workers (BullMQ on Redis) drive the indexer and settlement reconciliation.

---

## Deployed Contracts - Base Sepolia

Every contract is deployed on the public Base Sepolia network (`https://sepolia.base.org`) and is independently verifiable on Basescan.

| Contract | Address | Deployment Tx | Block | Gas Used | Basescan |
|---|---|---|---|---|---|
| **GiftEscrow** | `0x086976b59b388802ac7b3a71fa9f31eff59f4bad` | `0x8a0979651ef541a31fbe03ea125d0090516943bb038730ccf4f4c2b4d662b32b` | `60408189` | `1,071,980` | [Contract](https://sepolia.basescan.org/address/0x086976b59b388802ac7b3a71fa9f31eff59f4bad) · [Tx](https://sepolia.basescan.org/tx/0x8a0979651ef541a31fbe03ea125d0090516943bb038730ccf4f4c2b4d662b32b) |
| **ClubRegistry** | `0x20f061d8fe917a7fd9e4d225cd43ae9fe7da1932` | `0xf87feb44e2e9b74e0c24171ebfe0d329a1ac92692125e3dd2e099a4e93c4d45c` | `60408198` | `994,170` | [Contract](https://sepolia.basescan.org/address/0x20f061d8fe917a7fd9e4d225cd43ae9fe7da1932) · [Tx](https://sepolia.basescan.org/tx/0xf87feb44e2e9b74e0c24171ebfe0d329a1ac92692125e3dd2e099a4e93c4d45c) |
| **MembershipManager** | `0x2bc06b3571ab09d8c515be79a5984386875b46a7` | `0x9f4dccf5b84dc61fb52f6c881ad6933418e36ce91286cc88e47d31d439122f59` | `60408208` | `640,888` | [Contract](https://sepolia.basescan.org/address/0x2bc06b3571ab09d8c515be79a5984386875b46a7) · [Tx](https://sepolia.basescan.org/tx/0x9f4dccf5b84dc61fb52f6c881ad6933418e36ce91286cc88e47d31d439122f59) |
| **CampaignManager** | `0xbef6f93dad8541e890586c3be2876d9eedc993bd` | `0x099d86638a53eb60aa87a62f9a967cef5912f4a34d7ad3532c395620faaded00` | `60408217` | `868,144` | [Contract](https://sepolia.basescan.org/address/0xbef6f93dad8541e890586c3be2876d9eedc993bd) · [Tx](https://sepolia.basescan.org/tx/0x099d86638a53eb60aa87a62f9a967cef5912f4a34d7ad3532c395620faaded00) |
| **TestStockToken `sgNVDA`** | `0xecefee39f7782e51f8ea3264828679a38cb86f90` | `0x4f8992a74338f9610420c04f3be4a6223487c5e11d002a1e2195646a19e57e8a` | `60408227` | `814,034` | [Contract](https://sepolia.basescan.org/address/0xecefee39f7782e51f8ea3264828679a38cb86f90) · [Tx](https://sepolia.basescan.org/tx/0x4f8992a74338f9610420c04f3be4a6223487c5e11d002a1e2195646a19e57e8a) |
| **TestStockToken `sgAAPL`** | `0xe9dad132ab19219fb9a00cbb5012502edebda025` | `0xcc00ee6e6b406205ea799318e609187e1e23b3043ada99242d7b153b489c150f` | `60408245` | `814,034` | [Contract](https://sepolia.basescan.org/address/0xe9dad132ab19219fb9a00cbb5012502edebda025) · [Tx](https://sepolia.basescan.org/tx/0xcc00ee6e6b406205ea799318e609187e1e23b3043ada99242d7b153b489c150f) |

**Wallets**

- Deployer and admin: [`0x00C363A0C3690Fed9A13bB5b5acd4c32818BDC9E`](https://sepolia.basescan.org/address/0x00C363A0C3690Fed9A13bB5b5acd4c32818BDC9E)
- Recipient (test wallet): [`0x8bCcF9490D30EA53C7d7931D6933c50ee0910f4f`](https://sepolia.basescan.org/address/0x8bCcF9490D30EA53C7d7931D6933c50ee0910f4f)

**Machine-readable proofs**

- [`contracts/deployments.base-sepolia.json`](./contracts/deployments.base-sepolia.json)
- [`contracts/e2e-proof.base-sepolia.json`](./contracts/e2e-proof.base-sepolia.json)

---

## On-Chain Lifecycle Proofs

Every lifecycle flow has been executed against the live Base Sepolia RPC and indexed into PostgreSQL from verified receipts. The full end-to-end run produced 17 real transactions.

| Step | Action | Block | Transaction |
|---|---|---|---|
| 1 | Mint `1,000 sgNVDA` to admin | `60408236` | [`0xad42964d...`](https://sepolia.basescan.org/tx/0xad42964d25d98df60b28c5bac06d92de2c03a720213121d7512d338dbf11b731) |
| 2 | Mint `1,000 sgAAPL` to admin | `60408254` | [`0x7f71a0ef...`](https://sepolia.basescan.org/tx/0x7f71a0ef89e2640cb73bd545123f7f7db4a946b119b4d4dc0c54fa33994afc94) |
| 3 | Fund recipient Bob with gas (`0.000015 ETH`) | `60410945` | [`0x9df54f87...`](https://sepolia.basescan.org/tx/0x9df54f873bebb54ad462513d7b9b97f87b8c79497689df96e4a1f92fbf3c433e) |
| 4 | Approve `25 sgNVDA` for GiftEscrow | `60411789` | [`0xa1ba2c3c...`](https://sepolia.basescan.org/tx/0xa1ba2c3cfe3e12c9d1a4d0224a6f2daf1aebf9511d505e3a4294324109de41d7) |
| 5 | Gift `v3sUPD4g` funded - `createGift` (`25 sgNVDA` to Bob) | `60411798` | [`0xae441e9d...`](https://sepolia.basescan.org/tx/0xae441e9df27bc703570656cb77d4db71d13424fe40fba7c6038e7975a6fdaa65) |
| 6 | Gift `v3sUPD4g` claimed - `claim` by Bob | `60411811` | [`0x0a0cda6c...`](https://sepolia.basescan.org/tx/0x0a0cda6c17c2409de61333b2a30421e13bf47adbc04190295bfbd60414068568) |
| 7 | Approve `10 sgAAPL` for GiftEscrow | `60411823` | [`0x2c461908...`](https://sepolia.basescan.org/tx/0x2c46190832890f5edd7b5a2f97761c8c2570dbea8d10138a41c3ed2a685f9b11) |
| 8 | Gift `pTNH-3CF` funded - open claim link | `60411832` | [`0xfd156f8e...`](https://sepolia.basescan.org/tx/0xfd156f8e11ded3de73ef788bb4f9b2f62a8bf04011145bd74167de24752c6841) |
| 9 | Gift `pTNH-3CF` cancelled - `cancel` | `60411843` | [`0xce15d8ca...`](https://sepolia.basescan.org/tx/0xce15d8ca12f4ddd25efd5995b26f48dbad47f90003409f89e10a1eb77a36fcbd) |
| 10 | Gift `pTNH-3CF` refunded - `refund` to sender | `60411853` | [`0xa7486e5a...`](https://sepolia.basescan.org/tx/0xa7486e5ab06c6dcc55ee2fab6f86f04a3c6f8ea36d9fe3ac5404a8ff868c2916) |
| 11 | Create club - `ClubRegistry.createClub` | `60411863` | [`0xea2d7e35...`](https://sepolia.basescan.org/tx/0xea2d7e35a915b95c34cce13b40bda5578b23db9af18325bd78445fd88df449ad) |
| 12 | Add tier - `Founder Tier >= 20 sgNVDA` | `60411873` | [`0x333ad730...`](https://sepolia.basescan.org/tx/0x333ad730cd37cd0481b8e55bc107877a0661c91a34d70c2cc84d7bfc8ce3277f) |
| 13 | Add benefit - `Priority Investor Briefing and Discord Role` | `60411882` | [`0xa340a6b8...`](https://sepolia.basescan.org/tx/0xa340a6b8dcaa9f5ed24c4153325181a763e9e0cd54414a8615108b39b84b0f88) |
| 14 | Activate membership - `MembershipManager.activate` by Bob | `60411893` | [`0x2daf9586...`](https://sepolia.basescan.org/tx/0x2daf9586edac713cf9c42f42027d898f9262a83b291f3e96225e165e11f7874f) |
| 15 | Approve `5 sgAAPL` for CampaignManager | `60411898` | [`0x979657d5...`](https://sepolia.basescan.org/tx/0x979657d522b98c32fca77ff40580c3b89465ee52e796756066d7cbf327f04401) |
| 16 | Create campaign - `Q4 Shareholder Rewards Campaign` | `60411907` | [`0x642960b1...`](https://sepolia.basescan.org/tx/0x642960b1cfb22f5f1c44151d81c7ff087258de4c5b0be636180824ee59c3e6b2) |
| 17 | Dispatch campaign gift `si6n7Wa0` - `5 sgAAPL` to Bob | `60411918` | [`0x88975f67...`](https://sepolia.basescan.org/tx/0x88975f67fb6a6b04eac816066f9fabd3a3327d0d0e81372653a0e4ad1eee4ce8) |

Each row above corresponds to a verifiable receipt on Basescan; the protocol derives all state from these receipts rather than trusting the client.

---

## Tokenized Equity Catalog

The catalog is a read-only index of real tokenized equities, kept strictly separate from the testnet settlement layer.

- **Source:** Coinbase B20 tokenized equities on Base Mainnet, synchronized from `https://api.coinbase.com/v1/tokenized-stocks` (87+ listed instruments, for example `NVDAc` at `0xb20000000000000000000078ee7ce2fE4908108C`).
- **Pricing:** live USD quotes read directly from Chainlink Total-Return Oracles on Base Mainnet (`https://mainnet.base.org`).
- **Status:** catalog entries are marked `giftable = false` on testnet with an explicit disclosure. Coinbase B20 instruments exist only on Base Mainnet and require KYC and Authorized Participant onboarding for primary mint and redeem.

The catalog exists to prove that the gifting layer is wired to genuine market data, without misrepresenting what a public testnet can settle.

---

## Stockholder Clubs

Clubs are dynamic memberships derived from on-chain holdings rather than static allow-lists.

- A club defines tiers as holding thresholds (for example, `Founder Tier >= 20 sgNVDA`).
- Membership activation verifies the holder's balance live, at the moment of activation.
- If a holder sells below the tier threshold, membership revokes automatically. Holding is the only key.

![Stockholder clubs](./docs/assets/gift-club.svg)

---

## Tech Stack

**Smart contracts**

- Solidity `0.8.24`, compiled with `solc 0.8.24`
- OpenZeppelin Contracts `5.0.2` (ERC-20, SafeERC20, ReentrancyGuard)
- Deployment and E2E harness written in Node.js using `viem`

**Backend**

- NestJS `10` with `@nestjs/platform-express`
- Drizzle ORM over PostgreSQL (`embedded-postgres`)
- Redis with BullMQ for background indexing and reconciliation
- Sign-In with Ethereum (`siwe`), JWT sessions (`jose`), schema validation (`zod`)
- `viem` for all chain reads and settlement verification

**Frontend**

- Next.js `16` (App Router) and React `19`
- Reown AppKit and `viem` for wallet connectivity
- Framer Motion for scroll-linked motion; Outfit and Inter typefaces
- `@phosphor-icons/react` for the icon set

---

## Repository Layout

```
stockgifts/
  apps/
    web/                 Next.js application (landing, dashboard, gifts, clubs, admin)
  backend/               NestJS API, indexer, SIWE auth, Drizzle schema
  contracts/             Solidity sources, artifacts, tests, deployment + proof JSON
  infrastructure/         Local embedded PostgreSQL and Redis launchers
  docs/assets/           Brand and gift visuals used in this README
  .env                   Environment template (see Getting Started)
  package.json           npm workspace root and orchestration scripts
```

| Contract | Responsibility |
|---|---|
| `GiftEscrow` | Non-custodial escrow: create, claim, cancel, refund, expiry |
| `ClubRegistry` | Club creation, tiers, and benefits |
| `MembershipManager` | Live membership activation and revocation from holdings |
| `CampaignManager` | Corporate campaign budgets and gift dispatch |
| `TestStockToken` | ERC-20 testnet share units (`sgNVDA`, `sgAAPL`) |

---

## Getting Started

### Prerequisites

- Node.js 20 or newer
- npm 10 or newer

### Configuration

Create a `.env` file in the repository root. Values below reflect the local development defaults.

```ini
DATABASE_URL=postgres://stockgifts:stockgifts@127.0.0.1:5434/stockgifts
REDIS_URL=redis://127.0.0.1:6379
JWT_SECRET=change-me-in-production
API_PORT=4000
WEB_URL=http://localhost:3000

SETTLEMENT_CHAIN_ID=84532
SETTLEMENT_RPC_URL=https://sepolia.base.org
CATALOG_CHAIN_ID=8453
CATALOG_RPC_URL=https://mainnet.base.org
COINBASE_STOCKS_API=https://api.coinbase.com/v1/tokenized-stocks
CONFIRMATIONS_REQUIRED=5
INDEXER_POLL_MS=12000
ADMIN_ADDRESSES=0x00C363A0C3690Fed9A13bB5b5acd4c32818BDC9E
```

### Install and Run

```bash
# 1. Install workspace dependencies
npm install

# 2. Launch local PostgreSQL (port 5434) and Redis (port 6379)
npm run db
npm run redis

# 3. Apply database migrations
npm run migrate

# 4. Start the API (port 4000) and the web app (port 3000)
npm run api
npm run web
```

Open `http://localhost:3000`. Connect any EIP-1193 or EIP-6963 wallet on Base Sepolia to send, claim, and manage gifts.

The backend serves every route under `/api` (e.g. `http://localhost:4000/api/health`). Locally, Next.js proxies the browser's `/api/*` calls to port 4000; on Vercel the top-level rewrite in `vercel.json` does the same job.

### Deploy on Vercel (Services)

The repository root is a single Vercel project with two services, configured in `vercel.json`:

| Service | Root | Public path |
|---|---|---|
| `web` (Next.js) | `apps/web` | `/*` |
| `backend` (NestJS) | `backend` | `/api/*` |

```bash
npm i -g vercel
vercel link
# Set the environment variables from the Configuration section in the Vercel
# project (DATABASE_URL and JWT_SECRET are required; REDIS_URL is optional —
# background jobs fall back to in-process timers when Redis is unavailable).
vercel deploy --prod
```

Before the first deploy, point `DATABASE_URL` at a hosted PostgreSQL instance (for example Neon or Vercel Postgres) and apply the schema once against it:

```bash
DATABASE_URL='postgres://…' npm run migrate
# Optional: seed the demo issuer + Base Sepolia test tokens so the dashboard
# has assets to gift on a fresh database.
DATABASE_URL='postgres://…' npm run seed
```

The embedded PostgreSQL/Redis launchers and the port-5434 default only apply to local development. The indexer and job timers run inside the backend function, so they are best-effort on serverless and may be throttled between requests.

### Builder Code Attribution (ERC-8021)

Every contract call initiated by StockGifts carries the Base Builder Code `bc_q4tb3kci` as an [ERC-8021](https://docs.base.org/identity/builder-codes) calldata suffix.

- The single source of truth is `packages/builder-attribution` (`@stockgifts/builder-attribution`). It produces the official Schema 0 suffix (`0x62635f71347462336b63690b0080218021802180218021802180218021`) via the reference `ox/erc8021` encoder, and exports `appendDataSuffix()`.
- `apps/web/lib/wallet.tsx` is the only browser send path (`sendTx`). It appends the suffix to every data-bearing contract call, so gifts, claims, transfers, stock purchases/club actions, campaigns and admin actions are all covered. Contract deployments and plain value transfers are left untouched.
- `backend/src/modules/assets.service.ts` appends the suffix to the relayer's `mint` call. The relayer's gas top-up is a value transfer, so it is intentionally not attributed.
- Appending is idempotent: calldata that already ends with the suffix is never double-suffixed.

Verify on BaseScan: open any transaction sent by the app, expand **Input Data** and check that the last 29 bytes end with `62635f71347462336b63690b0080218021802180218021802180218021`; the ABI payload before it still decodes to the original function and arguments. Base's attribution indexers read this suffix offchain — no contract changes are required.

---

## Verification and Tests

| Suite | Command | Result |
|---|---|---|
| Contracts + live chain E2E (`contracts/test/testnet-e2e.mjs`) | `node contracts/test/testnet-e2e.mjs` | 24 / 24 passed |
| API + local chain E2E (`backend/test/api.e2e.mjs`) | `npm run test:api` | passed |
| ERC-8021 attribution (`packages/builder-attribution/test`) | `npm run test:attribution` | 8 / 8 passed |
| Contracts E2E (`contracts/test/e2e.mjs`) | `npm run test:contracts` | passed |
| Browser QA on Base Sepolia (`qa/flows.mjs`) | Playwright | 12 / 12 passed, 0 console errors, 0 page errors |
| Tamper-evident audit chain (`/audit/verify`) | in-app endpoint | `ok: true` (59 entries verified) |

The audit endpoint maintains a SHA-256 hash chain over privileged actions, so any mutation of historical entries is detectable.

---

## Regulatory and Security Disclosures

- **Testnet share units.** `sgNVDA` and `sgAAPL` are ERC-20 contracts deployed on the public Base Sepolia testnet. They carry **no economic value**, confer **no ownership or claim** on any real security, and are **not securities**. They exist solely to exercise escrow, claim, refund, club, and campaign logic on a public network.
- **Read-only real catalog.** Coinbase B20 tokenized equities are displayed read-only and are not giftable through this testnet deployment. Primary issuance and redemption require KYC and Authorized Participant onboarding on Base Mainnet.
- **Non-custodial by construction.** Escrowed funds can move only to the designated recipient, the first holder of a valid claim secret, or back to the sender. No administrative key can redirect escrowed balances.
- **Secrets.** Private keys and environment files are never committed. `contracts/.deployer.json`, `contracts/.testnet-wallets.json`, and all `.env` files are excluded via `.gitignore`.

---

## License

Released under the MIT License. See [LICENSE](./LICENSE) for details.

Deployed and verified on Base Sepolia (`chainId 84532`). Catalog served from Base Mainnet (`chainId 8453`).
