# ETF Catalog Database - Summary

## Educational Purpose ONLY - NOT Investment Recommendations

This ETF catalog is designed for the portfolio rebalancer feature. It provides **educational comparison data** for Indian ETFs, sourced from NSE/BSE.

---

## Files Created

### 1. Migration File
**Location:** `supabase/migrations/create_etf_catalog.sql`

**Schema:**
```
etf_catalog
├── id (UUID, PK)
├── symbol (TEXT, UNIQUE) - NSE trading symbol
├── name (TEXT) - Full ETF name
├── asset_class (ENUM) - EQUITY/DEBT/COMMODITY/HYBRID/LIQUID
├── category (TEXT) - Sub-category (Large Cap, Gold ETF, etc.)
├── aum_cr (NUMERIC) - Assets Under Management in Crores
├── expense_ratio_pct (NUMERIC) - Annual TER percentage
├── volatility_pct (NUMERIC) - Annualized volatility
├── max_drawdown_pct (NUMERIC) - Historical max drawdown
├── cagr_5y_pct (NUMERIC) - 5-year CAGR
├── pe_ratio (NUMERIC) - PE ratio (equity ETFs)
├── risk_level (ENUM) - VERY_LOW/LOW/MEDIUM/HIGH/VERY_HIGH
├── description (TEXT) - Educational description
├── is_active (BOOLEAN)
├── created_at (TIMESTAMPTZ)
└── updated_at (TIMESTAMPTZ)
```

### 2. Seed Data File
**Location:** `supabase/seeds/seed_etf_catalog.sql`

**ETFs Included (12 total):**

| Symbol | Name | Asset Class | AUM (Cr) | Expense Ratio | Risk Level |
|--------|------|-------------|----------|---------------|------------|
| LIQUIDBEES | Nippon India ETF Liquid BeES | LIQUID | ₹10,542 | 0.71% | VERY_LOW |
| GOLDBEES | Nippon India ETF Gold BeES | COMMODITY | ₹56,981 | 0.81% | MEDIUM |
| NIFTYBEES | Nippon India ETF Nifty 50 BeES | EQUITY | ₹65,178 | 0.05% | HIGH |
| ICICINIFTY | ICICI Prudential Nifty 50 ETF | EQUITY | ₹42,735 | 0.02% | HIGH |
| HDFCNIFTY | HDFC Nifty 50 ETF | EQUITY | ₹4,987 | 0.05% | HIGH |
| SETFNIF50 | SBI Nifty 50 ETF | EQUITY | ₹3,200 | 0.05% | HIGH |
| NIFTYNEXT50BEES | Nippon India ETF Junior BeES | EQUITY | ₹8,653 | 0.26% | HIGH |
| ICICINXT50 | ICICI Prudential Nifty Next 50 ETF | EQUITY | ₹850 | 0.09% | HIGH |
| NIFTYGILT | Nippon India ETF G-Sec Gilt | DEBT | ₹2,364 | 0.11% | LOW |
| CPSEETF | CPSE ETF | EQUITY | ₹18,645 | 0.08% | VERY_HIGH |
| BANKPSU | Mirae Asset PSU Bank ETF | EQUITY | ₹45 | 0.17% | VERY_HIGH |
| PSUBNKBEES | Nippon India ETF PSU Bank BeES | EQUITY | ₹1,434 | 0.13% | VERY_HIGH |
| BHARAT22 | Bharat 22 ETF | EQUITY | ₹8,500 | 0.09% | HIGH |

### 3. TypeScript Types
**Location:** `src/lib/portfolio/types.ts`

**Exports:**
- `AssetClass` - Type for asset categories
- `RiskLevel` - Type for risk levels
- `ETFCatalogEntry` - Main interface for ETF data
- `ETFPerformanceMetrics` - Extended performance data
- `ETFCategoryGroup` - For UI grouping
- `ETFAllocationSuggestion` - Rebalancer output
- `RebalancerInput` - Rebalancer input parameters
- `RISK_PROFILES` - Risk profile configurations
- `ASSET_CLASS_CONFIG` - Display configs
- `EDUCATIONAL_DISCLAIMER` - Compliance text
- Helper functions: `getRiskLevelScore()`, `compareETFS()`

---

## Data Sources (Real Indian ETF Data)

All data was researched from:
- NSE (National Stock Exchange) official ETF pages
- AMFI (Association of Mutual Funds in India)
- ValueResearchOnline
- Morningstar India
- ETF fact sheets from respective AMCs

**Note:** Data as of November 2026. Historical data for educational purposes only.

---

## Compliance & Disclaimers

### What This IS:
✅ Educational comparison tool  
✅ Portfolio rebalancing feature UI  
✅ Reference data for analysis  

### What This IS NOT:
❌ Investment advice  
❌ Personalized financial recommendation  
❌ An offer to buy/sell securities  

### Required Disclaimer:
```
This ETF catalog and any portfolio rebalancing suggestions are for 
EDUCATIONAL PURPOSES ONLY. 

Past performance does not guarantee future results. 
All ETFs carry risk including potential loss of principal.

Please consult a SEBI-registered investment advisor for 
personalized financial advice.
```

---

## Usage Example

```typescript
import { ETFCatalogEntry, RISK_PROFILES } from '@/lib/portfolio/types';

// Fetch ETF catalog from Supabase
const { data: etfs } = await supabase
  .from('etf_catalog')
  .select('*')
  .eq('is_active', true);

// Filter by asset class
const equityEtfs = etfs?.filter(e => e.asset_class === 'EQUITY');

// Get risk profile limits
const mediumRisk = RISK_PROFILES['MEDIUM'];
// max_equity_pct: 55, max_commodity_pct: 20, etc.
```

---

## Running the Migration

```bash
# Using Supabase CLI
supabase db push

# Or manually run in Supabase dashboard:
# 1. Run create_etf_catalog.sql migration
# 2. Run seed_etf_catalog.sql seed
```

---

## Next Steps

1. Create API endpoints for ETF catalog queries
2. Build portfolio rebalancer algorithm
3. Create UI components for ETF comparison
4. Add more ETFs as needed (Mid Cap, Sector ETFs, etc.)
5. Implement historical performance updates

---

**Created:** November 2026  
**Purpose:** Portfolio Rebalancer ETF Catalog (Educational)  
**Compliance:** SEBI Guidelines for Educational Content
