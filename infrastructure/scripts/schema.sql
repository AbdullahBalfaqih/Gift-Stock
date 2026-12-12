-- StockGifts relational schema. Source of truth for ownership is the chain/provider;
-- balances here are indexed caches only, never authoritative.

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name TEXT,
  email TEXT,
  role TEXT NOT NULL DEFAULT 'user', -- user | business_admin | club_admin | platform_admin
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  address TEXT NOT NULL,
  chain_id INTEGER NOT NULL DEFAULT 84532,
  label TEXT,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS wallets_address_idx ON wallets(lower(address));

CREATE TABLE IF NOT EXISTS auth_nonces (
  nonce TEXT PRIMARY KEY,
  address TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS organization_members (
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'admin',
  PRIMARY KEY (organization_id, user_id)
);

CREATE TABLE IF NOT EXISTS asset_providers (
  id TEXT PRIMARY KEY, -- 'coinbase-b20' | 'stockgifts-test'
  name TEXT NOT NULL,
  kind TEXT NOT NULL, -- regulated_b20 | test_issuer
  chain_id INTEGER NOT NULL,
  api_url TEXT,
  policy_registry TEXT,
  disclosure TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id TEXT NOT NULL REFERENCES asset_providers(id),
  chain_id INTEGER NOT NULL,
  address TEXT NOT NULL,
  symbol TEXT NOT NULL,
  name TEXT NOT NULL,
  decimals INTEGER NOT NULL,
  isin TEXT,
  icon_url TEXT,
  description TEXT,
  multiplier NUMERIC,
  nav_price NUMERIC,
  nav_updated_at TIMESTAMPTZ,
  total_supply NUMERIC,
  -- transfer rules (disclosed, provider-sourced)
  transferable BOOLEAN NOT NULL DEFAULT true,
  escrowable BOOLEAN NOT NULL DEFAULT true,
  min_transfer_units NUMERIC,
  kyc_required BOOLEAN NOT NULL DEFAULT false,
  policy_restricted BOOLEAN NOT NULL DEFAULT false,
  giftable BOOLEAN NOT NULL DEFAULT false, -- enabled for the gift engine on its settlement chain
  status TEXT NOT NULL DEFAULT 'active',
  synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS assets_chain_address_idx ON assets(chain_id, lower(address));

CREATE TABLE IF NOT EXISTS deployments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chain_id INTEGER NOT NULL,
  contract_type TEXT NOT NULL, -- TestStockToken | GiftEscrow | ClubRegistry | MembershipManager | CampaignManager
  address TEXT NOT NULL,
  deployer TEXT NOT NULL,
  tx_hash TEXT NOT NULL,
  label TEXT,
  meta JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS deployments_chain_address_idx ON deployments(chain_id, lower(address));

CREATE TABLE IF NOT EXISTS gifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id TEXT NOT NULL UNIQUE, -- short id used in claim links
  chain_id INTEGER NOT NULL,
  onchain_id BIGINT, -- gift id in GiftEscrow once funded
  escrow_address TEXT,
  sender_user_id UUID REFERENCES users(id),
  sender_address TEXT NOT NULL,
  recipient_address TEXT, -- null => open claim link (first eligible claimer)
  recipient_email TEXT,
  asset_id UUID REFERENCES assets(id),
  asset_address TEXT NOT NULL,
  amount_units NUMERIC NOT NULL,
  message TEXT,
  message_hash TEXT,
  design TEXT NOT NULL DEFAULT 'classic',
  unlock_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  -- DRAFT -> FUNDING -> FUNDED -> SENT -> CLAIMING -> CLAIMED
  -- FUNDING/FUNDED/SENT -> CANCELLED -> REFUNDING -> REFUNDED
  -- FUNDED/SENT -> EXPIRED -> REFUNDING -> REFUNDED
  -- any on-chain step -> FAILED (with reason)
  claim_secret_hash TEXT, -- hash of the claim-link secret (open gifts)
  fund_tx_hash TEXT,
  claim_tx_hash TEXT,
  refund_tx_hash TEXT,
  failure_reason TEXT,
  campaign_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gifts_sender_idx ON gifts(sender_user_id);
CREATE INDEX IF NOT EXISTS gifts_status_idx ON gifts(status);
CREATE INDEX IF NOT EXISTS gifts_onchain_idx ON gifts(chain_id, escrow_address, onchain_id);

CREATE TABLE IF NOT EXISTS gift_events (
  id BIGSERIAL PRIMARY KEY,
  gift_id UUID NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  tx_hash TEXT,
  block_number BIGINT,
  actor TEXT,
  detail JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gift_events_gift_idx ON gift_events(gift_id);

CREATE TABLE IF NOT EXISTS transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_id UUID REFERENCES gifts(id),
  kind TEXT NOT NULL, -- fund | claim | refund | direct
  adapter TEXT NOT NULL, -- escrow | direct
  chain_id INTEGER NOT NULL,
  asset_address TEXT NOT NULL,
  from_address TEXT NOT NULL,
  to_address TEXT NOT NULL,
  amount_units NUMERIC NOT NULL,
  status TEXT NOT NULL DEFAULT 'PREPARED', -- PREPARED -> SUBMITTED -> CONFIRMING -> SETTLED | FAILED
  tx_hash TEXT,
  block_number BIGINT,
  confirmations INTEGER NOT NULL DEFAULT 0,
  settled_at TIMESTAMPTZ,
  failure_reason TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transfers_gift_idx ON transfers(gift_id);
CREATE INDEX IF NOT EXISTS transfers_status_idx ON transfers(status);

CREATE TABLE IF NOT EXISTS transfer_attempts (
  id BIGSERIAL PRIMARY KEY,
  transfer_id UUID NOT NULL REFERENCES transfers(id) ON DELETE CASCADE,
  tx_hash TEXT,
  status TEXT NOT NULL,
  detail JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS eligibility_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_address TEXT NOT NULL,
  context TEXT NOT NULL, -- send | claim | refund
  gift_id UUID REFERENCES gifts(id),
  asset_address TEXT,
  eligible BOOLEAN NOT NULL,
  reasons JSONB NOT NULL DEFAULT '[]', -- machine-readable codes, no sensitive identity data
  policy_version TEXT NOT NULL DEFAULT 'v1',
  evidence JSONB NOT NULL DEFAULT '{}', -- tx hashes / block numbers, never KYC documents
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS eligibility_subject_idx ON eligibility_checks(lower(subject_address));

CREATE TABLE IF NOT EXISTS clubs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chain_id INTEGER NOT NULL,
  registry_address TEXT NOT NULL,
  onchain_id BIGINT,
  name TEXT NOT NULL,
  description TEXT,
  asset_id UUID REFERENCES assets(id),
  asset_address TEXT NOT NULL,
  admin_address TEXT NOT NULL,
  creator_user_id UUID REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING -> ACTIVE
  create_tx_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS clubs_onchain_idx ON clubs(chain_id, lower(registry_address), onchain_id);

CREATE TABLE IF NOT EXISTS club_tiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  onchain_id BIGINT,
  name TEXT NOT NULL,
  min_balance_units NUMERIC NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS benefits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  tier_id UUID REFERENCES club_tiers(id),
  onchain_id BIGINT,
  name TEXT NOT NULL,
  description TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id),
  address TEXT NOT NULL,
  tier_id UUID REFERENCES club_tiers(id),
  status TEXT NOT NULL DEFAULT 'INACTIVE', -- ACTIVE | INACTIVE (revalidated from chain)
  activated_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  last_checked_block BIGINT,
  last_balance_units NUMERIC, -- indexed cache only; chain is authoritative
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS memberships_club_address_idx ON memberships(club_id, lower(address));

CREATE TABLE IF NOT EXISTS campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  chain_id INTEGER,
  onchain_id BIGINT,
  create_tx_hash TEXT,
  name TEXT NOT NULL,
  asset_id UUID REFERENCES assets(id),
  asset_address TEXT NOT NULL,
  budget_units NUMERIC NOT NULL,
  per_gift_units NUMERIC NOT NULL,
  message TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  escrow_address TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT', -- DRAFT -> READY -> LAUNCHED -> COMPLETED | CANCELLED
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS chain_id INTEGER;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS onchain_id BIGINT;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS create_tx_hash TEXT;

CREATE TABLE IF NOT EXISTS campaign_recipients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  address TEXT,
  email TEXT,
  gift_id UUID REFERENCES gifts(id),
  status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING -> GIFT_CREATED -> CLAIMED | EXPIRED | FAILED
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campaign_recipients_idx ON campaign_recipients(campaign_id);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  address TEXT,
  channel TEXT NOT NULL DEFAULT 'inapp', -- inapp | email
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  data JSONB NOT NULL DEFAULT '{}',
  read_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications(user_id, read_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_user_id UUID,
  actor_address TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  detail JSONB NOT NULL DEFAULT '{}',
  prev_hash TEXT,
  entry_hash TEXT, -- hash chain: tamper-evident append-only log
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS blockchain_events (
  id BIGSERIAL PRIMARY KEY,
  chain_id INTEGER NOT NULL,
  contract_address TEXT NOT NULL,
  contract_type TEXT NOT NULL,
  event_name TEXT NOT NULL,
  tx_hash TEXT NOT NULL,
  log_index INTEGER NOT NULL,
  block_number BIGINT NOT NULL,
  block_hash TEXT NOT NULL,
  args JSONB NOT NULL DEFAULT '{}',
  processed_at TIMESTAMPTZ,
  orphaned BOOLEAN NOT NULL DEFAULT false, -- set on reorg, re-verified by indexer
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS blockchain_events_idx ON blockchain_events(chain_id, tx_hash, log_index);
CREATE INDEX IF NOT EXISTS blockchain_events_block_idx ON blockchain_events(chain_id, block_number);

CREATE TABLE IF NOT EXISTS indexer_state (
  chain_id INTEGER NOT NULL,
  contract_address TEXT NOT NULL,
  last_block BIGINT NOT NULL DEFAULT 0,
  last_block_hash TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (chain_id, contract_address)
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  user_id UUID,
  response JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Tamper-evidence: ordinary UPDATE/DELETE on audit_logs is blocked at the DB level.
CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS audit_logs_no_update ON audit_logs;
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();

-- Gift status guard: CLAIMED requires a claim tx hash; REFUNDED requires a refund tx hash.
CREATE OR REPLACE FUNCTION gifts_status_guard() RETURNS trigger AS $$
BEGIN
  IF NEW.status = 'CLAIMED' AND (NEW.claim_tx_hash IS NULL OR NEW.claim_tx_hash = '') THEN
    RAISE EXCEPTION 'gift cannot be CLAIMED without settlement proof (claim_tx_hash)';
  END IF;
  IF NEW.status = 'REFUNDED' AND (NEW.refund_tx_hash IS NULL OR NEW.refund_tx_hash = '') THEN
    RAISE EXCEPTION 'gift cannot be REFUNDED without settlement proof (refund_tx_hash)';
  END IF;
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS gifts_status_guard_trg ON gifts;
CREATE TRIGGER gifts_status_guard_trg BEFORE UPDATE ON gifts
  FOR EACH ROW EXECUTE FUNCTION gifts_status_guard();

-- ---------------------------------------------------------------------------
-- Per-wallet holdings.
-- The chain is ALWAYS the source of truth; this table is the relational, per-
-- account view of the share-units each wallet actually owns. It links every
-- user (via wallets) to the assets they hold and is refreshed by the portfolio
-- sync endpoint (`GET /me/portfolio` / `POST /me/sync`) and on every faucet mint.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS holdings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  wallet_id UUID REFERENCES wallets(id) ON DELETE SET NULL,
  address TEXT NOT NULL,                 -- owning wallet (denormalised for reads)
  asset_id UUID REFERENCES assets(id) ON DELETE CASCADE,
  chain_id INTEGER NOT NULL,
  asset_address TEXT NOT NULL,
  symbol TEXT NOT NULL,
  units NUMERIC NOT NULL DEFAULT 0,      -- share-units actually held (indexed cache)
  source TEXT NOT NULL DEFAULT 'onchain_sync', -- onchain_sync | faucet | gift_received
  block_number BIGINT,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS holdings_user_asset_idx ON holdings(user_id, chain_id, lower(asset_address));
CREATE INDEX IF NOT EXISTS holdings_address_idx ON holdings(lower(address));

-- First/last visit tracking so a wallet-bound account records when it first joined.
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now();
