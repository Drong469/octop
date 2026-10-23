"""tests/integration/test_preferences_api.py"""

from __future__ import annotations

import pytest


@pytest.mark.asyncio
async def test_preferences_bookmarks_roundtrip(env) -> None:
    client, _srv, auth = env
    r = await client.get("/api/preferences", headers=auth)
    assert r.status_code == 200
    body = r.json()
    assert body["locale"] in ("zh", "en")
    assert body["remote_browser_bookmarks"] == []

    bookmarks = [
        {"url": "https://cloud.tencent.com", "title": "Tencent Cloud"},
        {"url": "example.com", "title": "Example"},
    ]
    r = await client.patch(
        "/api/preferences",
        headers=auth,
        json={"remote_browser_bookmarks": bookmarks},
    )
    assert r.status_code == 200
    saved = r.json()["remote_browser_bookmarks"]
    assert len(saved) == 2
    assert saved[0]["url"] == "https://cloud.tencent.com"
    assert saved[1]["url"] == "https://example.com"

    r = await client.get("/api/preferences", headers=auth)
    assert r.json()["remote_browser_bookmarks"] == saved


@pytest.mark.asyncio
async def test_preferences_patch_locale_only_still_works(env) -> None:
    client, _srv, auth = env
    r = await client.patch("/api/preferences", headers=auth, json={"locale": "en"})
    assert r.status_code == 200
    assert r.json()["locale"] == "en"


@pytest.mark.asyncio
async def test_preferences_patch_requires_one_field(env) -> None:
    client, _srv, auth = env
    r = await client.patch("/api/preferences", headers=auth, json={})
    assert r.status_code == 422


@pytest.mark.asyncio
async def test_preferences_reasoning_defaults_roundtrip(env) -> None:
    client, _srv, auth = env
    payload = {
        "model_reasoning": {
            "token/glm-5": {"mode": "enabled", "effort": "high"},
        }
    }
    r = await client.patch("/api/preferences", headers=auth, json=payload)
    assert r.status_code == 200
    assert r.json()["model_reasoning"] == payload["model_reasoning"]

    fetched = await client.get("/api/preferences", headers=auth)
    assert fetched.json()["model_reasoning"] == payload["model_reasoning"]


@pytest.mark.asyncio
async def test_preferences_timezone_roundtrip(env) -> None:
    client, _srv, auth = env
    payload = {"timezone": "Asia/Shanghai"}
    r = await client.patch("/api/preferences", headers=auth, json=payload)
    assert r.status_code == 200
    assert r.json()["timezone"] == payload["timezone"]

    r = await client.get("/api/preferences", headers=auth)
    assert r.json()["timezone"] == payload["timezone"]

    r = await client.patch("/api/preferences", headers=auth, json={"timezone": None})
    assert r.status_code == 200
    assert "timezone" in r.json()
    assert r.json()["timezone"] is None


@pytest.mark.asyncio
async def test_preferences_timezone_rejects_invalid_value(env) -> None:
    client, _srv, auth = env
    r = await client.patch("/api/preferences", headers=auth, json={"timezone": "BAD_ZONE"})
    assert r.status_code in (400, 422)


@pytest.mark.asyncio
async def test_preferences_profile_roundtrip(env) -> None:
    client, _srv, auth = env
    payload = {
        "profile_ai_name": "小智",
        "profile_user_name": "老张",
        "profile_persona": "# 人设\n\n第二段",
        "profile_custom_instructions": "- 先给结论",
    }

    r = await client.patch("/api/preferences", headers=auth, json=payload)

    assert r.status_code == 200
    body = r.json()
    assert body["profile_ai_name"] == "小智"
    assert body["profile_user_name"] == "老张"
    assert body["profile_persona"] == "# 人设\n\n第二段"
    assert body["profile_custom_instructions"] == "- 先给结论"

    fetched = await client.get("/api/preferences", headers=auth)
    assert fetched.json()["profile_persona"] == "# 人设\n\n第二段"


@pytest.mark.asyncio
async def test_preferences_profile_can_be_cleared(env) -> None:
    client, _srv, auth = env
    await client.patch("/api/preferences", headers=auth, json={"profile_ai_name": "小智"})

    r = await client.patch("/api/preferences", headers=auth, json={"profile_ai_name": None})

    assert r.status_code == 200
    assert r.json()["profile_ai_name"] is None


@pytest.mark.asyncio
async def test_preferences_profile_rejects_over_limit(env) -> None:
    client, _srv, auth = env

    r = await client.patch("/api/preferences", headers=auth, json={"profile_ai_name": "名" * 41})

    assert r.status_code == 422


@pytest.mark.asyncio
async def test_preferences_profile_strips_before_length_check(env) -> None:
    client, _srv, auth = env
    name = "  " + "名" * 40 + "  "

    r = await client.patch("/api/preferences", headers=auth, json={"profile_ai_name": name})

    assert r.status_code == 200
    assert r.json()["profile_ai_name"] == "名" * 40


@pytest.mark.asyncio
async def test_preferences_profile_patch_reloads_agents(env, monkeypatch) -> None:
    client, srv, auth = env
    registry = srv.app_runtime.agent_registry
    reloaded: list[int] = []

    def fake_apply(user_id: int) -> None:
        reloaded.append(user_id)

    monkeypatch.setattr(registry, "apply_profile_to_all", fake_apply)

    r = await client.patch("/api/preferences", headers=auth, json={"profile_ai_name": "小智"})

    assert r.status_code == 200
    assert len(reloaded) == 1


@pytest.mark.asyncio
async def test_preferences_sidebar_nav_roundtrip(env) -> None:
    client, _srv, auth = env
    r = await client.get("/api/preferences", headers=auth)
    assert r.status_code == 200
    assert r.json()["sidebar_nav"] is None

    payload = {
        "sidebar_nav": {
            "groups": [{"id": "settings"}, {"id": "c_aabbccdd1122", "name": "常用"}],
            "items": [
                {"key": "chat"},
                {"key": "experts", "group": "c_aabbccdd1122"},
                {"key": "tasks", "hidden": True},
            ],
        }
    }
    r = await client.patch("/api/preferences", headers=auth, json=payload)
    assert r.status_code == 200
    saved = r.json()["sidebar_nav"]
    assert saved["groups"][1]["name"] == "常用"
    assert saved["items"][1]["group"] == "c_aabbccdd1122"
    assert saved["items"][2]["key"] == "tasks"
    assert saved["items"][2]["hidden"] is True

    r = await client.patch("/api/preferences", headers=auth, json={"sidebar_nav": None})
    assert r.status_code == 200
    assert r.json()["sidebar_nav"] is None
