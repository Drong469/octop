"""Global profile — user-level identity settings applied to every agent workspace.

The dashboard stores these once per user; each agent workspace reads them back
through the standard memory markdown (``USER.md`` / ``SOUL.md`` / ``AGENTS.md``),
so this module only has to keep those files in sync.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from octop.infra.users.preferences import (
    PREFERENCES_KEY_PROFILE_AI_NAME,
    PREFERENCES_KEY_PROFILE_CUSTOM_INSTRUCTIONS,
    PREFERENCES_KEY_PROFILE_PERSONA,
    PREFERENCES_KEY_PROFILE_USER_NAME,
    parse_preferences_json,
)

AGENT_SECTION = "## 关于我（Agent）"
USER_SECTION = "## 关于用户"
CUSTOM_SECTION = "## 自定义指令"
NAME_FIELD = "- **名字：**"

USER_MD_TEMPLATE = """\
## 关于我（Agent）

> 这是你对自己的定义——由你自己决定，用户可随时调整。

- **名字：**
- **形态：** *（AI 助手、赛博搭子、其他……）*
- **气质：** *（犀利、沉稳、温暖……）*

## 关于用户

> 你在帮一个具体的人，不是抽象的「用户」。

- **名字：**
- **称呼习惯：**
- **时区：**
"""


@dataclass(frozen=True)
class GlobalProfile:
    """User-level identity settings shared by every agent."""

    ai_name: str | None = None
    user_name: str | None = None
    persona: str | None = None
    custom_instructions: str | None = None


MAX_AI_NAME_LEN = 40
MAX_USER_NAME_LEN = 40
MAX_PERSONA_LEN = 4000
MAX_CUSTOM_INSTRUCTIONS_LEN = 1500

PROFILE_KEYS: dict[str, str] = {
    "ai_name": PREFERENCES_KEY_PROFILE_AI_NAME,
    "user_name": PREFERENCES_KEY_PROFILE_USER_NAME,
    "persona": PREFERENCES_KEY_PROFILE_PERSONA,
    "custom_instructions": PREFERENCES_KEY_PROFILE_CUSTOM_INSTRUCTIONS,
}


def _clean(value: Any) -> str | None:
    return value.strip() or None if isinstance(value, str) else None


def get_profile_from_json(raw: str | None) -> GlobalProfile:
    """Read the four profile keys; blank values read back as unset."""
    data = parse_preferences_json(raw)
    return GlobalProfile(
        ai_name=_clean(data.get(PROFILE_KEYS["ai_name"])),
        user_name=_clean(data.get(PROFILE_KEYS["user_name"])),
        persona=_clean(data.get(PROFILE_KEYS["persona"])),
        custom_instructions=_clean(data.get(PROFILE_KEYS["custom_instructions"])),
    )


def merge_profile_json(current_raw: str | None, updates: dict[str, str | None]) -> str:
    """Apply only the given fields; a ``None`` or blank value removes the key."""
    data = parse_preferences_json(current_raw)
    for field, value in updates.items():
        key = PROFILE_KEYS[field]
        cleaned = _clean(value)
        if cleaned is None:
            data.pop(key, None)
        else:
            data[key] = cleaned
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def _one_line(value: str) -> str:
    """Names are single-line list values; a stray newline would break the list."""
    return " ".join(value.split())


def _replace_name_line(line: str, value: str) -> str:
    body = line.rstrip("\r\n")
    ending = line[len(body) :]
    indent = body[: len(body) - len(body.lstrip())]
    return f"{indent}{NAME_FIELD} {_one_line(value)}{ending}"


def _dominant_eol(lines: list[str]) -> str:
    return "\r\n" if any(line.endswith("\r\n") for line in lines) else "\n"


def _section_bounds(lines: list[str], heading: str) -> tuple[int, int] | None:
    start: int | None = None
    for index, line in enumerate(lines):
        if line.strip() == heading:
            start = index
            break
    if start is None:
        return None
    end = len(lines)
    for index in range(start + 1, len(lines)):
        if lines[index].strip().startswith("## "):
            end = index
            break
    return start, end


def _append_section(lines: list[str], heading: str, body: str, eol: str) -> list[str]:
    """Add ``heading`` + ``body`` at the end, separated by one blank line."""
    if lines and not lines[-1].endswith(("\n", "\r")):
        lines[-1] += eol
    if lines and lines[-1].strip():
        lines.append(eol)
    lines.extend([f"{heading}{eol}", eol, f"{body}{eol}"])
    return lines


def _set_section_name(lines: list[str], heading: str, value: str) -> list[str]:
    """Write ``value`` into the ``名字`` field of one section."""
    value = _one_line(value)
    eol = _dominant_eol(lines)
    bounds = _section_bounds(lines, heading)
    if bounds is None:
        return _append_section(lines, heading, f"{NAME_FIELD} {value}", eol)

    start, end = bounds
    for index in range(start + 1, end):
        if lines[index].strip().startswith(NAME_FIELD):
            lines[index] = _replace_name_line(lines[index], value)
            return lines

    insert_at = start + 1
    for index in range(start + 1, end):
        if lines[index].strip():
            insert_at = index + 1
    lines.insert(insert_at, f"{NAME_FIELD} {value}{eol}")
    return lines


def apply_user_md(content: str, *, ai_name: str | None, user_name: str | None) -> str:
    """Write the two name fields in place, leaving the rest of ``USER.md`` alone."""
    lines = content.splitlines(keepends=True)
    if ai_name is not None:
        lines = _set_section_name(lines, AGENT_SECTION, ai_name)
    if user_name is not None:
        lines = _set_section_name(lines, USER_SECTION, user_name)
    return "".join(lines)


def apply_custom_instructions(content: str, instructions: str | None) -> str:
    """Keep the ``## 自定义指令`` section in sync, never touching the rest."""
    text = (instructions or "").strip()
    lines = content.splitlines(keepends=True)
    eol = _dominant_eol(lines)
    bounds = _section_bounds(lines, CUSTOM_SECTION)

    if bounds is None:
        if not text:
            return content
        return "".join(_append_section(lines, CUSTOM_SECTION, text, eol))

    start, end = bounds
    if not text:
        while start > 0 and not lines[start - 1].strip():
            start -= 1
        del lines[start:end]
        if start > 0 and start < len(lines) and lines[start - 1].strip():
            lines.insert(start, eol)
        return "".join(lines)

    replacement = [eol, f"{text}{eol}"]
    if end < len(lines):
        replacement.append(eol)
    lines[start + 1 : end] = replacement
    return "".join(lines)


async def apply_global_profile(workspace: Any, profile: GlobalProfile) -> None:
    """Project the global profile onto an agent workspace.

    Only the files this module owns are touched; an existing ``SOUL.md`` always
    wins over the global persona because bundled experts ship their own.
    """
    if profile.ai_name is not None or profile.user_name is not None:
        existing_user = await workspace.aread_text("USER.md")
        base_user = USER_MD_TEMPLATE if existing_user is None else existing_user
        updated_user = apply_user_md(
            base_user, ai_name=profile.ai_name, user_name=profile.user_name
        )
        if updated_user != base_user:
            await workspace.awrite_text("USER.md", updated_user, force=True)

    persona = (profile.persona or "").strip()
    if persona:
        existing_soul = await workspace.aread_text("SOUL.md")
        if existing_soul is None:
            await workspace.awrite_text("SOUL.md", f"{persona}\n", force=True)

    # Always reconcile the custom-instructions section: clearing the field must
    # remove the section this module wrote earlier.
    existing_agents = await workspace.aread_text("AGENTS.md")
    base_agents = "" if existing_agents is None else existing_agents
    updated_agents = apply_custom_instructions(
        base_agents, profile.custom_instructions
    )
    if updated_agents != base_agents:
        await workspace.awrite_text("AGENTS.md", updated_agents, force=True)
