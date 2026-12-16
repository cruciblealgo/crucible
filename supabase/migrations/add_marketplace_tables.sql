-- Verified-Track-Record Strategy Marketplace
-- Phase 3: Quant Desk feature

-- Published strategy listings
CREATE TABLE IF NOT EXISTS marketplace_listings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    publisher_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    strategy_id TEXT NOT NULL,
    strategy_name TEXT NOT NULL,
    description TEXT,
    asset_class TEXT NOT NULL DEFAULT 'EQUITY'
        CHECK (asset_class IN ('EQUITY', 'OPTIONS', 'FUTURES', 'MULTI_ASSET')),
    instruments TEXT[] DEFAULT '{}',
    verified_since DATE,
    total_return_pct NUMERIC,
    cagr_pct NUMERIC,
    sharpe_ratio NUMERIC,
    max_drawdown_pct NUMERIC,
    win_rate_pct NUMERIC,
    avg_trade_duration TEXT,
    total_trades INTEGER DEFAULT 0,
    verification_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED')),
    verification_hash TEXT,
    verification_broker TEXT,
    subscription_type TEXT NOT NULL DEFAULT 'FREE'
        CHECK (subscription_type IN ('FREE', 'PAID', 'PREMIUM')),
    monthly_fee_inr NUMERIC DEFAULT 0,
    current_subscribers INTEGER DEFAULT 0,
    equity_curve_json JSONB DEFAULT '[]',
    tags TEXT[] DEFAULT '{}',
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- User subscriptions to listings
CREATE TABLE IF NOT EXISTS marketplace_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subscriber_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    listing_id UUID NOT NULL REFERENCES marketplace_listings(id) ON DELETE CASCADE,
    copy_mode TEXT NOT NULL DEFAULT 'SIGNALS_ONLY'
        CHECK (copy_mode IN ('SIGNALS_ONLY', 'AUTO_COPY', 'PAPER_COPY')),
    capital_allocated NUMERIC DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    subscribed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(subscriber_id, listing_id)
);

-- Cryptographic trade verification chain
CREATE TABLE IF NOT EXISTS track_record_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    listing_id UUID NOT NULL REFERENCES marketplace_listings(id) ON DELETE CASCADE,
    trade_hash TEXT NOT NULL,
    broker_order_id TEXT,
    symbol TEXT,
    transaction_type TEXT,
    fill_price NUMERIC,
    quantity INTEGER,
    filled_at TIMESTAMPTZ,
    verified BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ratings and reviews
CREATE TABLE IF NOT EXISTS marketplace_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    listing_id UUID NOT NULL REFERENCES marketplace_listings(id) ON DELETE CASCADE,
    reviewer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    review_text TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(listing_id, reviewer_id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_marketplace_listings_publisher ON marketplace_listings(publisher_id);
CREATE INDEX IF NOT EXISTS idx_marketplace_listings_status ON marketplace_listings(verification_status);
CREATE INDEX IF NOT EXISTS idx_marketplace_listings_asset ON marketplace_listings(asset_class);
CREATE INDEX IF NOT EXISTS idx_marketplace_subscriptions_subscriber ON marketplace_subscriptions(subscriber_id);
CREATE INDEX IF NOT EXISTS idx_marketplace_subscriptions_listing ON marketplace_subscriptions(listing_id);
CREATE INDEX IF NOT EXISTS idx_track_verifications_listing ON track_record_verifications(listing_id);
CREATE INDEX IF NOT EXISTS idx_marketplace_reviews_listing ON marketplace_reviews(listing_id);

-- RLS
ALTER TABLE marketplace_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE track_record_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_reviews ENABLE ROW LEVEL SECURITY;

-- Listings: public read, only publisher can modify
CREATE POLICY "Anyone can view active listings"
    ON marketplace_listings FOR SELECT
    USING (is_active = true OR publisher_id = auth.uid());

CREATE POLICY "Publishers manage own listings"
    ON marketplace_listings FOR ALL
    USING (publisher_id = auth.uid());

-- Subscriptions: users manage their own
CREATE POLICY "Users manage own subscriptions"
    ON marketplace_subscriptions FOR ALL
    USING (subscriber_id = auth.uid());

-- Verifications: public read
CREATE POLICY "Anyone can view verifications"
    ON track_record_verifications FOR SELECT
    USING (true);

-- Reviews: public read, users write own
CREATE POLICY "Anyone can read reviews"
    ON marketplace_reviews FOR SELECT
    USING (true);

CREATE POLICY "Users write own reviews"
    ON marketplace_reviews FOR INSERT
    WITH CHECK (reviewer_id = auth.uid());
