"""Global profile application: USER.md / SOUL.md / AGENTS.md rewrites."""

from __future__ import annotations

from octop.infra.users.profile import (
    GlobalProfile,
    apply_custom_instructions,
    apply_global_profile,
    apply_user_md,
)

USER_MD = """\
---
summary: "Agent 与用户档案"
---

## 关于我（Agent）

- **名字：**
- **形态：** AI 助手

### 行为准则

- **少废话，多干活。**

## 关于用户

- **名字：**
- **称呼习惯：** 老赖
"""


def test_apply_user_md_writes_each_name_into_its_own_section() -> None:
    out = apply_user_md(USER_MD, ai_name="小智", user_name="老张")

    agent_block, user_block = out.split("## 关于用户")
    assert "- **名字：** 小智" in agent_block
    assert "- **名字：** 老张" in user_block
    assert "- **形态：** AI 助手" in out
    assert "- **称呼习惯：** 老赖" in out


def test_apply_user_md_flattens_a_multiline_name() -> None:
    out = apply_user_md(USER_MD, ai_name="小\n智", user_name=None)

    assert "- **名字：** 小 智" in out
    assert "小\n智" not in out


def test_apply_user_md_appends_a_missing_section() -> None:
    content = "## 关于我（Agent）\n\n- **名字：**\n- **形态：** AI 助手\n"

    out = apply_user_md(content, ai_name="小智", user_name="老张")

    assert "- **名字：** 小智" in out
    assert "## 关于用户" in out
    assert "- **名字：** 老张" in out
    assert out.endswith("\n")


def test_apply_user_md_inserts_a_missing_name_field() -> None:
    content = "## 关于我（Agent）\n\n- **形态：** AI 助手\n\n## 关于用户\n\n- **称呼习惯：** 老赖\n"

    out = apply_user_md(content, ai_name="小智", user_name="老张")

    agent_block, user_block = out.split("## 关于用户")
    assert "- **名字：** 小智" in agent_block
    assert "- **名字：** 老张" in user_block
    assert "- **称呼习惯：** 老赖" in user_block


def test_apply_custom_instructions_appends_a_section() -> None:
    content = "# 行动指南\n\n1. 先读 AGENTS.md\n"

    out = apply_custom_instructions(content, "- 回答先给结论")

    assert out.startswith("# 行动指南")
    assert "## 自定义指令" in out
    assert "- 回答先给结论" in out
    assert out.index("## 自定义指令") > out.index("# 行动指南")


def test_apply_custom_instructions_replaces_the_existing_section() -> None:
    content = "# 行动指南\n\n1. 先读 AGENTS.md\n\n## 自定义指令\n\n- 旧指令\n"

    out = apply_custom_instructions(content, "- 新指令")

    assert "1. 先读 AGENTS.md" in out
    assert "- 新指令" in out
    assert "- 旧指令" not in out
    assert out.count("## 自定义指令") == 1


def test_apply_custom_instructions_keeps_blank_line_before_the_next_section() -> None:
    content = "## 自定义指令\n\n- 旧指令\n\n## 其他\n\n正文\n"

    out = apply_custom_instructions(content, "- 新指令")

    assert "- 新指令\n\n## 其他" in out


def test_apply_custom_instructions_keeps_blank_line_when_removing_the_section() -> None:
    content = "# 指南\n\n## 自定义指令\n\n- 旧指令\n\n## 其他\n\n正文\n"

    out = apply_custom_instructions(content, "")

    assert "## 自定义指令" not in out
    assert "# 指南\n\n## 其他" in out


def test_apply_custom_instructions_removes_the_section_when_cleared() -> None:
    content = "# 行动指南\n\n1. 先读 AGENTS.md\n\n## 自定义指令\n\n- 旧指令\n"

    out = apply_custom_instructions(content, "   ")

    assert "## 自定义指令" not in out
    assert "- 旧指令" not in out
    assert "1. 先读 AGENTS.md" in out
    assert out.endswith("1. 先读 AGENTS.md\n")


class FakeWorkspace:
    """Minimal BackendWorkspace stand-in: text files in a dict."""

    def __init__(self, files: dict[str, str] | None = None) -> None:
        self.files: dict[str, str] = dict(files or {})
        self.writes: list[str] = []

    async def aread_text(self, path: str) -> str | None:
        return self.files.get(path)

    async def awrite_text(self, path: str, content: str, force: bool = False) -> None:
        self.files[path] = content
        self.writes.append(path)

    async def aexists(self, path: str) -> bool:
        return path in self.files


async def test_apply_global_profile_keeps_an_existing_soul_md() -> None:
    workspace = FakeWorkspace({"SOUL.md": "# 内置专家人格\n"})

    await apply_global_profile(workspace, GlobalProfile(persona="# 通用人设\n"))

    assert workspace.files["SOUL.md"] == "# 内置专家人格\n"


async def test_apply_global_profile_creates_soul_md_when_missing() -> None:
    workspace = FakeWorkspace()

    await apply_global_profile(workspace, GlobalProfile(persona="# 通用人设\n"))

    assert workspace.files["SOUL.md"] == "# 通用人设\n"


async def test_apply_global_profile_writes_names_into_user_md() -> None:
    workspace = FakeWorkspace({"USER.md": USER_MD})

    await apply_global_profile(workspace, GlobalProfile(ai_name="小智", user_name="老张"))

    agent_block, user_block = workspace.files["USER.md"].split("## 关于用户")
    assert "- **名字：** 小智" in agent_block
    assert "- **名字：** 老张" in user_block
    assert "- **称呼习惯：** 老赖" in user_block


async def test_apply_global_profile_appends_custom_instructions() -> None:
    workspace = FakeWorkspace({"AGENTS.md": "# 行动指南\n\n1. 先读文件\n"})

    await apply_global_profile(workspace, GlobalProfile(custom_instructions="- 回答先给结论"))

    content = workspace.files["AGENTS.md"]
    assert content.startswith("# 行动指南")
    assert "## 自定义指令" in content
    assert "- 回答先给结论" in content


async def test_apply_global_profile_removes_the_section_when_cleared() -> None:
    workspace = FakeWorkspace({"AGENTS.md": "# 行动指南\n\n## 自定义指令\n\n- 旧指令\n"})

    await apply_global_profile(workspace, GlobalProfile())

    assert "## 自定义指令" not in workspace.files["AGENTS.md"]
    assert "# 行动指南" in workspace.files["AGENTS.md"]


async def test_apply_global_profile_does_not_rewrite_unchanged_files() -> None:
    workspace = FakeWorkspace({"USER.md": USER_MD, "AGENTS.md": "# 行动指南\n"})
    profile = GlobalProfile(ai_name="小智", user_name="老张", custom_instructions="- 先给结论")

    await apply_global_profile(workspace, profile)
    writes_after_first = list(workspace.writes)
    assert sorted(writes_after_first) == ["AGENTS.md", "USER.md"]

    await apply_global_profile(workspace, profile)

    assert workspace.writes == writes_after_first


async def test_apply_global_profile_creates_agents_md_when_missing() -> None:
    workspace = FakeWorkspace()

    await apply_global_profile(workspace, GlobalProfile(custom_instructions="- 先给结论"))

    content = workspace.files["AGENTS.md"]
    assert content.startswith("## 自定义指令")
    assert "- 先给结论" in content


async def test_apply_global_profile_is_idempotent_after_inserting_sections() -> None:
    workspace = FakeWorkspace({"USER.md": "## 关于我（Agent）\n\n- **形态：** AI 助手\n"})
    profile = GlobalProfile(ai_name="小智", user_name="老张")

    await apply_global_profile(workspace, profile)
    written_once = workspace.files["USER.md"]
    writes_after_first = list(workspace.writes)
    assert writes_after_first == ["USER.md"]

    await apply_global_profile(workspace, profile)

    assert workspace.files["USER.md"] == written_once
    assert workspace.writes == writes_after_first
