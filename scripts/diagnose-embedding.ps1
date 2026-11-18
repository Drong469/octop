<#
.SYNOPSIS
    Collect evidence about the bundled ONNX embedding model on an installed client.

.DESCRIPTION
    Read-only. Runs the app's own bundled CPython, so it reproduces exactly what
    the backend sees: architecture, fastembed/onnxruntime import, model files,
    and a real load with a hard 60s watchdog (a stalled native call dumps its
    stack instead of hanging the console).

    Use it on a machine where the knowledge-base "detect" button spins forever.
    The output file next to this script is what to send back.

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File diagnose-embedding.ps1
#>

$ErrorActionPreference = 'Stop'

$root = if ($env:OCTOP_HOME) { $env:OCTOP_HOME } else { Join-Path $env:USERPROFILE '.metactl' }
$py = Join-Path $root 'portable\runtime\python.exe'
if (-not (Test-Path $py)) {
    Write-Host "bundled python not found: $py" -ForegroundColor Red
    Write-Host 'Start the app once so it extracts the runtime, or set OCTOP_HOME.' -ForegroundColor Yellow
    exit 1
}

$outFile = Join-Path $PSScriptRoot ("diagnose-embedding-{0}.txt" -f $env:COMPUTERNAME)
$work = Join-Path $env:TEMP 'diagnose-embedding.py'

$script = @'
import json
import os
import platform
import site
import sys
import time
import traceback
from pathlib import Path

# Mirror launch.py: the bundled interpreter does not see packages/ on its own,
# and the zip holds the boot-path modules.
ROOT = Path(sys.executable).resolve().parent.parent
os.environ.setdefault("OCTOP_GREEN_ROOT", str(ROOT))
packages = ROOT / "packages"
site.addsitedir(str(packages))
modules_zip = packages / "modules.zip"
if modules_zip.is_file():
    try:
        sys.path.insert(sys.path.index(str(packages)), str(modules_zip))
    except ValueError:
        sys.path.insert(0, str(modules_zip))
dll_dir = packages / "pywin32_system32"
if dll_dir.is_dir() and hasattr(os, "add_dll_directory"):
    os.add_dll_directory(str(dll_dir))

MODEL = "BAAI/bge-small-zh-v1.5"


def head(title):
    print("\n=== %s ===" % title)


def safe(label, fn):
    try:
        print("%-22s %s" % (label, fn()))
    except Exception as exc:
        print("%-22s FAILED %s: %s" % (label, type(exc).__name__, exc))


head("host")
print("machine            ", platform.machine())
print("platform           ", platform.platform())
print("python             ", sys.version.replace("\n", " "))
print("executable         ", sys.executable)
print("OCTOP_GREEN_ROOT   ", __import__("os").environ.get("OCTOP_GREEN_ROOT"))

head("dependencies")
safe("fastembed", lambda: __import__("fastembed").__version__)
safe("onnxruntime", lambda: __import__("onnxruntime").__version__)
safe("onnx providers", lambda: __import__("onnxruntime").get_available_providers())
safe("tokenizers", lambda: __import__("tokenizers").__version__)
safe("huggingface_hub", lambda: __import__("huggingface_hub").__version__)
safe("py_rust_stemmers", lambda: (__import__("py_rust_stemmers") and "import ok"))

head("model files")
green = Path(__import__("os").environ.get("OCTOP_GREEN_ROOT") or (Path(sys.executable).parent.parent))
bundled = green / "embedding_models"
print("bundled dir        ", bundled, "exists=", bundled.is_dir())
if bundled.is_dir():
    onnx = sorted(bundled.rglob("*.onnx"))
    print("onnx files         ", len(onnx))
    for p in onnx:
        print("  %-70s %10d bytes" % (str(p.relative_to(bundled)), p.stat().st_size))
    for ref in sorted(bundled.rglob("refs/main")):
        raw = ref.read_text(encoding="utf-8", errors="replace")
        print("refs/main          ", ref.relative_to(bundled), "->", repr(raw))
user = Path(__import__("os").environ.get("USERPROFILE", "")) / ".metactl" / "embedding_models"
print("user cache         ", user, "exists=", user.is_dir())
if user.is_dir():
    for p in sorted(user.rglob("*.onnx")):
        print("  user.onnx %-60s %10d bytes" % (str(p.relative_to(user)), p.stat().st_size))

head("load test (60s watchdog)")
import faulthandler

faulthandler.dump_traceback_later(60, exit=True)
started = time.perf_counter()
try:
    from fastembed import TextEmbedding

    model = TextEmbedding(model_name=MODEL, cache_dir=str(bundled), local_files_only=True)
    print("session built in   %.1fs" % (time.perf_counter() - started))
    t2 = time.perf_counter()
    vec = list(model.embed(["diagnose"]))[0]
    print("first encode       %.1fs, dim=%d" % (time.perf_counter() - t2, len(vec)))
except Exception as exc:
    print("LOAD FAILED        %s: %s" % (type(exc).__name__, exc))
    traceback.print_exc()
finally:
    faulthandler.cancel_dump_traceback_later()

print("\n=== done ===")
'@

$script | Out-File -FilePath $work -Encoding utf8

Write-Host "runtime : $py"
Write-Host "output  : $outFile"
Write-Host ''

$env:PYTHONIOENCODING = 'utf-8'
& $py $work 2>&1 | Tee-Object -FilePath $outFile

Write-Host ''
Write-Host "saved to $outFile" -ForegroundColor Green
