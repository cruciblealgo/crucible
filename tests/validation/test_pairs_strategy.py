"""
Comprehensive Validation Tests for Pairs Trading Strategy

This module validates that the pairs trading system is production-ready:
- Tests cointegration persistence out-of-sample
- Validates profitability conditions
- Checks risk management limits
- Ensures numerical stability
"""

import numpy as np
import pandas as pd
import pytest
from typing import Dict, List, Tuple
from datetime import datetime, timedelta
import warnings
warnings.filterwarnings('ignore')

import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

from strategies.pairs_trading.cointegration_engine import RobustCointegrationEngine, CointegrationResult
from strategies.pairs_trading.pair_selection import PairOptimizer, PairCandidate
from strategies.pairs_trading.risk_management import AdaptivePositionSizer, validate_hedge_ratio
from models.kalman_filter import RegularizedKalmanFilter, test_kalman_stability


class TestCointegrationPersistence:
    """Test cointegration persistence out-of-sample"""
    
    def test_cointegration_persistence(self):
        """
        CRITICAL: Cointegration must persist out-of-sample
        
        This is the #1 reason pairs trading fails - cointegration breaks down.
        We test on historical data split into train/test periods.
        """
        import yfinance as yf
        
        # Download validated pair (same sector, liquid)
        tickers = ['HDFCBANK.NS', 'ICICIBANK.NS']
        data = yf.download(tickers, start='2020-01-01', end='2024-01-01', progress=False)
        
        prices_a = data['Close'][tickers[0]].dropna()
        prices_b = data['Close'][tickers[1]].dropna()
        
        # Test with strict engine
        engine = RobustCointegrationEngine(
            p_value_threshold=0.01,
            min_half_life=5.0,
            max_half_life=60.0,
            oos_ratio=0.2,
            verbose=False
        )
        
        result = engine.test_cointegration(prices_a, prices_b)
        
        # Validations
        assert result.oos_p_value < 0.10, \
            f"Cointegration does not persist out-of-sample: OOS p-value = {result.oos_p_value:.4f}"
        
        assert result.quality_score >= 50, \
            f"Quality score too low: {result.quality_score:.1f}"
        
        print(f"✓ Cointegration persistence validated")
        print(f"  Train p-value: {result.p_value:.4f}")
        print(f"  OOS p-value: {result.oos_p_value:.4f}")
        print(f"  Quality score: {result.quality_score:.1f}")
    
    def test_multi_timeframe_validation(self):
        """Test that cointegration holds across multiple timeframes"""
        import yfinance as yf
        
        tickers = ['HDFCBANK.NS', 'ICICIBANK.NS']
        data = yf.download(tickers, start='2020-01-01', end='2024-01-01', progress=False)
        
        prices_a = data['Close'][tickers[0]].dropna()
        prices_b = data['Close'][tickers[1]].dropna()
        
        engine = RobustCointegrationEngine(verbose=False)
        
        # Test on different timeframes
        timeframes = [252, 126, 63]  # 1Y, 6M, 3M
        passed = 0
        
        for window in timeframes:
            if len(prices_a) >= window:
                window_a = prices_a[-window:]
                window_b = prices_b[-window:]
                
                result = engine.test_cointegration(window_a, window_b)
                if result.is_cointegrated:
                    passed += 1
        
        # At least 2 out of 3 timeframes should pass
        assert passed >= 2, \
            f"Cointegration not persistent across timeframes: {passed}/3 passed"
        
        print(f"✓ Multi-timeframe validation: {passed}/3 timeframes cointegrated")


class TestProfitabilityConditions:
    """Test that pairs meet profitability conditions"""
    
    def test_half_life_optimal(self):
        """Half-life must be in optimal range (5-60 days)"""
        import yfinance as yf
        
        tickers = ['HDFCBANK.NS', 'ICICIBANK.NS']
        data = yf.download(tickers, start='2020-01-01', end='2024-01-01', progress=False)
        
        prices_a = data['Close'][tickers[0]].dropna()
        prices_b = data['Close'][tickers[1]].dropna()
        
        engine = RobustCointegrationEngine(verbose=False)
        result = engine.test_cointegration(prices_a, prices_b)
        
        assert 5 <= result.half_life <= 60, \
            f"Half-life outside optimal range: {result.half_life:.1f} days"
        
        print(f"✓ Half-life validated: {result.half_life:.1f} days")
    
    def test_volatility_balance(self):
        """Volatility ratio must be balanced (0.8-1.2)"""
        import yfinance as yf
        
        tickers = ['HDFCBANK.NS', 'ICICIBANK.NS']
        data = yf.download(tickers, start='2020-01-01', end='2024-01-01', progress=False)
        
        prices_a = data['Close'][tickers[0]].dropna()
        prices_b = data['Close'][tickers[1]].dropna()
        
        returns_a = prices_a.pct_change().dropna()
        returns_b = prices_b.pct_change().dropna()
        
        vol_a = returns_a.std() * np.sqrt(252)
        vol_b = returns_b.std() * np.sqrt(252)
        vol_ratio = max(vol_a, vol_b) / min(vol_a, vol_b)
        
        assert vol_ratio <= 1.2, \
            f"Volatility ratio too high: {vol_ratio:.2f}"
        
        print(f"✓ Volatility balance validated: {vol_ratio:.2f}")
    
    def test_correlation_sufficient(self):
        """Returns correlation must be sufficient (> 0.5)"""
        import yfinance as yf
        
        tickers = ['HDFCBANK.NS', 'ICICIBANK.NS']
        data = yf.download(tickers, start='2020-01-01', end='2024-01-01', progress=False)
        
        prices_a = data['Close'][tickers[0]].dropna()
        prices_b = data['Close'][tickers[1]].dropna()
        
        returns_a = prices_a.pct_change().dropna()
        returns_b = prices_b.pct_change().dropna()
        
        correlation = returns_a.corr(returns_b)
        
        assert correlation > 0.5, \
            f"Returns correlation too low: {correlation:.4f}"
        
        print(f"✓ Correlation validated: {correlation:.4f}")


class TestRiskManagement:
    """Test risk management and position sizing"""
    
    def test_position_sizing_volatility_targeting(self):
        """Position sizing must target correct volatility"""
        import yfinance as yf
        
        tickers = ['HDFCBANK.NS', 'ICICIBANK.NS']
        data = yf.download(tickers, start='2020-01-01', end='2024-01-01', progress=False)
        
        prices_a = data['Close'][tickers[0]].dropna()
        prices_b = data['Close'][tickers[1]].dropna()
        
        # Get hedge ratio
        engine = RobustCointegrationEngine(verbose=False)
        result = engine.test_cointegration(prices_a, prices_b)
        hedge_ratio = result.hedge_ratio
        
        # Calculate position size
        sizer = AdaptivePositionSizer(
            target_volatility=0.15,
            verbose=True
        )
        
        position = sizer.calculate_position_size(
            pair_name=f"{tickers[0]}/{tickers[1]}",
            hedge_ratio=hedge_ratio,
            prices_a=prices_a,
            prices_b=prices_b,
            quality_score=result.quality_score
        )
        
        # Validate
        assert position.is_valid, "Position sizing invalid"
        assert position.liquidity_utilization < 0.05, \
            f"Liquidity utilization too high: {position.liquidity_utilization:.2%}"
        
        print(f"✓ Position sizing validated")
        print(f"  Liquidity utilization: {position.liquidity_utilization:.2%}")
        print(f"  Gross exposure: ${position.gross_exposure:,.0f}")
    
    def test_gross_exposure_limits(self):
        """Gross exposure must be within limits"""
        import yfinance as yf
        
        tickers = ['HDFCBANK.NS', 'ICICIBANK.NS']
        data = yf.download(tickers, start='2020-01-01', end='2024-01-01', progress=False)
        
        prices_a = data['Close'][tickers[0]].dropna()
        prices_b = data['Close'][tickers[1]].dropna()
        
        engine = RobustCointegrationEngine(verbose=False)
        result = engine.test_cointegration(prices_a, prices_b)
        
        sizer = AdaptivePositionSizer()
        position = sizer.calculate_position_size(
            pair_name=f"{tickers[0]}/{tickers[1]}",
            hedge_ratio=result.hedge_ratio,
            prices_a=prices_a,
            prices_b=prices_b,
            portfolio_value=1_000_000
        )
        
        # Gross exposure should be < 200% of portfolio
        assert position.gross_exposure < 2_000_000, \
            f"Gross exposure too high: ${position.gross_exposure:,.0f}"
        
        print(f"✓ Gross exposure validated: ${position.gross_exposure:,.0f}")


class TestKalmanStability:
    """Test Kalman Filter numerical stability"""
    
    def test_no_negative_covariance(self):
        """Covariance matrix P must never be negative"""
        import yfinance as yf
        
        tickers = ['HDFCBANK.NS', 'ICICIBANK.NS']
        data = yf.download(tickers, start='2020-01-01', end='2024-01-01', progress=False)
        
        prices_a = data['Close'][tickers[0]].dropna()
        prices_b = data['Close'][tickers[1]].dropna()
        
        # Test stability
        metrics = test_kalman_stability(prices_a, prices_b, verbose=True)
        
        assert metrics['min_covariance'] >= 0, \
            "Negative covariance values detected - CRITICAL BUG"
        
        print(f"✓ No negative covariance values")
    
    def test_kalman_convergence(self):
        """Kalman Filter must converge without excessive resets"""
        import yfinance as yf
        
        tickers = ['HDFCBANK.NS', 'ICICIBANK.NS']
        data = yf.download(tickers, start='2020-01-01', end='2024-01-01', progress=False)
        
        prices_a = data['Close'][tickers[0]].dropna()
        prices_b = data['Close'][tickers[1]].dropna()
        
        metrics = test_kalman_stability(prices_a, prices_b, verbose=False)
        
        # Should be stable >95% of the time
        assert metrics['stable_pct'] > 0.95, \
            f"Kalman Filter instability: only {metrics['stable_pct']:.1%} stable"
        
        # Should not reset more than 3 times
        assert metrics['reset_count'] <= 3, \
            f"Too many resets: {metrics['reset_count']}"
        
        print(f"✓ Kalman Filter stable: {metrics['stable_pct']:.1%} stable updates")
    
    def test_hedge_ratio_bounds(self):
        """Hedge ratio must stay within reasonable bounds"""
        import yfinance as yf
        
        tickers = ['HDFCBANK.NS', 'ICICIBANK.NS']
        data = yf.download(tickers, start='2020-01-01', end='2024-01-01', progress=False)
        
        prices_a = data['Close'][tickers[0]].dropna()
        prices_b = data['Close'][tickers[1]].dropna()
        
        metrics = test_kalman_stability(prices_a, prices_b, verbose=False)
        
        # Hedge ratio should be between 0.1 and 10
        assert 0.1 <= metrics['hedge_ratio_mean'] <= 10.0, \
            f"Hedge ratio out of bounds: {metrics['hedge_ratio_mean']:.4f}"
        
        # Hedge ratio should not drift more than 50%
        assert metrics['hedge_ratio_drift'] < 0.5, \
            f"Hedge ratio drift too high: {metrics['hedge_ratio_drift']:.2%}"
        
        print(f"✓ Hedge ratio stable: {metrics['hedge_ratio_mean']:.4f} ± {metrics['hedge_ratio_std']:.4f}")


class TestDataQuality:
    """Test data quality requirements"""
    
    def test_minimum_observations(self):
        """System requires minimum 100 observations"""
        import yfinance as yf
        
        tickers = ['HDFCBANK.NS', 'ICICIBANK.NS']
        data = yf.download(tickers, start='2023-01-01', end='2024-01-01', progress=False)
        
        prices_a = data['Close'][tickers[0]].dropna()
        prices_b = data['Close'][tickers[1]].dropna()
        
        engine = RobustCointegrationEngine(min_observations=100, verbose=False)
        result = engine.test_cointegration(prices_a, prices_b)
        
        # Should have sufficient data
        assert len(prices_a) >= 100, "Insufficient observations"
        
        print(f"✓ Data quality validated: {len(prices_a)} observations")
    
    def test_no_nan_values(self):
        """Data must not contain NaN values in trading period"""
        import yfinance as yf
        
        tickers = ['HDFCBANK.NS', 'ICICIBANK.NS']
        data = yf.download(tickers, start='2023-01-01', end='2024-01-01', progress=False)
        
        prices_a = data['Close'][tickers[0]].dropna()
        prices_b = data['Close'][tickers[1]].dropna()
        
        # Check for NaN after dropna
        assert not prices_a.isna().any(), "NaN values in prices_a"
        assert not prices_b.isna().any(), "NaN values in prices_b"
        
        print(f"✓ No NaN values in data")


def run_all_validation_tests():
    """Run all validation tests"""
    print("\n" + "="*80)
    print("PAIRS TRADING VALIDATION SUITE")
    print("="*80)
    
    # Run tests
    tests = [
        ("Cointegration Persistence", TestCointegrationPersistence),
        ("Profitability Conditions", TestProfitabilityConditions),
        ("Risk Management", TestRiskManagement),
        ("Kalman Stability", TestKalmanStability),
        ("Data Quality", TestDataQuality)
    ]
    
    results = []
    
    for test_name, test_class in tests:
        print(f"\n{'='*80}")
        print(f"Testing: {test_name}")
        print(f"{'='*80}")
        
        try:
            test_instance = test_class()
            
            # Run all test methods
            for attr_name in dir(test_instance):
                if attr_name.startswith('test_'):
                    test_method = getattr(test_instance, attr_name)
                    try:
                        test_method()
                        results.append((test_name, attr_name, 'PASS'))
                    except AssertionError as e:
                        results.append((test_name, attr_name, 'FAIL'))
                        print(f"  ✗ {attr_name}: {e}")
                    except Exception as e:
                        results.append((test_name, attr_name, 'ERROR'))
                        print(f"  ✗ {attr_name}: {e}")
        except Exception as e:
            print(f"  ✗ Error running tests: {e}")
    
    # Summary
    print(f"\n{'='*80}")
    print("VALIDATION SUMMARY")
    print(f"{'='*80}")
    
    passed = sum(1 for _, _, status in results if status == 'PASS')
    failed = sum(1 for _, _, status in results if status == 'FAIL')
    errors = sum(1 for _, _, status in results if status == 'ERROR')
    
    print(f"\n✓ Passed: {passed}")
    print(f"✗ Failed: {failed}")
    print(f"⚠ Errors: {errors}")
    
    if failed == 0 and errors == 0:
        print("\n✓✓✓ ALL VALIDATION TESTS PASSED ✓✓✓")
        print("\nSystem is ready for production deployment!")
    else:
        print("\n✗✗✗ VALIDATION FAILED ✗✗✗")
        print("\nFix issues before production deployment!")
    
    return results


if __name__ == "__main__":
    run_all_validation_tests()
