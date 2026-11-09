"""Bundled ONNX embedding models shipped inside the green package.

Lookup order: user cache (``~/.octop/embedding_models``) first, bundled root
(``<green>/embedding_models``) second. Writes only ever touch the user cache.
"""

from __future__ import annotations

import logging
import sys
from collections.abc import Iterator
from pathlib import Path
from types import ModuleType

import pytest

from octop.infra.agents.providers import onnx_service

MODEL = "BAAI/bge-small-zh-v1.5"
# fastembed stores the ONNX mirror under the Qdrant repo id, not the public one.
HF_ALIAS = "Qdrant/bge-small-zh-v1.5"


def _write_weights(root: Path, repo: str = HF_ALIAS) -> Path:
    repo_dir = root / f"models--{repo.replace('/', '--')}"
    snapshot = repo_dir / "snapshots" / "cos-mirror"
    snapshot.mkdir(parents=True)
    (snapshot / "model.onnx").write_bytes(b"onnx")
    refs = repo_dir / "refs"
    refs.mkdir()
    (refs / "main").write_text("cos-mirror", encoding="utf-8")
    return snapshot


class _Env:
    def __init__(self, home: Path, user_root: Path, bundled: Path) -> None:
        self.home = home
        self.user_root = user_root
        self.bundled = bundled

    @property
    def green_root(self) -> Path:
        return self.bundled.parent


@pytest.fixture(autouse=True)
def _reset_log_state() -> Iterator[None]:
    onnx_service._LOG_STATE.clear()
    yield
    onnx_service._LOG_STATE.clear()


@pytest.fixture()
def env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> _Env:
    home = tmp_path / "home"
    home.mkdir()
    monkeypatch.setenv("OCTOP_HOME", str(home))
    monkeypatch.delenv("OCTOP_GREEN_ROOT", raising=False)
    monkeypatch.delenv("OCTOP_GREEN_PACKAGES", raising=False)
    user_root = onnx_service.embedding_models_dir()
    bundled = tmp_path / "portable" / "embedding_models"
    bundled.mkdir(parents=True)
    return _Env(home, user_root, bundled)


def _point_at_green(monkeypatch: pytest.MonkeyPatch, e: _Env) -> None:
    monkeypatch.setenv("OCTOP_GREEN_ROOT", str(e.green_root))


def test_bundled_dir_is_none_outside_green_package(env: _Env) -> None:
    assert onnx_service.bundled_embedding_models_dir() is None


def test_bundled_dir_reads_green_root(env: _Env, monkeypatch: pytest.MonkeyPatch) -> None:
    _point_at_green(monkeypatch, env)
    assert onnx_service.bundled_embedding_models_dir() == env.bundled


def test_bundled_dir_falls_back_to_green_packages_parent(
    env: _Env, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OCTOP_GREEN_PACKAGES", str(env.green_root / "packages"))
    assert onnx_service.bundled_embedding_models_dir() == env.bundled


def test_bundled_dir_is_none_when_green_root_has_no_models(
    env: _Env, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("OCTOP_GREEN_ROOT", str(tmp_path / "elsewhere"))
    assert onnx_service.bundled_embedding_models_dir() is None


def test_model_location_prefers_user_cache(env: _Env, monkeypatch: pytest.MonkeyPatch) -> None:
    _point_at_green(monkeypatch, env)
    _write_weights(env.user_root)
    _write_weights(env.bundled)

    location = onnx_service.model_location(MODEL)

    assert location is not None
    assert location.source == "downloaded"
    assert location.root == env.user_root


def test_model_location_falls_back_to_bundled(env: _Env, monkeypatch: pytest.MonkeyPatch) -> None:
    _point_at_green(monkeypatch, env)
    _write_weights(env.bundled)

    location = onnx_service.model_location(MODEL)

    assert location is not None
    assert location.source == "bundled"
    assert location.root == env.bundled


def test_model_location_ignores_partial_download(
    env: _Env, monkeypatch: pytest.MonkeyPatch
) -> None:
    _point_at_green(monkeypatch, env)
    partial = env.user_root / f"models--{HF_ALIAS.replace('/', '--')}" / "snapshots" / "cos-mirror"
    partial.mkdir(parents=True)
    (partial / "model.onnx.part").write_bytes(b"onnx")

    assert onnx_service.model_location(MODEL) is None


def test_model_location_is_none_without_weights(env: _Env, monkeypatch: pytest.MonkeyPatch) -> None:
    _point_at_green(monkeypatch, env)
    assert onnx_service.model_location(MODEL) is None


def test_is_model_downloaded_reads_bundled(env: _Env, monkeypatch: pytest.MonkeyPatch) -> None:
    _point_at_green(monkeypatch, env)
    assert onnx_service.is_model_downloaded(MODEL) is False

    _write_weights(env.bundled)

    assert onnx_service.is_model_downloaded(MODEL) is True


def test_list_downloaded_models_includes_bundled(
    env: _Env, monkeypatch: pytest.MonkeyPatch
) -> None:
    _point_at_green(monkeypatch, env)
    _write_weights(env.bundled)

    assert MODEL in onnx_service.list_downloaded_models()


def test_delete_leaves_bundled_weights_intact(env: _Env, monkeypatch: pytest.MonkeyPatch) -> None:
    _point_at_green(monkeypatch, env)
    snapshot = _write_weights(env.bundled)

    assert onnx_service.delete_downloaded_model(MODEL) is False
    assert (snapshot / "model.onnx").is_file()


class _FakeTextEmbedding:
    calls: list[dict[str, object]] = []

    def __init__(self, model_name: str, cache_dir: str, **kwargs: object) -> None:
        _FakeTextEmbedding.calls.append(
            {"model_name": model_name, "cache_dir": cache_dir, **kwargs}
        )

    def embed(self, texts: list[str]) -> list[list[float]]:
        return [[0.1, 0.2] for _ in texts]


@pytest.fixture()
def fake_fastembed(monkeypatch: pytest.MonkeyPatch) -> None:
    _FakeTextEmbedding.calls.clear()
    module = ModuleType("fastembed")
    module.TextEmbedding = _FakeTextEmbedding  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "fastembed", module)


def test_build_text_embedding_loads_bundled_offline(
    env: _Env, monkeypatch: pytest.MonkeyPatch, fake_fastembed: None
) -> None:
    _point_at_green(monkeypatch, env)
    _write_weights(env.bundled)

    onnx_service._build_text_embedding(MODEL)

    call = _FakeTextEmbedding.calls[-1]
    assert call["cache_dir"] == str(env.bundled)
    assert call["local_files_only"] is True


def test_build_text_embedding_keeps_network_for_user_model(
    env: _Env, monkeypatch: pytest.MonkeyPatch, fake_fastembed: None
) -> None:
    _write_weights(env.user_root)

    onnx_service._build_text_embedding(MODEL)

    call = _FakeTextEmbedding.calls[-1]
    assert call["cache_dir"] == str(env.user_root)
    assert not call.get("local_files_only")


def test_build_text_embedding_rejects_missing_model(
    env: _Env, monkeypatch: pytest.MonkeyPatch, fake_fastembed: None
) -> None:
    with pytest.raises(RuntimeError):
        onnx_service._build_text_embedding(MODEL)


def test_build_text_embedding_never_rewrites_bundled_refs(
    env: _Env, monkeypatch: pytest.MonkeyPatch, fake_fastembed: None
) -> None:
    healed: list[Path] = []
    monkeypatch.setattr(onnx_service, "heal_hf_cache_refs", healed.append)
    _point_at_green(monkeypatch, env)
    _write_weights(env.bundled)

    onnx_service._build_text_embedding(MODEL)

    assert healed == []

    _write_weights(env.user_root)
    onnx_service._build_text_embedding(MODEL)

    assert healed == [env.user_root]


def test_bundled_load_is_logged_once(
    env: _Env,
    monkeypatch: pytest.MonkeyPatch,
    fake_fastembed: None,
    caplog: pytest.LogCaptureFixture,
) -> None:
    _point_at_green(monkeypatch, env)
    _write_weights(env.bundled)
    caplog.set_level(logging.INFO, logger="octop.infra.agents.providers.onnx_service")

    onnx_service._build_text_embedding(MODEL)
    onnx_service._build_text_embedding(MODEL)

    records = [r for r in caplog.records if "loads from" in r.getMessage()]
    assert len(records) == 1
    assert "bundled" in records[0].getMessage()


def test_has_user_cache_copy_ignores_bundled(env: _Env, monkeypatch: pytest.MonkeyPatch) -> None:
    _point_at_green(monkeypatch, env)
    _write_weights(env.bundled)

    assert onnx_service.has_user_cache_copy(MODEL) is False

    _write_weights(env.user_root)

    assert onnx_service.has_user_cache_copy(MODEL) is True


def test_status_payload_lists_usable_models(env: _Env, monkeypatch: pytest.MonkeyPatch) -> None:
    """``local_models`` answers "can this model be used", so bundled weights count.

    The model editor keys its download badge and enable switch off this field;
    excluding the bundled copy made the shipped model look undownloaded.
    """
    from octop.infra.agents.providers.onnx_service import OnnxDownloadState

    state = OnnxDownloadState()
    _point_at_green(monkeypatch, env)
    _write_weights(env.bundled)

    assert onnx_service.status_payload(lambda _key: None, state)["local_models"] == [MODEL]

    _write_weights(env.user_root)

    assert onnx_service.status_payload(lambda _key: None, state)["local_models"] == [MODEL]


def test_describe_reports_unreadable_green_root(env: _Env, monkeypatch: pytest.MonkeyPatch) -> None:
    _point_at_green(monkeypatch, env)
    monkeypatch.setattr(onnx_service, "_dir_readable", lambda _path: False)

    report = onnx_service.describe_embedding(MODEL)

    assert report.reason == "dir_unreadable"
