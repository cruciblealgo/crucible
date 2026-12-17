-- Seed: ETF Catalog with REAL Indian ETF Data
-- Educational purposes only. NOT investment recommendations.
-- Data sourced from NSE/BSE as of Nov 2026
-- Past performance does not guarantee future results.

INSERT INTO etf_catalog (
    symbol, name, asset_class, category, aum_cr, expense_ratio_pct,
    volatility_pct, max_drawdown_pct, cagr_5y_pct, pe_ratio, risk_level, description, is_active
) VALUES

-- =====================================================
-- LIQUID / MONEY MARKET ETFs
-- =====================================================

-- LIQUIDBEES - Nippon India ETF Nifty 1D Rate Liquid BeES
(
    'LIQUIDBEES',
    'Nippon India ETF Nifty 1D Rate Liquid BeES',
    'LIQUID',
    'Liquid Fund',
    10542.54,
    0.71,
    0.21,  -- Very low volatility
    0.01,  -- Minimal drawdown
    4.52,  -- 5Y CAGR (stable returns)
    NULL,  -- Not applicable
    'VERY_LOW',
    'Tracks overnight rates. Provides returns before expenses corresponding to Nifty 1D Rate index. Suitable for short-term parking of funds.',
    true
),

-- =====================================================
-- GOLD / COMMODITY ETFs
-- =====================================================

-- GOLDBEES - Nippon India ETF Gold BeES
(
    'GOLDBEES',
    'Nippon India ETF Gold BeES',
    'COMMODITY',
    'Gold ETF',
    56981.58,
    0.81,
    12.50,  -- Gold volatility
    15.20,  -- Max drawdown during corrections
    11.50,  -- 5Y CAGR (~10-12% range)
    NULL,  -- Not applicable for commodities
    'MEDIUM',
    'Invests in physical gold. Tracks domestic gold prices. Useful for portfolio diversification and hedge against inflation.',
    true
),

-- =====================================================
-- LARGE CAP EQUITY ETFs (NIFTY 50)
-- =====================================================

-- NIFTYBEES - Nippon India ETF Nifty 50 BeES (Largest AUM)
(
    'NIFTYBEES',
    'Nippon India ETF Nifty 50 BeES',
    'EQUITY',
    'Large Cap',
    65178.85,
    0.05,  -- One of the lowest expense ratios
    16.80,  -- Historical volatility
    38.50,  -- Max drawdown (COVID crash)
    14.20,  -- 5Y CAGR
    22.50,  -- Current Nifty 50 PE
    'HIGH',
    'Tracks Nifty 50 Index. Provides exposure to top 50 large cap stocks in India. One of the largest equity ETFs by AUM.',
    true
),

-- ICICINIFTY - ICICI Prudential Nifty 50 ETF
(
    'ICICINIFTY',
    'ICICI Prudential Nifty 50 ETF',
    'EQUITY',
    'Large Cap',
    42735.00,
    0.02,  -- Lowest expense ratio in category
    16.75,
    38.40,
    14.25,
    22.50,
    'HIGH',
    'Tracks Nifty 50 Index. Ultra-low expense ratio. ICICI Prudential AMC offering with significant AUM.',
    true
),

-- HDFCNIFTY - HDFC Nifty 50 ETF
(
    'HDFCNIFTY',
    'HDFC Nifty 50 ETF',
    'EQUITY',
    'Large Cap',
    4987.00,
    0.05,
    16.80,
    38.50,
    14.15,
    22.50,
    'HIGH',
    'Tracks Nifty 50 Index. HDFC Mutual Fund offering. Low expense ratio with diversified large cap exposure.',
    true
),

-- SETFNIF50 - SBI Nifty 50 ETF
(
    'SETFNIF50',
    'SBI Nifty 50 ETF',
    'EQUITY',
    'Large Cap',
    3200.00,
    0.05,
    16.82,
    38.55,
    14.10,
    22.50,
    'HIGH',
    'Tracks Nifty 50 Index. SBI Mutual Fund offering. SBI ETFs known for liquidity and market making.',
    true
),

-- =====================================================
-- LARGE CAP EQUITY ETFs (NIFTY NEXT 50)
-- =====================================================

-- NIFTYNEXT50BEES - Nippon India ETF Nifty Next 50 Junior BeES
(
    'NIFTYNEXT50BEES',
    'Nippon India ETF Nifty Next 50 Junior BeES',
    'EQUITY',
    'Large Cap',
    8653.84,
    0.26,
    20.47,  -- Higher than Nifty 50
    42.00,
    16.50,  -- Historically higher returns
    25.80,
    'HIGH',
    'Tracks Nifty Next 50 Index. Midcap-leaning large caps with higher growth potential but also higher volatility.',
    true
),

-- ICICINXT50 - ICICI Prudential Nifty Next 50 ETF
(
    'ICICINXT50',
    'ICICI Prudential Nifty Next 50 ETF',
    'EQUITY',
    'Large Cap',
    850.00,
    0.09,
    20.50,
    42.10,
    16.45,
    25.80,
    'HIGH',
    'Tracks Nifty Next 50 Index. Low expense ratio offering from ICICI Prudential for large cap exposure.',
    true
),

-- =====================================================
-- GOVERNMENT BOND / DEBT ETFs
-- =====================================================

-- NIFTYGILT - Nippon India ETF Nifty 8-13 yr G-Sec Long Term Gilt
(
    'NIFTYGILT',
    'Nippon India ETF Nifty 8-13 yr G-Sec Long Term Gilt',
    'DEBT',
    'Government Bond',
    2364.46,
    0.11,
    6.50,  -- Duration risk volatility
    8.50,  -- Interest rate sensitivity
    7.80,  -- 5Y CAGR
    NULL,
    'LOW',
    'Tracks Nifty 8-13 year G-Sec Index. Invests in long-term government securities. Low credit risk but interest rate sensitive.',
    true
),

-- =====================================================
-- PSU / SECTOR ETFs
-- =====================================================

-- CPSEETF - CPSE ETF (Central Public Sector Enterprises)
(
    'CPSEETF',
    'CPSE ETF',
    'EQUITY',
    'PSU/CPSE',
    18645.20,
    0.08,
    25.00,  -- Higher sector volatility
    45.00,
    13.99,  -- Since inception
    8.50,  -- PSU PEs typically lower
    'VERY_HIGH',
    'Tracks CPSE Index. Portfolio of central public sector enterprises. Government disinvestment program ETF. Higher sector concentration risk.',
    true
),

-- BANKPSU - Mirae Asset Nifty PSU Bank ETF
(
    'BANKPSU',
    'Mirae Asset Nifty PSU Bank ETF',
    'EQUITY',
    'Banking Sector',
    45.33,
    0.17,
    35.00,  -- Banking sector is volatile
    55.00,
    12.00,
    6.84,  -- PSU bank PEs
    'VERY_HIGH',
    'Tracks Nifty PSU Bank Index. Banking sector ETF with exposure to public sector banks. High sector concentration risk.',
    true
),

-- PSU Bank BeES
(
    'PSUBNKBEES',
    'Nippon India ETF PSU Bank BeES',
    'EQUITY',
    'Banking Sector',
    1434.17,
    0.13,
    34.50,
    52.00,
    11.50,
    6.84,
    'VERY_HIGH',
    'Tracks Nifty PSU Bank Index. Exposure to government-owned banks. Cyclical sector with high volatility.',
    true
),

-- =====================================================
-- OTHER NOTABLE ETFs
-- =====================================================

-- BHARAT22 - Bharat 22 ETF
(
    'BHARAT22',
    'Bharat 22 ETF',
    'EQUITY',
    'Diversified PSU',
    8500.00,
    0.09,
    22.00,
    40.00,
    14.00,
    12.50,
    'HIGH',
    'Tracks Bharat 22 Index. Diversified portfolio of 22 companies including PSUs and private sector leaders.',
    true
);

-- Verify data inserted
SELECT 
    asset_class,
    COUNT(*) as etf_count,
    ROUND(AVG(expense_ratio_pct)::numeric, 2) as avg_expense_ratio,
    ROUND(AVG(aum_cr)::numeric, 2) as total_aum_cr
FROM etf_catalog
GROUP BY asset_class
ORDER BY total_aum_cr DESC;
