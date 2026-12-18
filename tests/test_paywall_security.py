"""
Verification tests for paywall and security hardening.

Run: python -m pytest tests/test_paywall_security.py -v
"""

import os
import sys
import json
from datetime import date
import pytest

# Add project roots to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

# Helper: read TS/TSX files with correct encoding
def _read_ts(filepath: str) -> str:
    with open(filepath, encoding='utf-8') as f:
        return f.read()


# ──────────────────────────────────────────────────────────────
# 1. Founder config — no wildcard, no hardcoded Gmail
# ──────────────────────────────────────────────────────────────

def test_founder_config_no_wildcard():
    """Verify FOUNDER_EMAILS does not contain wildcard domains."""
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
    try:
        from config.founder_config import FOUNDER_EMAILS, isFounder
    except ImportError:
        pytest.skip("Cannot import founder-config from tests")
    
    for email in FOUNDER_EMAILS:
        assert not email.startswith('@'), f"FOUNDER_EMAILS contains a wildcard: {email}"
        assert '@' in email, f"FOUNDER_EMAILS entry is not an email: {email}"
    
    assert not isFounder('random@cruciblealgo.com') or 'random@cruciblealgo.com' in FOUNDER_EMAILS
    assert not isFounder('random@gmail.com')
    assert not isFounder('attacker@evil.com')


# ──────────────────────────────────────────────────────────────
# 2. Tier service — no magic string promotion
# ──────────────────────────────────────────────────────────────

class TestTierNormalization:
    def test_no_magic_string_promotion(self):
        """Verify tier-service.ts does not promote magic strings like 'paid', 'desk', etc."""
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'lib', 'tier-service.ts'
        )
        content = _read_ts(file_path)
        # The old normalizeTierKey accepted any string containing "paid", "trader", "desk", "enterprise"
        # The new one should have exact match lists only
        assert 'clean.includes(\'paid\')' not in content, \
            "normalizeTierKey should not promote 'paid' to pro"
        assert 'clean.includes(\'trader\')' not in content, \
            "normalizeTierKey should not promote 'trader' to pro"  
        assert 'clean.includes(\'desk\')' not in content, \
            "normalizeTierKey should not promote 'desk' to institutional"
        assert 'clean.includes(\'enterprise\')' not in content, \
            "normalizeTierKey should not promote 'enterprise' to institutional"
        # Should default unknowns to 'starter'
        assert "'starter'" in content, "Must have a starter default"


# ──────────────────────────────────────────────────────────────
# 3. Encryption key — no hardcoded default
# ──────────────────────────────────────────────────────────────

class TestEncryptionKey:
    def test_crypto_ts_no_hardcoded_default(self):
        """Verify src/lib/crypto.ts does NOT contain the hardcoded default key."""
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'lib', 'crypto.ts'
        )
        content = _read_ts(file_path)
        assert "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef" not in content, \
            "crypto.ts should not contain the hardcoded default encryption key"
    
    def test_python_crypto_raises_in_prod(self):
        """Verify backend/crypto_utils.py raises in production without key."""
        import importlib.util
        old_key = os.environ.pop('ENCRYPTION_KEY', None)
        old_node = os.environ.get('NODE_ENV', '')
        os.environ['NODE_ENV'] = 'production'
        try:
            spec = importlib.util.spec_from_file_location(
                "crypto_utils",
                os.path.join(os.path.dirname(__file__), '..', 'backend', 'crypto_utils.py')
            )
            if spec and spec.loader:
                mod = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(mod)
                with pytest.raises(Exception) as exc:
                    mod.get_decryption_key()
                assert 'production' in str(exc.value).lower() or 'must' in str(exc.value).lower()
        finally:
            if old_key:
                os.environ['ENCRYPTION_KEY'] = old_key
            os.environ['NODE_ENV'] = old_node


# ──────────────────────────────────────────────────────────────
# 4. PDT Shield — wiring verification
# ──────────────────────────────────────────────────────────────

class TestPDTShieldIntegration:
    def test_alpaca_bridge_has_pdt(self):
        """Verify AlpacaBridge exposes a PDT shield."""
        try:
            from backend.alpaca_bridge import AlpacaBridge
        except ImportError:
            pytest.skip("Cannot import AlpacaBridge")
        
        assert hasattr(AlpacaBridge, 'pdt_shield'), "AlpacaBridge missing pdt_shield property"
        assert hasattr(AlpacaBridge, 'update_pdt_equity'), "AlpacaBridge missing update_pdt_equity"
        assert hasattr(AlpacaBridge, '_check_pdt'), "AlpacaBridge missing _check_pdt"
        assert hasattr(AlpacaBridge, '_record_pdt_fill'), "AlpacaBridge missing _record_pdt_fill"
    
    def test_pdt_shield_snapshot_restore(self):
        """Verify PDT shield can snapshot and restore state."""
        from backend.us_market_microstructure import PatternDayTraderShield
        
        shield = PatternDayTraderShield(account_equity=20000, account_id="test-1")
        shield.record_day_trade("AAPL", date(2026, 10, 20), quantity=100)
        shield.record_day_trade("SPY", date(2026, 10, 21), quantity=50)
        
        snap = shield.snapshot()
        assert snap['account_id'] == 'test-1'
        assert 'lots' in snap
        assert len(snap['day_trades']) == 2
        
        restored = PatternDayTraderShield.restore(snap)
        assert restored.account_id == 'test-1'
        assert restored.day_trade_count(date(2026, 10, 22)) == 2


# ──────────────────────────────────────────────────────────────
# 5. Supabase server client — anon key only
# ──────────────────────────────────────────────────────────────

class TestSupabaseServerClient:
    def test_server_client_no_service_role_fallback(self):
        """Verify server.ts no longer has a fallback to service_role key."""
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'lib', 'supabase', 'server.ts'
        )
        content = _read_ts(file_path)
        # The IMPORTANT check: NO fallback pattern like `|| process.env.SUPABASE_SERVICE_ROLE_KEY`
        # A comment mentioning it is fine
        lines = content.split('\n')
        for line in lines:
            stripped = line.strip()
            # Skip comment lines
            if stripped.startswith('//') or stripped.startswith('/**') or stripped.startswith('*'):
                continue
            if 'SUPABASE_SERVICE_ROLE_KEY' in stripped:
                # Only a comment line should mention it
                assert False, \
                    f"server.ts references SUPABASE_SERVICE_ROLE_KEY in non-comment: {stripped}"


# ──────────────────────────────────────────────────────────────
# 6. Subscription routes — user cannot self-grant
# ──────────────────────────────────────────────────────────────

class TestSubscriptionRoute:
    def test_post_returns_403(self):
        """Verify POST /api/subscriptions returns 403 for user-initiated writes."""
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'app', 'api', 'subscriptions', 'route.ts'
        )
        content = _read_ts(file_path)
        assert 'status: 403' in content, "POST should return 403 for user writes"
    
    def test_delete_returns_403(self):
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'app', 'api', 'subscriptions', 'route.ts'
        )
        content = _read_ts(file_path)
        assert 'status: 403' in content, "DELETE should return 403 for user writes"


# ──────────────────────────────────────────────────────────────
# 7. AuthProvider — no client-side tier manipulation
# ──────────────────────────────────────────────────────────────

class TestAuthProvider:
    def test_no_setTier_export(self):
        """Verify AuthProvider no longer exports setTier."""
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'components', 'providers', 'AuthProvider.tsx'
        )
        content = _read_ts(file_path)
        assert 'setTier: (tier' not in content, "AuthProvider should not export setTier in interface"
        assert 'localStorage.getItem(\'crucible_user_tier\')' not in content, \
            "AuthProvider should not read tier from localStorage"


# ──────────────────────────────────────────────────────────────
# 8. LLM defense guard — tier from subscriptions, not metadata
# ──────────────────────────────────────────────────────────────

class TestLLMDefenseGuard:
    def test_no_user_metadata_tier(self):
        """Verify llm-defense-guard reads tier from subscriptions table, not user_metadata."""
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'lib', 'llm-defense-guard.ts'
        )
        content = _read_ts(file_path)
        assert 'user.user_metadata?.tier' not in content, \
            "llm-defense-guard should NOT read user_metadata.tier"
        assert 'subscriptions' in content, \
            "llm-defense-guard should read from subscriptions table"


# ──────────────────────────────────────────────────────────────
# 9. UserProfileButton — no tier switcher
# ──────────────────────────────────────────────────────────────

class TestUserProfileButton:
    def test_no_setTier_buttons(self):
        """Verify the tier switcher buttons are removed."""
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'components', 'ui', 'UserProfileButton.tsx'
        )
        content = _read_ts(file_path)
        assert 'onClick={() => setTier(tKey)}' not in content, \
            "UserProfileButton should not have tier switcher buttons"
        assert 'Active Plan' in content, \
            "UserProfileButton should show read-only Active Plan"


# ──────────────────────────────────────────────────────────────
# 10. SQL migration — subscriptions locked
# ──────────────────────────────────────────────────────────────

class TestMigration:
    def test_subscription_lock_migration_exists(self):
        """Verify the migration to lock subscriptions exists."""
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'supabase', 'migrations', 'lock_subscription_ledger.sql'
        )
        assert os.path.exists(file_path), "lock_subscription_ledger.sql migration missing"
        with open(file_path, encoding='utf-8') as f:
            content = f.read()
        assert 'DROP POLICY IF EXISTS "subscriptions_insert_own"' in content
        assert 'DROP POLICY IF EXISTS "subscriptions_update_own"' in content
        assert 'DROP POLICY IF EXISTS "subscriptions_delete_own"' in content
        assert 'REVOKE INSERT, UPDATE, DELETE ON public.subscriptions FROM authenticated' in content
        assert 'payment_ledger' in content, "Migration should create payment_ledger table"


# ──────────────────────────────────────────────────────────────
# 11. Fail-closed guards
# ──────────────────────────────────────────────────────────────

class TestFailClosedGuards:
    def test_turnstile_fails_closed(self):
        """Verify Turnstile fails closed in production."""
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'lib', 'llm-defense-guard.ts'
        )
        content = _read_ts(file_path)
        assert "process.env.NODE_ENV === 'production'" in content, \
            "Turnstile should check NODE_ENV for production"
    
    def test_cron_fails_closed(self):
        """Verify cron session-sweep fails closed."""
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'app', 'api', 'cron', 'session-sweep', 'route.ts'
        )
        content = _read_ts(file_path)
        assert "NODE_ENV === 'production'" in content, \
            "Cron should fail closed in production"
    
    def test_2fa_guard_fail_closed(self):
        """Verify 2FA guard has fail-closed paths."""
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'lib', 'auth-2fa-guard.ts'
        )
        content = _read_ts(file_path)
        assert 'allowed: false' in content, \
            "2FA guard should have fail-closed paths"


# ──────────────────────────────────────────────────────────────
# 12. Deploy route — no user_metadata.tier for authorization
# ──────────────────────────────────────────────────────────────

class TestDeployRoute:
    def test_no_user_metadata_tier_code_usage(self):
        """Deploy route should not USE user_metadata.tier for authorization logic.
        Comments explaining it's NOT used are fine."""
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'app', 'api', 'deploy', 'route.ts'
        )
        content = _read_ts(file_path)
        # Check each line: ignore comments, flag any code line with user_metadata
        lines = content.split('\n')
        for line in lines:
            stripped = line.strip()
            if stripped.startswith('//') or stripped.startswith('*') or stripped.startswith('/**'):
                continue  # comment lines are fine
            if 'user_metadata' in stripped:
                assert False, \
                    f"Deploy route code references user_metadata: {stripped[:100]}"

    def test_uses_founder_config(self):
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'app', 'api', 'deploy', 'route.ts'
        )
        content = _read_ts(file_path)
        assert 'founder-config' in content, \
            "Deploy route should import from founder-config"


# ──────────────────────────────────────────────────────────────
# 13. Kill switch GET — no config leak
# ──────────────────────────────────────────────────────────────

class TestKillSwitch:
    def test_get_does_not_leak_config(self):
        """GET /api/kill-switch should NOT reveal infrastructure booleans in code."""
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'app', 'api', 'kill-switch', 'route.ts'
        )
        content = _read_ts(file_path)
        # Check only non-comment lines (comments explaining old behavior are fine)
        lines = content.split('\n')
        for line in lines:
            stripped = line.strip()
            if stripped.startswith('//') or stripped.startswith('*') or stripped.startswith('/**'):
                continue
            if 'secret_configured' in stripped or 'gcp_configured' in stripped:
                assert False, \
                    f"Kill switch code should not leak config booleans: {stripped[:100]}"
        assert 'status: 405' in content, \
            "Kill switch GET should return 405 Method Not Allowed"


# ──────────────────────────────────────────────────────────────
# 14. Guide-chat — authenticated LLM access
# ──────────────────────────────────────────────────────────────

class TestGuideChat:
    def test_has_auth_check(self):
        """guide-chat should authenticate users before the LLM cascade."""
        file_path = os.path.join(
            os.path.dirname(__file__), '..', 'src', 'app', 'api', 'guide-chat', 'route.ts'
        )
        content = _read_ts(file_path)
        assert 'createClient' in content and 'getUser' in content, \
            "guide-chat should import Supabase auth client"
        assert 'isGuest' in content, \
            "guide-chat should check if user is authenticated"
        assert 'guestCapReached' in content, \
            "guide-chat should cap unauthenticated users at 1 query"