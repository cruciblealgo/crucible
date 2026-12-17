"""Offline StrategyMasterSchema fixture shared by execution regression suites."""


def make_ir(**overrides):
    value = {
        "meta": {"name": "Offline IR strategy", "version": "1.0.0", "archetype": "EQUITY_INTRADAY_RSI"},
        "market": {"exchange": "NSE", "asset_class": "EQUITY", "symbols": ["TEST"]},
        "timeframe": {
            "candle_interval": "15m",
            "entry_window": {"start_time": "09:15", "end_time": "15:00"},
            "mandatory_square_off": "15:15",
        },
        "entry_conditions": [{
            "logic": "AND",
            "conditions": [{
                "indicator": "PRICE", "params": {}, "field": "value",
                "operator": "GREATER_THAN", "compare_to": 0,
            }],
        }],
        "exit_conditions": [],
        "execution_legs": [{"leg_id": "L1", "instrument_type": "EQUITY", "action": "BUY", "order_type": "MARKET"}],
        "risk_management": {
            "target_profit": {"mode": "PERCENTAGE", "value": 2.0},
            "stop_loss": {"mode": "PERCENTAGE", "value": 1.0},
            "position_sizing": "FIXED_QTY",
            "position_size_value": 2,
        },
    }
    for key, override in overrides.items():
        if isinstance(override, dict) and isinstance(value.get(key), dict):
            value[key].update(override)
        else:
            value[key] = override
    return value
