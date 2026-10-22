"""Process-level settings exposed to authenticated clients."""

from __future__ import annotations

import asyncio
import logging
import os
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field

from octop.api.deps import current_user, get_server, require_permission
from octop.config import OctopConfig
from octop.infra import network_proxy, storage_usage
from octop.infra.agents.security import tool_execution_may_pause
from octop.infra.agents.workspace.dir import (
    WORKSPACE_DEFAULT_ROOT_KEY,
    builtin_workspace_root,
    validate_workspace_root_path,
)
from octop.infra.auth.captcha import current_env, load_view, save_settings
from octop.infra.desktop_mode import desktop_mode
from octop.infra.errors import ErrorCode, OctopError
from octop.infra.users.identity import User
from octop.infra.utils.user_downloads import (
    is_local_dashboard_request,
    reveal_download,
    sanitize_download_filename,
    save_user_download,
)

router = APIRouter()
logger = logging.getLogger(__name__)


class TimezoneSettingsResponse(BaseModel):
    timezone: str = Field(description="IANA timezone from config ``default_timezone``.")


class UploadSettingsResponse(BaseModel):
    max_upload_mb: int = Field(description="Max upload size in MiB from config ``max_upload_mb``.")
    max_upload_bytes: int = Field(description="Max upload size in bytes.")


class HitlSettingsResponse(BaseModel):
    enabled: bool = Field(description="Whether global tool human-approval (HITL) is enabled.")
    tool_guard_require_approval: bool = Field(
        description="Whether command guard pauses risky shell calls for approval."
    )
    show_approval_ui: bool = Field(
        description="Whether composer, slash help, and CLI should show tool-approval surfaces."
    )


@router.get(
    "/settings/timezone",
    summary="Server default timezone",
    response_model=TimezoneSettingsResponse,
)
async def get_timezone_settings(
    user: Any = Depends(current_user),
    server: Any = Depends(get_server),
) -> TimezoneSettingsResponse:
    """Return the process default timezone used for display and scheduling."""
    return TimezoneSettingsResponse(timezone=server.services.config.default_timezone)


@router.get(
    "/settings/upload",
    summary="Server upload size limit",
    response_model=UploadSettingsResponse,
)
async def get_upload_settings(
    user: Any = Depends(current_user),
    server: Any = Depends(get_server),
) -> UploadSettingsResponse:
    """Return the process upload size limit used for chat attachments and knowledge documents."""
    _ = user
    cfg: OctopConfig = server.services.config
    return UploadSettingsResponse(
        max_upload_mb=cfg.max_upload_mb,
        max_upload_bytes=cfg.max_upload_bytes,
    )


@router.get(
    "/settings/hitl",
    summary="Tool human-approval switch",
    response_model=HitlSettingsResponse,
)
async def get_hitl_settings(
    user: Any = Depends(current_user),
    server: Any = Depends(get_server),
) -> HitlSettingsResponse:
    """Return HITL and command-guard flags that drive approval UI."""
    _ = user
    assert server.app_runtime is not None
    policy = server.app_runtime.agent_registry.security.load()
    guard_require = bool(policy.tool_guard.enabled and policy.tool_guard.mode == "require_approval")
    return HitlSettingsResponse(
        enabled=bool(policy.hitl.enabled),
        tool_guard_require_approval=guard_require,
        show_approval_ui=tool_execution_may_pause(policy),
    )


class LocalDownloadResponse(BaseModel):
    path: str = Field(description="Absolute path written under the host Downloads folder.")
    filename: str = Field(description="Final filename, unique if the name already existed.")


@router.post(
    "/downloads/local",
    summary="Save a file to the host Downloads folder",
    response_model=LocalDownloadResponse,
)
async def save_local_download(
    request: Request,
    file: UploadFile = File(...),  # noqa: B008
    user: Any = Depends(current_user),
    server: Any = Depends(get_server),
) -> LocalDownloadResponse:
    """Write an already-fetched blob to ~/Downloads. Desktop WebViews cannot use <a download>."""
    _ = user
    if not is_local_dashboard_request(request):
        raise OctopError(
            ErrorCode.LOCAL_DOWNLOAD_UNAVAILABLE,
            "local download is only available on this computer",
        )
    data = await file.read()
    filename = sanitize_download_filename(file.filename)
    path = await asyncio.to_thread(save_user_download, filename, data)
    await asyncio.to_thread(reveal_download, path)
    return LocalDownloadResponse(path=str(path), filename=path.name)


class MobileCapabilitiesResponse(BaseModel):
    enabled: bool = Field(description="Whether Remote Android is enabled on this host.")
    backend: str = Field(description="Host backend: physical, redroid, emulator, or none.")


class CapabilitiesResponse(BaseModel):
    mobile: MobileCapabilitiesResponse


@router.get(
    "/settings/capabilities",
    summary="Host feature capabilities",
    response_model=CapabilitiesResponse,
)
async def get_capabilities(
    user: Any = Depends(current_user),
    server: Any = Depends(get_server),
) -> CapabilitiesResponse:
    """Return install-time host capabilities (always available when authenticated)."""
    _ = user
    cfg: OctopConfig = server.services.config
    cap = cfg.capabilities.mobile
    return CapabilitiesResponse(
        mobile=MobileCapabilitiesResponse(enabled=cap.enabled, backend=cap.backend)
    )


class CaptchaPairView(BaseModel):
    site_key: str
    has_secret: bool
    cam_secret_id: str = ""
    has_cam_secret: bool = False


class CaptchaSettingsResponse(BaseModel):
    active: str
    available: list[str]
    providers: dict[str, CaptchaPairView]
    source: Literal["settings", "env"]
    v3_min_score: float


class CaptchaPairBody(BaseModel):
    site_key: str | None = None
    secret: str | None = None
    cam_secret_id: str | None = None
    cam_secret: str | None = None


class CaptchaSettingsPut(BaseModel):
    active: str | None = None
    providers: dict[str, CaptchaPairBody | None] | None = None


@router.get(
    "/settings/captcha",
    summary="Login captcha settings",
    response_model=CaptchaSettingsResponse,
)
async def get_captcha_settings(
    _admin: User = Depends(require_permission("captcha")),
    server: Any = Depends(get_server),
) -> CaptchaSettingsResponse:
    """Return the stored captcha catalog. Secrets are never included."""
    view = load_view(
        server.services.settings_repo,
        server.services.secret_repo,
        current_env(),
    )
    return CaptchaSettingsResponse.model_validate(view)


@router.put(
    "/settings/captcha",
    summary="Update login captcha settings",
    response_model=CaptchaSettingsResponse,
)
async def put_captcha_settings(
    body: CaptchaSettingsPut,
    admin: User = Depends(require_permission("captcha")),
    server: Any = Depends(get_server),
) -> CaptchaSettingsResponse:
    """Merge captcha settings. Empty secret keeps the stored ciphertext."""
    view = save_settings(
        server.services.settings_repo,
        server.services.secret_repo,
        current_env(),
        body.model_dump(exclude_unset=True),
    )
    server.services.audit_repo.write(
        actor=admin.username,
        action="captcha.settings.update",
        target=str(view["active"]),
        payload=f"source={view['source']}",
    )
    return CaptchaSettingsResponse.model_validate(view)


# ── Application settings: network proxy + storage ───────────────────────────


class NetworkSettingsResponse(BaseModel):
    mode: Literal["direct", "system", "manual"]
    url: str = ""
    env: dict[str, str] = Field(default_factory=dict)
    is_desktop: bool = False


class NetworkSettingsPut(BaseModel):
    mode: Literal["direct", "system", "manual"]
    url: str | None = None


class StorageBucketView(BaseModel):
    key: str
    bytes: int


class StorageSettingsResponse(BaseModel):
    total_bytes: int
    buckets: list[StorageBucketView]
    disk_total_bytes: int
    disk_used_bytes: int
    disk_free_bytes: int
    default_root: str | None = None
    effective_default_root: str
    is_desktop: bool = False


class StorageSettingsPut(BaseModel):
    default_root: str | None = None


class OpenStorageBody(BaseModel):
    target: Literal["app", "workspace_root"] = "app"


class OpenStorageResponse(BaseModel):
    ok: bool


def _settings_get(server: Any) -> Any:
    repo = server.services.settings_repo
    return repo.get


def _rebuild_agents_for_proxy(server: Any) -> None:
    """Rebuild running agents so their HTTP clients pick up the new proxy.

    The model client captures the proxy env at construction time, so applying
    the variables alone leaves live agents on the old route. Rebuilding is the
    same hot-reload used after a provider switch — no app restart required.
    """
    registry = getattr(getattr(server, "app_runtime", None), "agent_registry", None)
    if registry is None:
        return

    # Provider configs feed the harness' shared model factory, and that factory
    # owns the HTTP clients. Rebuilding agents alone keeps the old clients, so
    # reuse the provider-change path: it re-syncs the factory and rebuilds every
    # affected agent.
    async def _run() -> None:
        try:
            on_provider_changed = getattr(registry, "on_provider_changed", None)
            if callable(on_provider_changed):
                await on_provider_changed()
            else:
                await registry.reload_all()
        except Exception:
            logger.warning("agent reload after proxy change failed", exc_info=True)

    asyncio.create_task(_run())


def _network_response(server: Any) -> NetworkSettingsResponse:
    config = network_proxy.read_config(_settings_get(server))
    return NetworkSettingsResponse(
        mode=config.mode,
        url=config.url,
        env=network_proxy.effective_env(),
        is_desktop=desktop_mode(),
    )


@router.get(
    "/settings/network",
    summary="Network proxy configuration",
    response_model=NetworkSettingsResponse,
)
async def get_network_settings(
    _user: User = Depends(current_user),
    server: Any = Depends(get_server),
) -> NetworkSettingsResponse:
    """Return the stored proxy mode plus the variables currently in effect."""
    return _network_response(server)


@router.put(
    "/settings/network",
    summary="Update network proxy configuration",
    response_model=NetworkSettingsResponse,
)
async def put_network_settings(
    body: NetworkSettingsPut,
    _user: User = Depends(current_user),
    server: Any = Depends(get_server),
) -> NetworkSettingsResponse:
    """Persist the proxy mode and apply it to this process immediately.

    New requests pick the change up; already-open sessions keep the previous
    proxy until they are reopened.
    """
    url = ""
    if body.mode == "manual":
        try:
            url = network_proxy.validate_url(body.url or "")
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    config = network_proxy.ProxyConfig(mode=body.mode, url=url)
    server.services.settings_repo.set(
        network_proxy.PROXY_SETTING_KEY, network_proxy.dump_config(config)
    )
    network_proxy.apply_to_env(config)
    network_proxy.reset_http_client_caches()
    _rebuild_agents_for_proxy(server)
    return _network_response(server)


def _home(server: Any) -> Path:
    return Path(server.services.paths.root)


def _stored_root(server: Any) -> str | None:
    raw = server.services.settings_repo.get(WORKSPACE_DEFAULT_ROOT_KEY)
    text = (raw or "").strip()
    return text or None


async def _storage_response(server: Any) -> StorageSettingsResponse:
    home = _home(server)
    stored_root = _stored_root(server)
    usage = await asyncio.to_thread(storage_usage.app_usage, home)
    disk = storage_usage.disk_usage(home)
    return StorageSettingsResponse(
        total_bytes=usage.total_bytes,
        buckets=[StorageBucketView(key=bucket.key, bytes=bucket.bytes) for bucket in usage.buckets],
        disk_total_bytes=disk.total_bytes,
        disk_used_bytes=disk.used_bytes,
        disk_free_bytes=disk.free_bytes,
        default_root=stored_root,
        effective_default_root=stored_root or str(builtin_workspace_root(server.services.paths)),
        is_desktop=desktop_mode(),
    )


@router.get(
    "/settings/storage",
    summary="Application storage footprint",
    response_model=StorageSettingsResponse,
)
async def get_storage_settings(
    _user: User = Depends(current_user),
    server: Any = Depends(get_server),
) -> StorageSettingsResponse:
    """Return the app directory footprint, the volume snapshot, and the default root."""
    return await _storage_response(server)


@router.put(
    "/settings/storage",
    summary="Update the default workspace root",
    response_model=StorageSettingsResponse,
)
async def put_storage_settings(
    body: StorageSettingsPut,
    _user: User = Depends(current_user),
    server: Any = Depends(get_server),
) -> StorageSettingsResponse:
    """Change the root used by *new* agents; existing agents keep their path."""
    raw = (body.default_root or "").strip()
    if not raw:
        server.services.settings_repo.delete(WORKSPACE_DEFAULT_ROOT_KEY)
        return await _storage_response(server)

    try:
        target = validate_workspace_root_path(raw)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    server.services.settings_repo.set(WORKSPACE_DEFAULT_ROOT_KEY, str(target))
    return await _storage_response(server)


@router.post(
    "/settings/storage/open",
    summary="Reveal a storage folder",
    response_model=OpenStorageResponse,
)
async def post_open_storage(
    body: OpenStorageBody,
    _user: User = Depends(current_user),
    server: Any = Depends(get_server),
) -> OpenStorageResponse:
    """Open the app data folder (or the default workspace root) in Explorer."""
    startfile = getattr(os, "startfile", None)  # Windows only
    if not desktop_mode() or startfile is None:
        raise HTTPException(status_code=400, detail="desktop_only")

    target = (
        _home(server)
        if body.target == "app"
        else validate_workspace_root_path(
            _stored_root(server) or str(builtin_workspace_root(server.services.paths))
        )
    )
    if not target.is_dir():
        raise HTTPException(status_code=400, detail="path_not_found")
    startfile(str(target))
    return OpenStorageResponse(ok=True)
