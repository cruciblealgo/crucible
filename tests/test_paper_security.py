import sys
import os
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'services', 'backtest-runner')))

from paper_trading.executor import (
    StrategyExecutor,
    SecurityViolationError
)

MALICIOUS_CASES = [
    ("import os; os.system('rm -rf /')", "System command execution"),
    ("__import__('subprocess').call(['ls'])", "Dangerous subprocess call"),
    ("open('/etc/passwd').read()", "File system access"),
    ("eval('1 + 1')", "Eval function usage"),
    ("lambda: exec('import sys')", "Dynamic code execution")
]

@pytest.mark.parametrize("code,desc", MALICIOUS_CASES)
def test_security_violations(code, desc):
    with pytest.raises(SecurityViolationError):
        StrategyExecutor(code)

# Test valid strategy structure
def test_valid_strategy():
    valid_code = '''
import backtrader as bt
import numpy as np

class CrucibleStrategy(bt.Strategy):
    params = (
        ('fast_ema', 9),
        ('slow_ema', 26)
    )
    
    def __init__(self):
        ema_fast = bt.indicators.EMA(period=self.p.fast_ema)
        ema_slow = bt.indicators.EMA(period=self.p.slow_ema)
        
    def next(self):
        if not self.position:
            if ema_fast[0] > ema_slow[0]:
                self.buy()
        else:
            if ema_fast[0] < ema_slow[0]:
                self.close()
    '''
    # Should not raise exception
    executor = StrategyExecutor(valid_code)
    assert 'CrucibleStrategy' in executor.user_code