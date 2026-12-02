"""ONNX local embedding service: config, cache, and download lifecycle.

This is **not** a chat Provider. It prepares local ONNX / fastembed embedding
models under ``~/.metactl/embedding_models`` for the Models admin local tab.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import shutil
import sys
import threading
import time
import traceback
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field
from enum import StrEnum
from pathlib import Path
from typing import Any

from octop.infra.agents.providers.onnx_catalog import (
    ONNX_PRESET_MODEL_IDS,
    get_onnx_model_meta,
    list_onnx_catalog_models,
)
from octop.infra.agents.providers.onnx_download import (
    download_model_raced,
    heal_hf_cache_refs,
)
from octop.infra.utils.paths import PathLayout
from octop.infra.utils.runtime_packages import (
    PackageInstallSpec,
    install_packages,
    purge_import_cache,
)

logger = logging.getLogger(__name__)

# Bound the on-device probe so a stalled native load surfaces as an error rather
# than an endless spinner. Override with OCTOP_EMBEDDING_PROBE_TIMEOUT.
_PROBE_TIMEOUT_SECONDS = 90.0

_SETTINGS_KEY = "onnx_local_service"
_DEFAULT_MODEL = ONNX_PRESET_MODEL_IDS[0]
# Fixed allowlist — never take package names from user input.
_LOCAL_EMBEDDING_PIP_SPECS: tuple[str, ...] = (
    "fastembed>=0.4",
    "huggingface_hub>=0.20",
)
_LOCAL_EMBEDDING_SPEC = PackageInstallSpec(
    packages=_LOCAL_EMBEDDING_PIP_SPECS,
    extra_fallback="local-embedding",
)
_MODEL_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*(?:/[A-Za-z0-9][A-Za-z0-9._-]*)*$")
_LOCAL_PROBE_TEXT = "octop onnx probe"


def runtime_pip_allowed() -> bool:
    """Runtime pip is off by default; set OCTOP_ALLOW_RUNTIME_PIP=1 to enable."""
    return os.environ.get("OCTOP_ALLOW_RUNTIME_PIP", "").strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }


_VC_RUNTIME_DIRNAME = "vc_runtime"
_vc_runtime_state: bool | None = None


def _bundled_vc_runtime_dir() -> Path | None:
    """Locate the packaged MSVCP140 copies (green package only)."""
    candidates = [Path(sys.executable).parent / _VC_RUNTIME_DIRNAME]
    green_root = os.environ.get("OCTOP_GREEN_ROOT", "").strip()
    if green_root:
        candidates.append(Path(green_root) / "runtime" / _VC_RUNTIME_DIRNAME)
    for candidate in candidates:
        if (candidate / "msvcp140.dll").is_file():
            return candidate
    return None


def _enable_bundled_vc_runtime(exc: ImportError) -> bool:
    """Retry with the packaged VC++ runtime on this process's DLL search path.

    onnxruntime links MSVCP140(.|_1).dll; hosts without the ARM64 redistributable
    fail to import fastembed. Nothing is added on hosts where the first import
    succeeds, so an installed runtime keeps winning.
    """
    global _vc_runtime_state
    if _vc_runtime_state is not None:
        return _vc_runtime_state
    _vc_runtime_state = False
    if os.name != "nt":
        return False
    add_dll_directory = getattr(os, "add_dll_directory", None)
    if add_dll_directory is None:
        return False
    runtime_dir = _bundled_vc_runtime_dir()
    if runtime_dir is None:
        return False
    try:
        add_dll_directory(str(runtime_dir))
    except OSError:
        logger.warning("bundled VC runtime %s could not be enabled: %s", runtime_dir, exc)
        return False
    logger.warning(
        "local embedding import failed (%s); retrying with bundled VC runtime %s",
        exc,
        runtime_dir,
    )
    purge_import_cache(("fastembed", "onnxruntime"))
    _vc_runtime_state = True
    return True


def local_embedding_deps_available() -> bool:
    """True when fastembed can be imported (preferred local embedding runtime)."""
    try:
        import fastembed  # noqa: F401
    except ImportError as exc:
        if not _enable_bundled_vc_runtime(exc):
            return False
        try:
            import fastembed  # noqa: F401
        except ImportError:
            return False
    return True


def _purge_failed_imports() -> None:
    purge_import_cache(("fastembed", "huggingface_hub"))


def require_local_embedding_deps() -> None:
    """Raise RuntimeError when optional local-embedding extras are missing."""
    if local_embedding_deps_available():
        return
    raise RuntimeError(
        "Local embedding components are not installed. "
        "Enable the ONNX service to install them automatically."
    )


def ensure_local_embedding_deps(*, allow_install: bool | None = None) -> str:
    """Ensure deps are importable.

    Admin ONNX actions pass ``allow_install=True``. Other callers default to
    :func:`runtime_pip_allowed`. Returns ``\"ready\"`` or ``\"installed\"``.
    """
    if local_embedding_deps_available():
        return "ready"
    if allow_install is None:
        allow_install = runtime_pip_allowed()
    if not allow_install:
        require_local_embedding_deps()
    outcome = install_packages(
        _LOCAL_EMBEDDING_SPEC,
        is_satisfied=local_embedding_deps_available,
        import_modules=("fastembed", "huggingface_hub"),
    )
    if not local_embedding_deps_available():
        raise RuntimeError(
            "Local embedding components were installed but could not be loaded. "
            "Restart the server and try again."
        )
    return outcome


async def ensure_local_embedding_deps_async(
    *,
    allow_install: bool | None = None,
) -> str:
    """Async wrapper for :func:`ensure_local_embedding_deps`."""
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(
        None,
        lambda: ensure_local_embedding_deps(allow_install=allow_install),
    )


def normalize_onnx_model_id(model_name: str) -> str:
    """Validate and normalize a model id; raises ValueError when unsafe."""
    name = model_name.strip()
    if not name or len(name) > 200:
        raise ValueError("invalid model id")
    if ".." in name or "\\" in name or name.startswith("/") or name.endswith("/"):
        raise ValueError("invalid model id")
    if not _MODEL_ID_RE.fullmatch(name):
        raise ValueError("invalid model id")
    return name


def assert_catalog_model(model_name: str) -> str:
    """Require *model_name* to be a known catalog entry."""
    name = normalize_onnx_model_id(model_name)
    catalog_ids = {str(m["id"]) for m in list_onnx_catalog_models()}
    if name not in catalog_ids:
        raise ValueError(f"model not in ONNX catalog: {name}")
    return name


class OnnxDownloadStatus(StrEnum):
    IDLE = "idle"
    DOWNLOADING = "downloading"
    LOADING = "loading"
    DONE = "done"
    FAILED = "failed"


@dataclass
class OnnxDownloadState:
    status: OnnxDownloadStatus = OnnxDownloadStatus.IDLE
    progress: float = 0.0
    error: str | None = None
    model_name: str = ""
    task_id: str = ""
    updated_at: float = field(default_factory=time.time)

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status.value,
            "progress": self.progress,
            "error": self.error,
            "model_name": self.model_name,
            "task_id": self.task_id,
        }


@dataclass
class OnnxServiceConfig:
    enabled: bool = False
    model: str = _DEFAULT_MODEL

    def to_dict(self) -> dict[str, Any]:
        return {"enabled": self.enabled, "model": self.model}

    @classmethod
    def from_dict(cls, raw: dict[str, Any] | None) -> OnnxServiceConfig:
        if not raw:
            return cls()
        model = str(raw.get("model") or _DEFAULT_MODEL).strip() or _DEFAULT_MODEL
        return cls(enabled=bool(raw.get("enabled")), model=model)


def embedding_models_dir() -> Path:
    path = PathLayout.from_env().root / "embedding_models"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _green_root() -> Path | None:
    """Green-package root, when this process runs from one.

    ``launch.py`` exports ``OCTOP_GREEN_ROOT`` for every green start; the
    desktop shell may only expose ``OCTOP_GREEN_PACKAGES``. Anything else
    (pip install, plain ``octop run``) has no bundled models.
    """
    raw = os.environ.get("OCTOP_GREEN_ROOT", "").strip()
    if raw:
        return Path(raw).expanduser()
    packages = os.environ.get("OCTOP_GREEN_PACKAGES", "").strip()
    if not packages:
        return None
    return Path(packages).expanduser().parent


def bundled_embedding_models_dir() -> Path | None:
    """Read-only model root shipped inside the green package."""
    root = _green_root()
    if root is None:
        return None
    candidate = root / "embedding_models"
    return candidate if candidate.is_dir() else None


def model_cache_dir(model_name: str) -> Path:
    safe = "models--" + model_name.replace("/", "--")
    return embedding_models_dir() / safe


def _downloaded_marker_path(model_name: str) -> Path:
    return embedding_models_dir() / ".downloaded" / model_name.replace("/", "--")


def mark_model_downloaded(model_name: str) -> None:
    path = _downloaded_marker_path(model_name)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(model_name, encoding="utf-8")


def _safe_under_root(path: Path, root: Path) -> Path | None:
    """Return resolved path if it stays under *root*, else None."""
    resolved_root = root.resolve()
    try:
        resolved = path.resolve()
    except OSError:
        return None
    if resolved == resolved_root or resolved_root in resolved.parents:
        return resolved
    return None


def _safe_under_cache(path: Path) -> Path | None:
    """Return resolved path if it stays under embedding_models_dir(), else None."""
    return _safe_under_root(path, embedding_models_dir())


def _cache_has_onnx_weights(path: Path, root: Path) -> bool:
    """True when *path* under *root* holds at least one complete ONNX weight file.

    Repos lay weights out inconsistently: ``model.onnx`` at the snapshot root,
    ``onnx/model_optimized.onnx`` on the Qdrant mirrors, or per-tower files such
    as ``onnx/text_model.onnx`` (``jinaai/jina-clip-v1``). Matching a fixed set
    of names missed those, so the model downloaded but never counted as present
    and enabling it kept failing. Search recursively instead.

    ``is_file()`` follows the HuggingFace cache symlink into ``blobs/``, so a
    snapshot entry whose blob is still downloading still does not count.
    """
    if not path.is_dir():
        return False
    safe = _safe_under_root(path, root)
    if safe is None:
        return False
    try:
        for weights in safe.rglob("*.onnx"):
            if weights.is_file():
                return True
    except OSError:
        return False
    return False


def _alias_cache_names(model_name: str) -> list[str]:
    """HF / fastembed may store under Qdrant mirror ids, not the public model id."""
    names = [model_name]
    meta = get_onnx_model_meta(model_name)
    hf = meta.get("hf_source")
    if isinstance(hf, str) and hf.strip() and hf not in names:
        names.append(hf.strip())
    return names


@dataclass(frozen=True)
class ModelLocation:
    """Where a catalog model was found on disk."""

    root: Path
    source: str  # "downloaded" (user cache) | "bundled" (green package)


def _model_dir_in_root(root: Path, model_name: str) -> Path | None:
    """Model directory for *model_name* under *root*, when it holds weights."""
    for name in _alias_cache_names(model_name):
        suffix = name.split("/")[-1] if "/" in name else name
        candidates = (
            root / ("models--" + name.replace("/", "--")),
            root / suffix,
            root / f"fast-{suffix}",
        )
        for candidate in candidates:
            if _cache_has_onnx_weights(candidate, root):
                return candidate
    return None


def model_location(model_name: str) -> ModelLocation | None:
    """Resolve where the model lives: user cache first, bundled package second."""
    try:
        model_name = normalize_onnx_model_id(model_name)
    except ValueError:
        return None
    roots: list[tuple[Path, str]] = [(embedding_models_dir(), "downloaded")]
    bundled = bundled_embedding_models_dir()
    if bundled is not None:
        roots.append((bundled, "bundled"))
    for root, source in roots:
        if _model_dir_in_root(root, model_name) is not None:
            return ModelLocation(root=root, source=source)
    return None


def is_model_downloaded(model_name: str) -> bool:
    """True when the catalog-safe id has ONNX weights on disk (user or bundled)."""
    return model_location(model_name) is not None


def has_user_cache_copy(model_name: str) -> bool:
    """True when the user cache holds this model.

    Only that copy is deletable and only that copy means "nothing left to
    fetch"; a bundled model is shipped data the user cannot remove.
    """
    try:
        name = normalize_onnx_model_id(model_name)
    except ValueError:
        return False
    return _model_dir_in_root(embedding_models_dir(), name) is not None


_LOAD_ERROR: tuple[str, str] | None = None


def record_load_error(model: str, message: str) -> None:
    """Remember why the last local load failed, for the settings UI."""
    global _LOAD_ERROR
    _LOAD_ERROR = (model, message)


def clear_load_error(model: str | None = None) -> None:
    """Forget the recorded failure (all models when *model* is None)."""
    global _LOAD_ERROR
    if model is None or (_LOAD_ERROR is not None and _LOAD_ERROR[0] == model):
        _LOAD_ERROR = None


def last_load_error(model: str | None = None) -> str | None:
    """Last recorded load failure, optionally scoped to one model."""
    if _LOAD_ERROR is None:
        return None
    if model is not None and _LOAD_ERROR[0] != model:
        return None
    return _LOAD_ERROR[1]


def _dir_readable(path: Path) -> bool:
    try:
        with os.scandir(path) as entries:
            next(entries, None)
    except OSError:
        return False
    return True


@dataclass(frozen=True)
class EmbeddingReport:
    """Where the model lives plus the one thing that blocks it, if any."""

    source: str  # "bundled" | "downloaded" | "missing"
    reason: str | None  # deps_missing / bundled_missing / dir_unreadable / load_failed


_LOG_STATE: dict[str, str] = {}


def _log_once(model: str, state: str, level: int, message: str, *args: Any) -> None:
    """Log a model's resolved location/state only when it changes.

    These lookups run on every capability query and every embedding call, so a
    plain ``logger.info`` per call would flood the log.
    """
    if _LOG_STATE.get(model) == state:
        return
    _LOG_STATE[model] = state
    logger.log(level, message, *args)


def describe_embedding(model_name: str) -> EmbeddingReport:
    """Classify why a local model is (not) usable, logging packaging faults once."""
    report = _describe_embedding(model_name)
    if report.reason in {"bundled_missing", "dir_unreadable"}:
        _log_once(
            model_name,
            f"reason:{report.reason}",
            logging.WARNING,
            "ONNX embedding model %s is unavailable: %s",
            model_name,
            report.reason,
        )
    return report


def _describe_embedding(model_name: str) -> EmbeddingReport:
    """Classify why a local model is (not) usable.

    A plain pip install with no model yet is a normal state (the user can still
    download), so it carries no failure reason. Reasons are reserved for states
    the user cannot fix by clicking "download": missing shipped files, missing
    runtime, broken weights, unreadable directory.
    """
    location = model_location(model_name)
    source = location.source if location is not None else "missing"
    if not local_embedding_deps_available():
        return EmbeddingReport(source, "deps_missing")
    if location is not None:
        return EmbeddingReport(source, "load_failed" if last_load_error(model_name) else None)

    green = _green_root()
    if green is None:
        return EmbeddingReport("missing", None)
    bundled = green / "embedding_models"
    if bundled.exists():
        readable = _dir_readable(bundled)
        return EmbeddingReport("missing", "bundled_missing" if readable else "dir_unreadable")
    if green.exists() and not _dir_readable(green):
        return EmbeddingReport("missing", "dir_unreadable")
    return EmbeddingReport("missing", "bundled_missing")


def list_downloaded_models() -> list[str]:
    root = embedding_models_dir()
    found: set[str] = set()
    catalog_ids = {str(m["id"]) for m in list_onnx_catalog_models()}
    for mid in catalog_ids:
        if is_model_downloaded(mid):
            found.add(mid)
    marker_root = root / ".downloaded"
    if marker_root.is_dir():
        for child in marker_root.iterdir():
            if not child.is_file():
                continue
            try:
                mid = child.read_text(encoding="utf-8").strip()
            except OSError:
                mid = child.name.replace("--", "/", 1)
            if mid in catalog_ids and is_model_downloaded(mid):
                found.add(mid)
    return sorted(found)


def delete_downloaded_model(model_name: str) -> bool:
    name = assert_catalog_model(model_name)
    removed = False
    targets = [model_cache_dir(name), _downloaded_marker_path(name)]
    for alias in _alias_cache_names(name):
        targets.append(model_cache_dir(alias))
        suffix = alias.split("/")[-1] if "/" in alias else alias
        targets.extend(
            [
                embedding_models_dir() / suffix,
                embedding_models_dir() / f"fast-{suffix}",
            ]
        )
    for path in targets:
        safe = _safe_under_cache(path)
        if safe is None:
            continue
        if safe.is_file():
            safe.unlink(missing_ok=True)
            removed = True
        elif safe.is_dir():
            shutil.rmtree(safe, ignore_errors=True)
            removed = True
    return removed


def _dir_size_bytes(path: Path) -> int:
    total = 0
    if not path.exists():
        return 0
    for root, _dirs, files in os.walk(path):
        for name in files:
            try:
                total += (Path(root) / name).stat().st_size
            except OSError:
                continue
    return total


def _ui_progress_from_bytes(n: int, total: int | None) -> float | None:
    """Return downloaded-bytes fraction, or None when size is unknown."""
    if not total or total <= 0:
        return None
    return min(1.0, max(0.0, n / total))


def load_config(settings_get: Any) -> OnnxServiceConfig:
    raw = settings_get(_SETTINGS_KEY)
    if not raw:
        return OnnxServiceConfig()
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return OnnxServiceConfig()
    if not isinstance(data, dict):
        return OnnxServiceConfig()
    return OnnxServiceConfig.from_dict(data)


def embedding_prerequisites_ok_for_model(model: str) -> bool:
    if not local_embedding_deps_available():
        return False
    if not model:
        return False
    try:
        model = assert_catalog_model(model)
    except ValueError:
        return False
    return is_model_downloaded(model)


def require_embedding_prerequisites_for_model(model: str) -> str:
    require_local_embedding_deps()
    if not model:
        raise RuntimeError("ONNX embedding model is not configured or not downloaded")
    model = assert_catalog_model(model)
    if not is_model_downloaded(model):
        raise RuntimeError("ONNX embedding model is not configured or not downloaded")
    return model


def embedding_prerequisites_ok(settings_get: Any) -> bool:
    cfg = load_config(settings_get)
    return embedding_prerequisites_ok_for_model(cfg.model)


def require_embedding_prerequisites(settings_get: Any) -> OnnxServiceConfig:
    cfg = load_config(settings_get)
    require_embedding_prerequisites_for_model(cfg.model)
    return cfg


def _build_text_embedding(model: str) -> Any:
    from fastembed import TextEmbedding

    location = model_location(model)
    if location is None:
        raise RuntimeError("ONNX embedding model is not configured or not downloaded")
    if location.source == "downloaded":
        # The bundled tree is read-only product data: never rewrite its refs.
        heal_hf_cache_refs(location.root)
    _log_once(
        model,
        f"{location.source}:{location.root}",
        logging.INFO,
        "ONNX embedding model %s loads from %s (%s)",
        model,
        location.root,
        location.source,
    )
    # Bundled weights are a complete local snapshot. ``local_files_only`` keeps
    # huggingface_hub from probing the network first, which on an offline
    # customer machine costs connection timeouts on the first embedding of
    # every process. User-downloaded models keep network access.
    try:
        embedding = TextEmbedding(
            model_name=model,
            cache_dir=str(location.root),
            local_files_only=location.source == "bundled",
        )
    except Exception as exc:
        detail = f"{type(exc).__name__}: {exc}"
        record_load_error(model, detail)
        logger.warning("ONNX embedding model %s failed to load: %s", model, detail)
        raise
    clear_load_error(model)
    return embedding


def embed_texts(model: str, texts: Sequence[str]) -> list[list[float]]:
    if not texts:
        return []
    require_local_embedding_deps()
    model = assert_catalog_model(model)
    emb = _build_text_embedding(model)
    out = [[float(x) for x in vec] for vec in emb.embed(list(texts))]
    if len(out) != len(texts):
        raise RuntimeError("embedding count mismatch")
    return out


def _probe_timeout_seconds() -> float:
    """How long the on-device probe may run before it is reported as stalled."""
    raw = os.environ.get("OCTOP_EMBEDDING_PROBE_TIMEOUT", "").strip()
    try:
        value = float(raw)
    except ValueError:
        return _PROBE_TIMEOUT_SECONDS
    return value if value > 0 else _PROBE_TIMEOUT_SECONDS


def _dump_thread_stacks() -> None:
    """Log every thread's Python stack, so a native stall is still traceable."""
    frames = sys._current_frames()
    for thread in threading.enumerate():
        frame = frames.get(thread.ident or -1)
        if frame is None:
            continue
        stack = "".join(traceback.format_stack(frame))
        logger.warning("embedding probe stalled thread %s:\n%s", thread.name, stack)


async def probe_local_model(model: str) -> dict[str, Any]:
    """Time a tiny local embedding and report the vector width.

    Shared by the ONNX admin test endpoint and the generic provider probe so
    the local service is never mistaken for a remote OpenAI-compatible API.
    Runs entirely on-device: it must not issue any network request.

    The load/encode steps are bounded by ``OCTOP_EMBEDDING_PROBE_TIMEOUT``
    (90s default) and every stage is logged. A stalled loader therefore ends as
    an explicit error naming the stage instead of an endless spinner, and the
    thread dump points at the blocking call.
    """
    if not model:
        return {"ok": False, "error": "no ONNX model selected"}
    try:
        model = assert_catalog_model(model)
        await ensure_local_embedding_deps_async(allow_install=True)
    except (ValueError, RuntimeError) as exc:
        return {"ok": False, "error": str(exc)}
    if not is_model_downloaded(model):
        return {"ok": False, "error": "model is not downloaded yet; download it before testing"}

    location = model_location(model)
    where = f"{location.source}:{location.root}" if location is not None else "missing"
    logger.info(
        "embedding probe start: model=%s location=%s deps=%s timeout=%.0fs",
        model,
        where,
        local_embedding_deps_available(),
        _probe_timeout_seconds(),
    )
    stage = ["resolve"]

    def _run() -> int:
        stage[0] = "load"
        logger.info("embedding probe: loading model from %s", where)
        embedding = _build_text_embedding(model)
        stage[0] = "encode"
        logger.info("embedding probe: model loaded, encoding")
        vectors = [[float(x) for x in vec] for vec in embedding.embed([_LOCAL_PROBE_TEXT])]
        if not vectors:
            raise RuntimeError("embedding returned no vectors")
        return len(vectors[0])

    started = time.perf_counter()
    timeout = _probe_timeout_seconds()
    try:
        loop = asyncio.get_running_loop()
        dim = await asyncio.wait_for(loop.run_in_executor(None, _run), timeout=timeout)
    except TimeoutError:
        logger.warning(
            "embedding probe timed out after %.0fs at stage=%s (model=%s, %s)",
            timeout,
            stage[0],
            model,
            where,
        )
        _dump_thread_stacks()
        return {
            "ok": False,
            "error": (
                f"local embedding timed out after {timeout:.0f}s while {stage[0]}ing "
                f"({where}); see the server log for the stalled thread dump"
            ),
            "stage": stage[0],
        }
    except Exception as exc:
        logger.warning("embedding probe failed at stage=%s: %s", stage[0], exc)
        return {"ok": False, "error": str(exc), "stage": stage[0]}
    logger.info(
        "embedding probe ok: dim=%d in %.0fms", dim, (time.perf_counter() - started) * 1000.0
    )
    return {"ok": True, "latency_ms": (time.perf_counter() - started) * 1000.0, "dim": dim}


def save_config(settings_set: Any, config: OnnxServiceConfig) -> OnnxServiceConfig:
    settings_set(_SETTINGS_KEY, json.dumps(config.to_dict(), ensure_ascii=False))
    return config


def status_payload(settings_get: Any, download: OnnxDownloadState) -> dict[str, Any]:
    config = load_config(settings_get)
    downloaded = is_model_downloaded(config.model) if config.model else False
    deps_ok = local_embedding_deps_available()
    return {
        "enabled": config.enabled,
        "model": config.model,
        "ready": bool(config.enabled and downloaded and deps_ok),
        "downloaded": downloaded,
        "cache_dir": str(embedding_models_dir()),
        "download": download.to_dict(),
        # Consumers ask "can this model be used", not "can it be deleted": the
        # bundled model is usable even though only the user cache is removable
        # (deletion is refused by ``delete_downloaded_model`` on its own).
        "local_models": list_downloaded_models(),
        "presets": list(ONNX_PRESET_MODEL_IDS),
        "deps_available": deps_ok,
    }


class OnnxDownloadManager:
    """In-process download task tracker (one active download at a time)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._state = OnnxDownloadState()
        self._task: asyncio.Task[None] | None = None

    @property
    def state(self) -> OnnxDownloadState:
        with self._lock:
            return OnnxDownloadState(
                status=self._state.status,
                progress=self._state.progress,
                error=self._state.error,
                model_name=self._state.model_name,
                task_id=self._state.task_id,
                updated_at=self._state.updated_at,
            )

    def _set(self, **kwargs: Any) -> None:
        with self._lock:
            for key, value in kwargs.items():
                setattr(self._state, key, value)
            self._state.updated_at = time.time()

    async def start_download(self, model_name: str) -> OnnxDownloadState:
        model_name = assert_catalog_model(model_name)
        await ensure_local_embedding_deps_async(allow_install=True)
        # A bundled copy does not satisfy a download request: the user cache wins
        # over it, so re-downloading is how a broken/shipped model gets replaced.
        if has_user_cache_copy(model_name):
            self._set(
                status=OnnxDownloadStatus.DONE,
                progress=1.0,
                error=None,
                model_name=model_name,
                task_id="",
            )
            return self.state

        task_id = uuid.uuid4().hex
        with self._lock:
            if self._state.status in {
                OnnxDownloadStatus.DOWNLOADING,
                OnnxDownloadStatus.LOADING,
            }:
                raise RuntimeError("another ONNX download is already running")
            self._state.status = OnnxDownloadStatus.DOWNLOADING
            self._state.progress = 0.0
            self._state.error = None
            self._state.model_name = model_name
            self._state.task_id = task_id
            self._state.updated_at = time.time()

        loop = asyncio.get_running_loop()

        async def _run() -> None:
            try:
                await loop.run_in_executor(None, self._download_sync, model_name)
                self._set(
                    status=OnnxDownloadStatus.DONE,
                    progress=1.0,
                    error=None,
                    model_name=model_name,
                )
            except Exception as exc:
                logger.exception("ONNX model download failed: %s", model_name)
                self._set(
                    status=OnnxDownloadStatus.FAILED,
                    progress=0.0,
                    error=str(exc),
                    model_name=model_name,
                )

        self._task = asyncio.create_task(_run())
        return self.state

    def _download_sync(self, model_name: str) -> None:
        cache = embedding_models_dir()
        meta = get_onnx_model_meta(model_name)
        size_gb = meta.get("size_gb")
        expected_bytes: int | None = None
        try:
            if size_gb is not None:
                expected_bytes = int(float(size_gb) * (1024**3))
        except (TypeError, ValueError):
            expected_bytes = None

        stop = threading.Event()
        baseline = _dir_size_bytes(cache)
        snapshot_total: int | None = None
        best_bytes = 0

        def _apply_bytes(n: int, total: int | None) -> None:
            nonlocal snapshot_total, best_bytes
            if total and total > 0:
                snapshot_total = max(snapshot_total or 0, total)
            best_bytes = max(best_bytes, n)
            denom = snapshot_total
            if expected_bytes:
                denom = max(denom or 0, expected_bytes)
            ratio = _ui_progress_from_bytes(best_bytes, denom)
            if ratio is None:
                return
            with self._lock:
                if self._state.status != OnnxDownloadStatus.DOWNLOADING:
                    return
                if ratio <= self._state.progress:
                    return
                self._state.progress = ratio
                self._state.updated_at = time.time()

        def _watch() -> None:
            while not stop.wait(0.5):
                grown = max(0, _dir_size_bytes(cache) - baseline)
                _apply_bytes(grown, None)

        def _on_tqdm(n: int, total: int | None, desc: str) -> None:
            if "fetching" in desc.lower():
                return
            _apply_bytes(n, total)

        watcher = threading.Thread(target=_watch, name="onnx-dl-progress", daemon=True)
        watcher.start()
        self._set(status=OnnxDownloadStatus.DOWNLOADING, progress=0.0)
        try:
            winner = download_model_raced(model_name, cache, on_progress=_on_tqdm)
            logger.info("ONNX model %s fetched from %s", model_name, winner)
            mark_model_downloaded(model_name)
            try:
                from fastembed import TextEmbedding

                self._set(status=OnnxDownloadStatus.LOADING)
                TextEmbedding(model_name=model_name, cache_dir=str(cache))
            except ImportError:
                pass
            clear_load_error(model_name)
        finally:
            stop.set()
            watcher.join(timeout=2.0)


DOWNLOAD_MANAGER = OnnxDownloadManager()
