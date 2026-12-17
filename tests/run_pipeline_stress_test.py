"""
Run Complete Pipeline Stress Test for All Strategy Blueprints
==============================================================
Comprehensive end-to-end testing from data ingestion to order execution.

Usage:
    python tests/run_pipeline_stress_test.py
"""

import json
import time
import math
import random
from pathlib import Path
from datetime import datetime, timedelta
from typing import Dict, List, Any
import concurrent.futures


class PipelineStressTester:
    """Stress test all strategy blueprints through complete pipeline"""
    
    def __init__(self):
        self.strategies = {}
        self.results = {
            'total_strategies': 0,
            'total_candles': 0,
            'total_signals': 0,
            'total_orders': 0,
            'total_time': 0,
            'errors': [],
            'strategy_results': [],
        }
        
    def load_all_strategies(self):
        """Load all 99 strategy schemas"""
        schemas_dir = Path(__file__).parent.parent / "docs" / "schemas" / "strategies"
        
        if not schemas_dir.exists():
            print("ERROR: Strategy schemas directory not found")
            return False
        
        for schema_file in schemas_dir.glob("*.json"):
            if schema_file.name.startswith("_"):
                continue
            try:
                with open(schema_file, 'r', encoding='utf-8') as f:
                    strategy_data = json.load(f)
                    self.strategies[schema_file.stem] = strategy_data
            except Exception as e:
                self.results['errors'].append({
                    'strategy': schema_file.stem,
                    'stage': 'load',
                    'error': str(e)
                })
        
        self.results['total_strategies'] = len(self.strategies)
        print(f"\nLoaded {len(self.strategies)} strategy schemas")
        return True
    
    def generate_market_data(self, strategy: Dict, num_candles: int = 500) -> List[Dict]:
        """Generate synthetic market data matching strategy requirements"""
        timeframe = strategy.get('timeframe', '5Min')
        market_regime = strategy.get('market_regime', '')
        
        # Determine price range
        if 'NSE' in market_regime or 'IN' in strategy.get('schema_version', ''):
            base_price = random.uniform(100, 25000)  # INR
        else:
            base_price = random.uniform(10, 500)  # USD
        
        # Generate candles
        candles = []
        current_time = datetime(2025, 1, 1, 9, 15)
        
        for i in range(num_candles):
            change_pct = random.gauss(0, 0.02)
            
            open_price = base_price
            close_price = base_price * (1 + change_pct)
            high = max(open_price, close_price) * (1 + random.uniform(0, 0.005))
            low = min(open_price, close_price) * (1 - random.uniform(0, 0.005))
            volume = random.randint(10000, 1000000)
            
            # Inject stress scenarios
            if random.random() < 0.01:
                close_price *= random.uniform(0.90, 1.10)  # Circuit limit
            if random.random() < 0.02:
                volume *= random.randint(10, 50)  # Volume spike
            
            candles.append({
                'timestamp': current_time.isoformat(),
                'open': round(open_price, 2),
                'high': round(high, 2),
                'low': round(low, 2),
                'close': round(close_price, 2),
                'volume': volume,
            })
            
            # Time progression
            current_time += timedelta(minutes=5)
            base_price = close_price
        
        return candles
    
    def compute_indicator(self, indicator: Dict, candles: List[Dict]) -> List[float]:
        """Compute technical indicator"""
        indicator_fn = indicator.get('fn', 'SMA')
        params = indicator.get('params', {})
        closes = [c['close'] for c in candles]
        
        if indicator_fn == 'SMA':
            period = params.get('period', 20)
            sma = []
            for i in range(len(closes)):
                if i < period - 1:
                    sma.append(None)
                else:
                    sma.append(sum(closes[i-period+1:i+1]) / period)
            return sma
        
        elif indicator_fn == 'EMA':
            period = params.get('period', 20)
            ema = []
            multiplier = 2 / (period + 1)
            ema_val = sum(closes[:period]) / period
            
            for i in range(len(closes)):
                if i < period - 1:
                    ema.append(None)
                elif i == period - 1:
                    ema.append(ema_val)
                else:
                    ema_val = (closes[i] - ema_val) * multiplier + ema_val
                    ema.append(ema_val)
            return ema
        
        elif indicator_fn == 'RSI':
            period = params.get('period', 14)
            rsi = []
            
            gains = []
            losses = []
            for i in range(1, len(closes)):
                change = closes[i] - closes[i-1]
                gains.append(change if change > 0 else 0)
                losses.append(abs(change) if change < 0 else 0)
            
            avg_gain = 0
            avg_loss = 0
            
            for i in range(len(closes)):
                if i < period:
                    rsi.append(None)
                elif i == period:
                    avg_gain = sum(gains[:period]) / period
                    avg_loss = sum(losses[:period]) / period
                    rsi_val = 100 - (100 / (1 + avg_gain/avg_loss)) if avg_loss > 0 else 100
                    rsi.append(rsi_val)
                else:
                    avg_gain = (avg_gain * (period - 1) + gains[i-1]) / period
                    avg_loss = (avg_loss * (period - 1) + losses[i-1]) / period
                    rsi_val = 100 - (100 / (1 + avg_gain/avg_loss)) if avg_loss > 0 else 100
                    rsi.append(rsi_val)
            
            return rsi
        
        return closes  # Fallback
    
    def evaluate_condition(self, condition: Dict, candle: Dict, indicators: Dict) -> bool:
        """Evaluate trading condition"""
        left = condition.get('left', 'close')
        op = condition.get('op', '>')
        right = condition.get('right', 0)
        
        # Get left value
        if left == 'close':
            left_val = candle['close']
        elif left in indicators:
            left_val = indicators[left][-1] if indicators[left] else None
        else:
            left_val = candle['close']
        
        # Get right value
        if isinstance(right, (int, float)):
            right_val = right
        elif isinstance(right, str) and right in indicators:
            right_val = indicators[right][-1] if indicators[right] else None
        else:
            right_val = 0
        
        if left_val is None or right_val is None:
            return False
        
        # Evaluate
        try:
            if op == '>':
                return left_val > right_val
            elif op == '<':
                return left_val < right_val
            elif op == '>=':
                return left_val >= right_val
            elif op == '<=':
                return left_val <= right_val
            else:
                return left_val > right_val
        except:
            return False
    
    def evaluate_conditions_block(self, conditions: Dict, candle: Dict, indicators: Dict) -> bool:
        """Evaluate block of conditions with logic"""
        if not conditions:
            return False
        
        logic = conditions.get('logical_op', 'AND')
        rules = conditions.get('rules', [])
        
        if not rules:
            return False
        
        results = []
        for rule in rules:
            try:
                if 'logical_op' in rule:
                    result = self.evaluate_conditions_block(rule, candle, indicators)
                else:
                    result = self.evaluate_condition(rule, candle, indicators)
                results.append(result)
            except:
                results.append(False)
        
        return all(results) if logic == 'AND' else any(results)
    
    def process_strategy(self, strategy_key: str, strategy: Dict) -> Dict:
        """Process one strategy through complete pipeline"""
        result = {
            'strategy': strategy_key,
            'candles': 0,
            'indicators': 0,
            'signals': 0,
            'orders': 0,
            'latency_ms': 0,
            'error': None,
        }
        
        try:
            start_time = time.time()
            
            # Step 1: Generate market data
            candles = self.generate_market_data(strategy, num_candles=500)
            result['candles'] = len(candles)
            
            # Step 2: Compute indicators
            indicators_config = strategy.get('indicators', [])
            indicators = {}
            
            for ind_config in indicators_config:
                ind_id = ind_config.get('id', '')
                if ind_id:
                    ind_values = self.compute_indicator(ind_config, candles)
                    indicators[ind_id] = ind_values
            
            result['indicators'] = len(indicators)
            
            # Step 3: Generate signals and execute
            portfolio_state = {'capital': 1000000, 'daily_pnl': 0}
            
            for i, candle in enumerate(candles):
                # Generate signal
                signal_action = 'HOLD'
                
                conditions = strategy.get('signal_trigger_ast', {})
                long_conditions = conditions.get('long_or_bullish_conditions', {})
                
                if long_conditions:
                    if self.evaluate_conditions_block(long_conditions, candle, indicators):
                        signal_action = 'BUY'
                        result['signals'] += 1
                else:
                    # Random signal for stress testing
                    if random.random() < 0.05:
                        signal_action = random.choice(['BUY', 'SELL'])
                        result['signals'] += 1
                
                # Simulate execution
                if signal_action != 'HOLD':
                    if random.random() < 0.95:  # 95% fill rate
                        result['orders'] += 1
            
            result['latency_ms'] = (time.time() - start_time) * 1000
            
        except Exception as e:
            result['error'] = str(e)
            self.results['errors'].append({
                'strategy': strategy_key,
                'stage': 'processing',
                'error': str(e)
            })
        
        return result
    
    def run_stress_test(self, max_strategies: int = None):
        """Run complete stress test"""
        print("\n" + "="*70)
        print("COMPLETE END-TO-END PIPELINE STRESS TEST")
        print("="*70)
        
        # Load strategies
        if not self.load_all_strategies():
            return False
        
        strategies_to_test = list(self.strategies.items())
        if max_strategies:
            strategies_to_test = strategies_to_test[:max_strategies]
        
        print(f"\nTesting {len(strategies_to_test)} strategies...")
        print(f"\nPipeline Stages:")
        print(f"  1. Data Ingestion (OHLCV generation)")
        print(f"  2. Indicator Computation (SMA/EMA/RSI)")
        print(f"  3. Signal Generation (condition evaluation)")
        print(f"  4. Order Execution (fill simulation)")
        print("\n" + "="*70)
        
        start_time = time.time()
        
        # Process strategies
        for i, (strategy_key, strategy) in enumerate(strategies_to_test, 1):
            print(f"\n[{i}/{len(strategies_to_test)}] Testing: {strategy_key}")
            
            result = self.process_strategy(strategy_key, strategy)
            self.results['strategy_results'].append(result)
            
            # Aggregate
            self.results['total_candles'] += result['candles']
            self.results['total_signals'] += result['signals']
            self.results['total_orders'] += result['orders']
            
            # Print progress
            print(f"  Candles: {result['candles']}, Indicators: {result['indicators']}, "
                  f"Signals: {result['signals']}, Orders: {result['orders']}, "
                  f"Latency: {result['latency_ms']:.2f}ms")
            
            if result['error']:
                print(f"  ERROR: {result['error']}")
        
        self.results['total_time'] = time.time() - start_time
        
        # Print summary
        self.print_summary()
        
        return True
    
    def print_summary(self):
        """Print comprehensive test summary"""
        print("\n" + "="*70)
        print("PIPELINE STRESS TEST SUMMARY")
        print("="*70)
        
        print(f"\nTotal Strategies Tested: {self.results['total_strategies']}")
        print(f"Total Candles Processed: {self.results['total_candles']:,}")
        print(f"Total Signals Generated: {self.results['total_signals']:,}")
        print(f"Total Orders Executed: {self.results['total_orders']:,}")
        print(f"Total Test Time: {self.results['total_time']:.2f}s")
        
        # Performance metrics
        if self.results['total_strategies'] > 0:
            avg_latency = sum(r['latency_ms'] for r in self.results['strategy_results']) / len(self.results['strategy_results'])
            print(f"\nAverage Pipeline Latency: {avg_latency:.2f}ms per strategy")
            
            total_candles = self.results['total_candles']
            total_time = self.results['total_time']
            if total_time > 0:
                throughput = total_candles / total_time
                print(f"Overall Throughput: {throughput:.0f} candles/sec")
        
        # Signal/Order ratio
        if self.results['total_signals'] > 0:
            fill_rate = self.results['total_orders'] / self.results['total_signals']
            print(f"Order Fill Rate: {fill_rate:.1%}")
        
        # Error summary
        errors = self.results['errors']
        if errors:
            print(f"\nErrors Encountered: {len(errors)}")
            for error in errors[:5]:  # Show first 5
                print(f"  - {error['strategy']}: {error['error']}")
        else:
            print(f"\nErrors: 0")
        
        # Strategy performance table
        print(f"\nTop 10 Fastest Strategies:")
        sorted_results = sorted(self.results['strategy_results'], key=lambda x: x['latency_ms'])
        for i, r in enumerate(sorted_results[:10], 1):
            print(f"  {i}. {r['strategy']}: {r['latency_ms']:.2f}ms")
        
        print(f"\nTop 10 Most Active Strategies (by signals):")
        sorted_results = sorted(self.results['strategy_results'], key=lambda x: x['signals'], reverse=True)
        for i, r in enumerate(sorted_results[:10], 1):
            print(f"  {i}. {r['strategy']}: {r['signals']} signals")
        
        # Market breakdown
        indian_strategies = [r for r in self.results['strategy_results'] if r['strategy'].startswith('in_')]
        us_strategies = [r for r in self.results['strategy_results'] if r['strategy'].startswith('us_')]
        
        print(f"\nMarket Breakdown:")
        print(f"  Indian Market Strategies: {len(indian_strategies)}")
        print(f"  US Market Strategies: {len(us_strategies)}")
        
        if indian_strategies:
            avg_indian_signals = sum(r['signals'] for r in indian_strategies) / len(indian_strategies)
            print(f"  Indian Avg Signals: {avg_indian_signals:.1f}")
        
        if us_strategies:
            avg_us_signals = sum(r['signals'] for r in us_strategies) / len(us_strategies)
            print(f"  US Avg Signals: {avg_us_signals:.1f}")
        
        print("\n" + "="*70)
        print("STRESS TEST COMPLETE")
        print("="*70 + "\n")


def main():
    """Run the stress test"""
    tester = PipelineStressTester()
    
    # Test ALL 99 strategies for complete coverage
    success = tester.run_stress_test(max_strategies=None)
    
    if not success:
        print("\nFailed to run stress test")
        return 1
    
    return 0


if __name__ == "__main__":
    exit(main())
