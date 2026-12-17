-- Multi-User / Team Infrastructure
-- Phase 3: Quant Desk feature

-- Organizations
CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    plan TEXT NOT NULL DEFAULT 'INSTITUTIONAL'
        CHECK (plan IN ('INSTITUTIONAL', 'FAMILY_OFFICE', 'PROP_DESK')),
    max_members INTEGER NOT NULL DEFAULT 10,
    logo_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Organization membership with RBAC
CREATE TABLE IF NOT EXISTS organization_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'VIEWER'
        CHECK (role IN ('OWNER', 'SENIOR_TRADER', 'TRADER', 'ANALYST', 'VIEWER')),
    permissions JSONB DEFAULT '{}',
    invited_by UUID REFERENCES auth.users(id),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(org_id, user_id)
);

-- Strategy review/approval workflow
CREATE TABLE IF NOT EXISTS strategy_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    strategy_id TEXT NOT NULL,
    strategy_name TEXT,
    submitted_by UUID NOT NULL REFERENCES auth.users(id),
    reviewer_id UUID REFERENCES auth.users(id),
    status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED')),
    action_requested TEXT NOT NULL DEFAULT 'DEPLOY_LIVE'
        CHECK (action_requested IN ('DEPLOY_LIVE', 'INCREASE_CAPITAL', 'CHANGE_PARAMS', 'KILL')),
    notes TEXT,
    review_notes TEXT,
    capital_requested NUMERIC,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at TIMESTAMPTZ
);

-- Team activity log
CREATE TABLE IF NOT EXISTS team_activity_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id),
    action TEXT NOT NULL,
    entity_type TEXT,
    entity_id TEXT,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_organizations_owner ON organizations(owner_id);
CREATE INDEX IF NOT EXISTS idx_organizations_slug ON organizations(slug);
CREATE INDEX IF NOT EXISTS idx_org_members_org ON organization_members(org_id);
CREATE INDEX IF NOT EXISTS idx_org_members_user ON organization_members(user_id);
CREATE INDEX IF NOT EXISTS idx_strategy_reviews_org ON strategy_reviews(org_id);
CREATE INDEX IF NOT EXISTS idx_strategy_reviews_status ON strategy_reviews(status);
CREATE INDEX IF NOT EXISTS idx_team_activity_org ON team_activity_log(org_id);
CREATE INDEX IF NOT EXISTS idx_team_activity_created ON team_activity_log(created_at DESC);

-- RLS
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE strategy_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_activity_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Org members can view their organization"
    ON organizations FOR SELECT
    USING (id IN (SELECT org_id FROM organization_members WHERE user_id = auth.uid()));

CREATE POLICY "Only owner can modify organization"
    ON organizations FOR UPDATE
    USING (owner_id = auth.uid());

CREATE POLICY "Members can view their org membership"
    ON organization_members FOR SELECT
    USING (org_id IN (SELECT org_id FROM organization_members WHERE user_id = auth.uid()));

CREATE POLICY "Only owner can manage members"
    ON organization_members FOR ALL
    USING (org_id IN (SELECT id FROM organizations WHERE owner_id = auth.uid()));

CREATE POLICY "Org members can view reviews"
    ON strategy_reviews FOR SELECT
    USING (org_id IN (SELECT org_id FROM organization_members WHERE user_id = auth.uid()));

CREATE POLICY "Members can submit reviews"
    ON strategy_reviews FOR INSERT
    WITH CHECK (org_id IN (SELECT org_id FROM organization_members WHERE user_id = auth.uid()));

CREATE POLICY "Org members can view activity"
    ON team_activity_log FOR SELECT
    USING (org_id IN (SELECT org_id FROM organization_members WHERE user_id = auth.uid()));
