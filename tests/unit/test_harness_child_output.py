"""Guard the shell-tool output decoding we rely on from octop-harness.

Up to 1.0.4 ``LocalShellBackend.execute`` called ``subprocess.run(text=True)``,
so child output was decoded with the host ANSI code page (cp936 on a Chinese
Windows). Anything that writes UTF-8 — the office document CLI, ``python -c``
with an explicit buffer write, ``git`` — raised inside the pipe reader thread,
where the error is swallowed: the tool call reported success with an empty
stdout. 1.0.5 replaced it with ``decode_child_output``, which tries UTF-8, then
the locale code page, then GBK, and never raises.

These tests fail on 1.0.4 and older, so a dependency bump that loses the fix
cannot pass unnoticed.
"""

from __future__ import annotations

import pytest

pytest.importorskip("octop_harness")


def _decode(raw: bytes) -> str:
    from octop_harness.backends.local_shell import decode_child_output

    return decode_child_output(raw)


def test_decodes_utf8_child_output() -> None:
    assert _decode("中文输出 ok".encode()) == "中文输出 ok"


def test_decodes_console_codepage_child_output() -> None:
    # ``cmd`` builtins and Python without PYTHONIOENCODING emit the code page.
    assert _decode("中文输出 ok".encode("gbk")) == "中文输出 ok"


def test_keeps_ascii_around_multibyte_output() -> None:
    payload = b"hello " + "中文".encode() + b" bye"
    assert _decode(payload) == "hello 中文 bye"


def test_empty_and_plain_ascii_output() -> None:
    assert _decode(b"") == ""
    assert _decode(b"plain ascii") == "plain ascii"


def test_already_decoded_text_passes_through() -> None:
    assert _decode("已经是字符串") == "已经是字符串"


def test_undecodable_bytes_do_not_raise() -> None:
    # A replacement character is acceptable; an exception is not, because it is
    # what turned the whole tool output into "<no output>".
    assert _decode(b"\xff\xfe\x00bad") != ""
