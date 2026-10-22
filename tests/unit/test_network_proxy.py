"""Network proxy settings: env projection and stored-config parsing."""

from __future__ import annotations

import json

import pytest

from octop.infra import network_proxy as proxy


def _getter(raw: str | None):
    def _get(key: str) -> str | None:
        assert key == proxy.PROXY_SETTING_KEY
        return raw

    return _get


def test_manual_mode_sets_both_proxies_and_keeps_loopback() -> None:
    env = {"HTTPS_PROXY": "http://old:1", "NO_PROXY": "corp.local"}

    proxy.apply_to_env(proxy.ProxyConfig(mode="manual", url="http://p:8080"), env=env)

    assert env["HTTP_PROXY"] == "http://p:8080"
    assert env["HTTPS_PROXY"] == "http://p:8080"
    no_proxy = env["NO_PROXY"]
    for entry in ("corp.local", "localhost", "127.0.0.1", "::1"):
        assert entry in no_proxy


def test_direct_mode_clears_every_proxy_variable() -> None:
    env = {
        "HTTP_PROXY": "http://a:1",
        "https_proxy": "http://b:2",
        "ALL_PROXY": "socks5://c:3",
    }

    proxy.apply_to_env(proxy.ProxyConfig(mode="direct"), env=env)

    assert "HTTP_PROXY" not in env
    assert "https_proxy" not in env
    assert "ALL_PROXY" not in env
    assert env["NO_PROXY"] == "*"


def test_system_mode_clears_a_stale_proxy_on_windows(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(proxy, "_is_windows", lambda: True)
    env = {"HTTP_PROXY": "http://old:1", "NO_PROXY": "corp.local"}

    proxy.apply_to_env(
        proxy.ProxyConfig(mode="system"),
        env=env,
        system_reader=lambda: None,
    )

    assert "HTTP_PROXY" not in env
    assert "corp.local" in env["NO_PROXY"]
    assert "127.0.0.1" in env["NO_PROXY"]


def test_system_mode_keeps_env_when_the_os_is_not_windows(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(proxy, "_is_windows", lambda: False)
    env = {"HTTP_PROXY": "http://keep:1"}

    proxy.apply_to_env(
        proxy.ProxyConfig(mode="system"),
        env=env,
        system_reader=lambda: None,
    )

    assert env == {"HTTP_PROXY": "http://keep:1"}


def test_manual_after_direct_drops_the_bypass_marker() -> None:
    env = {"NO_PROXY": "*"}

    proxy.apply_to_env(proxy.ProxyConfig(mode="manual", url="http://p:8080"), env=env)

    assert "*" not in env["NO_PROXY"].split(",")
    assert "127.0.0.1" in env["NO_PROXY"]


def test_system_mode_applies_the_detected_proxy() -> None:
    env: dict[str, str] = {}

    proxy.apply_to_env(
        proxy.ProxyConfig(mode="system"),
        env=env,
        system_reader=lambda: "http://sys:3128",
    )

    assert env["HTTPS_PROXY"] == "http://sys:3128"


def test_read_config_defaults_to_direct() -> None:
    assert proxy.read_config(_getter(None)) == proxy.ProxyConfig(mode="direct")
    assert proxy.read_config(_getter("{not json")) == proxy.ProxyConfig(mode="direct")
    assert proxy.read_config(_getter(json.dumps({"mode": "bogus"}))) == proxy.ProxyConfig(
        mode="direct"
    )


def test_read_config_round_trips_a_manual_proxy() -> None:
    raw = json.dumps({"mode": "manual", "url": "http://proxy.corp:8080"})

    assert proxy.read_config(_getter(raw)) == proxy.ProxyConfig(
        mode="manual", url="http://proxy.corp:8080"
    )


def test_validate_url_accepts_http_and_https_only() -> None:
    assert proxy.validate_url(" http://proxy.corp:8080 ") == "http://proxy.corp:8080"
    assert proxy.validate_url("https://proxy.corp:8080") == "https://proxy.corp:8080"
    assert proxy.validate_url("http://proxy.corp") == "http://proxy.corp"

    for bad in ("", "proxy.corp:8080", "ftp://proxy.corp", "http://", "socks5://p:1"):
        with pytest.raises(ValueError):
            proxy.validate_url(bad)


def test_reset_http_client_caches_clears_registered_builders(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cleared: list[str] = []

    class _Builder:
        def __init__(self, name: str) -> None:
            self._name = name

        def cache_clear(self) -> None:
            cleared.append(self._name)

    class _Module:
        _cached_sync_httpx_client = _Builder("openai-sync")
        _cached_async_httpx_client = _Builder("openai-async")

    def fake_import(name: str) -> object:
        if name.startswith("langchain_openai"):
            return _Module()
        raise ImportError(name)

    monkeypatch.setattr(proxy.importlib, "import_module", fake_import)

    proxy.reset_http_client_caches()

    assert sorted(cleared) == ["openai-async", "openai-sync"]


def test_reset_http_client_caches_tolerates_missing_providers() -> None:
    # Must not raise when a provider package is absent.
    proxy.reset_http_client_caches()


def test_effective_env_only_reports_proxy_variables() -> None:
    env = {
        "HTTP_PROXY": "http://a:1",
        "NO_PROXY": "localhost",
        "PATH": "/usr/bin",
        "HOME": "/home/x",
    }

    assert proxy.effective_env(env=env) == {
        "http_proxy": "http://a:1",
        "no_proxy": "localhost",
    }
