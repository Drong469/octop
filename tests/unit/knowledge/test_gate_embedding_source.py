"""Capability reporting for bundled vs downloaded embedding models."""

from __future__ import annotations

import sys
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

from octop.infra.agents.providers import onnx_service
from octop.infra.knowledge import gate

MODEL = "BAAI/bge-small-zh-v1.5"
HF_ALIAS = "Qdrant/bge-small-zh-v1.5"


def _write_weights(root: Path, repo: str = HF_ALIAS) -> None:
    snapshot = root / f"models--{repo.replace('/', '--')}" / "snapshots" / "cos-mirror"
    snapshot.mkdir(parents=True)
    (snapshot / "model.onnx").write_bytes(b"onnx")


def _settings(**values: str) -> Any:
    data = {
        "knowledge_embedding_backend": "onnx",
        "knowledge_embedding_model": MODEL,
        **values,
    }
    return data.get


@pytest.fixture()
def roots(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Path, Path]:
    home = tmp_path / "home"
    home.mkdir()
    monkeypatch.setenv("OCTOP_HOME", str(home))
    monkeypatch.delenv("OCTOP_GREEN_ROOT", raising=False)
    monkeypatch.delenv("OCTOP_GREEN_PACKAGES", raising=False)
    user_root = onnx_service.embedding_models_dir()
    bundled = tmp_path / "portable" / "embedding_models"
    return user_root, bundled


def _point_at_green(monkeypatch: pytest.MonkeyPatch, bundled: Path) -> None:
    monkeypatch.setenv("OCTOP_GREEN_ROOT", str(bundled.parent))


def test_capability_reports_bundled_source(
    roots: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    _user_root, bundled = roots
    _point_at_green(monkeypatch, bundled)
    _write_weights(bundled)

    checks = gate.get_capability(_settings())["checks"]

    assert checks["embedding_source"] == "bundled"
    assert checks["failure_reason"] is None


def test_capability_reports_downloaded_source(roots: tuple[Path, Path]) -> None:
    user_root, _bundled = roots
    _write_weights(user_root)

    checks = gate.get_capability(_settings())["checks"]

    assert checks["embedding_source"] == "downloaded"
    assert checks["failure_reason"] is None


def test_capability_reports_missing_without_green_package(roots: tuple[Path, Path]) -> None:
    checks = gate.get_capability(_settings())["checks"]

    assert checks["embedding_source"] == "missing"
    assert checks["failure_reason"] is None


def test_capability_blames_packaging_when_green_models_absent(
    roots: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("OCTOP_GREEN_ROOT", str(tmp_path / "portable"))

    checks = gate.get_capability(_settings())["checks"]

    assert checks["embedding_source"] == "missing"
    assert checks["failure_reason"] == "bundled_missing"


def test_capability_blames_packaging_when_model_not_in_bundle(
    roots: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    _user_root, bundled = roots
    bundled.mkdir(parents=True)
    _point_at_green(monkeypatch, bundled)

    checks = gate.get_capability(_settings())["checks"]

    assert checks["failure_reason"] == "bundled_missing"


def test_capability_reports_unreadable_bundle(
    roots: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    _user_root, bundled = roots
    bundled.mkdir(parents=True)
    _point_at_green(monkeypatch, bundled)
    monkeypatch.setattr(onnx_service, "_dir_readable", lambda _path: False)

    checks = gate.get_capability(_settings())["checks"]

    assert checks["failure_reason"] == "dir_unreadable"


def test_capability_reports_missing_deps(
    roots: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    _user_root, bundled = roots
    _point_at_green(monkeypatch, bundled)
    _write_weights(bundled)
    monkeypatch.setattr(onnx_service, "local_embedding_deps_available", lambda: False)

    checks = gate.get_capability(_settings())["checks"]

    assert checks["failure_reason"] == "deps_missing"


def test_capability_reports_recorded_load_failure(
    roots: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    _user_root, bundled = roots
    _point_at_green(monkeypatch, bundled)
    _write_weights(bundled)
    onnx_service.record_load_error(MODEL, "InvalidProtobuf: broken weights")

    try:
        checks = gate.get_capability(_settings())["checks"]
    finally:
        onnx_service.clear_load_error()

    assert checks["failure_reason"] == "load_failed"


def test_load_failure_is_scoped_to_its_model(
    roots: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    _user_root, bundled = roots
    _point_at_green(monkeypatch, bundled)
    _write_weights(bundled)
    onnx_service.record_load_error("jinaai/jina-embeddings-v2-base-zh", "boom")

    try:
        checks = gate.get_capability(_settings())["checks"]
    finally:
        onnx_service.clear_load_error()

    assert checks["failure_reason"] is None


def test_build_failure_is_recorded_and_cleared(
    roots: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    user_root, _bundled = roots
    _write_weights(user_root)

    class _Boom:
        def __init__(self, **_kwargs: object) -> None:
            raise OSError("onnx runtime missing dll")

    module = ModuleType("fastembed")
    module.TextEmbedding = _Boom  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "fastembed", module)

    with pytest.raises(OSError):
        onnx_service._build_text_embedding(MODEL)
    assert onnx_service.last_load_error(MODEL)

    class _Ok:
        def __init__(self, **_kwargs: object) -> None:
            pass

    module.TextEmbedding = _Ok  # type: ignore[attr-defined]
    onnx_service._build_text_embedding(MODEL)
    assert onnx_service.last_load_error(MODEL) is None


def test_catalog_payload_carries_source(
    roots: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    from octop.api.routers import knowledge_bases as kb_router

    _user_root, bundled = roots
    _point_at_green(monkeypatch, bundled)
    _write_weights(bundled)

    options = kb_router._onnx_options_for_knowledge()

    assert options[0]["source"] == "bundled"
    assert options[0]["downloaded"] is True
