"""Offline authenticated backtest task ownership regressions."""
from pathlib import Path
import sys
from types import SimpleNamespace

import pytest

RUNNER = Path(__file__).resolve().parents[1] / "services" / "backtest-runner"
sys.path.insert(0, str(RUNNER))
import tasks
from tests.strategy_ir_fixture import make_ir


@pytest.fixture(autouse=True)
def offline_task_environment(monkeypatch):
    monkeypatch.setenv("NODE_ENV", "development")
    monkeypatch.setenv("BACKTEST_DB_WORKER_ENABLED", "true")
    for key in ("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_KEY", "SUPABASE_KEY"):
        monkeypatch.delenv(key, raising=False)


def test_sync_backtest_owner_is_required_and_cross_owner_is_hidden(monkeypatch):
    monkeypatch.setattr(tasks, "_CELERY_AVAILABLE", False)
    monkeypatch.setattr(tasks, "_SYNC_RESULTS", {})

    monkeypatch.setattr(tasks, "_TASK_OWNERS", {})
    with pytest.raises(ValueError, match="authenticated owner"):
        tasks.dispatch_backtest(make_ir())
    assert tasks.get_task_status("missing")["status"] == "NOT_FOUND"
    monkeypatch.setitem(sys.modules, "main", SimpleNamespace(fetch_upstox_data=lambda *args, **kwargs: None))
    import engine
    monkeypatch.setattr(engine, "run_strategy_backtest", lambda *args, **kwargs: {"metrics": {}, "success": True})
    task = tasks.dispatch_backtest(make_ir(), owner_id="owner-a")
    task = tasks.run_database_worker_once(task["task_id"], "owner-a")
    assert tasks.get_task_status(task["task_id"], "owner-a")["status"] == "SUCCESS"
    assert tasks.get_task_status(task["task_id"], "owner-b")["status"] == "NOT_FOUND"
    assert tasks.get_task_status(task["task_id"])["status"] == "NOT_FOUND"
    assert tasks.revoke_task(task["task_id"], "owner-b") is False


def test_celery_dispatch_registers_before_publication_and_binds_manifest(monkeypatch):
    events = []
    monkeypatch.setattr(tasks, "_CELERY_AVAILABLE", True)
    monkeypatch.setattr(tasks, "_register", lambda task_id, owner, manifest, parameters, data_reference, key, metadata=None: events.append(("register", task_id)) or {"task_id": task_id, "status": "PENDING", "engine": manifest["engine"], "ir_hash": manifest["ir_hash"], "attempt_count": 0})
    monkeypatch.setattr(tasks, "run_backtest_task", SimpleNamespace(apply_async=lambda **kwargs: events.append(("publish", kwargs["task_id"]))))
    monkeypatch.setattr(tasks, "_mark_published", lambda *args: None)
    result = tasks.dispatch_backtest(make_ir(), owner_id="verified-owner")
    assert [event[0] for event in events] == ["register", "publish"]
    assert events[0][1] == events[1][1] == result["task_id"]
    assert result["engine"] == "CRUCIBLE_SCALAR_V1"


def test_celery_publication_failure_is_not_an_inline_execution(monkeypatch):
    manifest = tasks.build_execution_manifest(make_ir())
    task_id = "celery-complete"
    monkeypatch.setenv("NODE_ENV", "production")
    monkeypatch.setattr(tasks, "_CELERY_AVAILABLE", True)
    monkeypatch.setattr(tasks, "_supabase_config", lambda: ("https://offline.invalid", "offline-key"))
    monkeypatch.setattr(tasks, "run_backtest_task", SimpleNamespace(apply_async=lambda **kwargs: (_ for _ in ()).throw(ConnectionError("offline"))))
    with pytest.raises(tasks.TaskUnavailableError):
        tasks.dispatch_backtest(make_ir(), owner_id="owner-a")


def test_production_tasks_fail_closed_without_durable_configuration(monkeypatch):
    monkeypatch.setenv("NODE_ENV", "production")
    monkeypatch.setattr(tasks, "_supabase_config", lambda: None)
    with pytest.raises(RuntimeError, match="durable Supabase"):
        tasks._write_owner("task", "owner")


def test_sync_result_and_owner_survive_process_state_loss_without_cross_tenant_reads(monkeypatch):
    rows = []

    monkeypatch.setenv("NEXT_PUBLIC_SUPABASE_URL", "https://offline.invalid")
    monkeypatch.setenv("SUPABASE_KEY", "offline-key")
    monkeypatch.setattr(tasks, "_CELERY_AVAILABLE", False)
    monkeypatch.setattr(tasks, "_SYNC_RESULTS", {})

    monkeypatch.setattr(tasks, "_TASK_OWNERS", {})

    def request(method, **kwargs):
        body = kwargs.get("json")
        params = kwargs.get("params", {})
        if method == "POST":
            row = next((row for row in rows if row["task_id"] == body["task_id"]), None)
            if row is None:
                rows.append(dict(body))
            else:
                row.update(body)
            return []
        if method == "GET":
            matched = [row for row in rows if row["task_id"] == params["task_id"].removeprefix("eq.")]
            if "user_id" in params:
                matched = [row for row in matched if row["user_id"] == params["user_id"].removeprefix("eq.")]
            return matched
        if method == "PATCH":
            row = next((row for row in rows if row["task_id"] == params["task_id"].removeprefix("eq.") and row["user_id"] == params["user_id"].removeprefix("eq.")), None)
            if row is None or ("status" in params and row.get("status") not in {"PENDING", "RETRY", "STARTED"}):
                return []
            if "cancel_requested_at" in params and row.get("cancel_requested_at") is not None:
                return []
            row.update(body)
            return [row]
        raise AssertionError(method)

    monkeypatch.setattr(tasks, "_request", request)
    monkeypatch.setitem(sys.modules, "main", SimpleNamespace(fetch_upstox_data=lambda *args, **kwargs: None))
    import engine
    monkeypatch.setattr(engine, "run_strategy_backtest", lambda *args, **kwargs: {"metrics": {}, "success": True})
    task = tasks.dispatch_backtest(make_ir(), owner_id="owner-a")
    task = tasks.run_database_worker_once(task["task_id"], "owner-a")
    assert tasks.get_task_status(task["task_id"], "owner-a")["status"] == "SUCCESS"
    assert tasks.get_task_status(task["task_id"], "owner-b")["status"] == "NOT_FOUND"
    assert tasks.revoke_task(task["task_id"], "owner-b") is False
