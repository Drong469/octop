#!/usr/bin/env bash
# Assemble a relocatable green portable zip for one platform.
#
# Prerequisites:
#   bash desktop/portable/bootstrap-runtime.sh <plat>
#   make build-frontend   # recommended (dashboard inside wheel)
#
# Usage:
#   bash desktop/portable/package.sh                # host platform (online install)
#   bash desktop/portable/package.sh darwin-arm64
#   OCTOP_GREEN_OFFLINE=1 bash desktop/portable/package.sh   # require local wheels
#
# Layout of each zip:
#   Octop-<plat>/
#     runtime/     portable CPython
#     packages/    site-packages (uv --target, relocatable)
#     start.sh / start.bat
#     README.txt
#
# Public filename is Octop-portable-<plat>-<version>.zip (see portable_zip_basename).
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=desktop/portable/_common.sh
source "${REPO_ROOT}/desktop/portable/_common.sh"

TEMPLATES="${REPO_ROOT}/desktop/portable/templates"
require_uv

build_octop_wheel() {
  local wheel_dir="$1"
  mkdir -p "$wheel_dir"
  # Drop previous local octop wheels so we pick the fresh build.
  find "$wheel_dir" -maxdepth 1 -type f -name 'octop-*.whl' -delete 2>/dev/null || true
  if [[ ! -f "${REPO_ROOT}/src/octop/dashboard/index.html" ]]; then
    echo "[package] WARNING: dashboard not built (src/octop/dashboard/index.html missing)." >&2
    echo "  Run: make build-frontend" >&2
  fi
  echo "[package] building octop wheel → ${wheel_dir}" >&2
  uv build --wheel --out-dir "$wheel_dir" "$REPO_ROOT" >&2
  local whl
  whl="$(ls -1 "${wheel_dir}"/octop-*.whl 2>/dev/null | sort | tail -1 || true)"
  if [[ -z "$whl" ]]; then
    echo "[package] failed to build octop-*.whl" >&2
    exit 1
  fi
  # stdout: wheel path only (captured by caller)
  echo "$whl"
}

wheel_cache_usable() {
  local wheel_dir="$1"
  local count
  count="$(find "$wheel_dir" -maxdepth 1 -type f -name '*.whl' 2>/dev/null | wc -l | tr -d ' ')"
  # Need octop + a reasonable set of deps.
  [[ "${count:-0}" -ge 10 ]] &&
    compgen -G "${wheel_dir}/uv-${GREEN_UV_VERSION}-*.whl" >/dev/null
}

# Copy pywin32 DLLs beside portable python.exe so ``import pywintypes`` works.
fix_windows_pywin32() {
  local staging="$1"
  local dll_src="${staging}/packages/pywin32_system32"
  local runtime="${staging}/runtime"
  if [[ ! -d "$dll_src" ]]; then
    echo "[package] pywin32_system32 missing under packages/ — was pywin32 installed?" >&2
    return 1
  fi
  local f
  local copied=0
  for f in "$dll_src"/pywintypes*.dll "$dll_src"/pythoncom*.dll; do
    [[ -f "$f" ]] || continue
    cp -f "$f" "$runtime/"
    copied=$((copied + 1))
  done
  if [[ "$copied" -eq 0 ]]; then
    echo "[package] no pywintypes/pythoncom DLLs found in ${dll_src}" >&2
    return 1
  fi
  echo "[package] copied ${copied} pywin32 DLL(s) → runtime/"
  return 0
}

# Precompile bytecode into packages/. Without this the customer's first launch
# spends ~59s compiling ~20k modules while the splash screen is up (plan 002/O1).
# Only valid for same-platform staging: a cross-assembled tree belongs to another
# OS/ABI and its .pyc would be unusable (or wrong).
compile_staged_packages() {
  local plat="$1"
  local staging="$2"
  local host
  host="$(host_plat)"
  if [[ "$plat" != "$host" ]]; then
    echo "[package] ${plat}: skipping bytecode precompile (cross assemble on ${host})" >&2
    return 0
  fi
  local py
  py="$(runtime_python "${staging}/runtime")"
  if [[ ! -x "$py" && ! -f "$py" ]]; then
    echo "[package] ${plat}: WARNING bytecode precompile skipped — no interpreter at ${py}" >&2
    return 0
  fi
  echo "[package] ${plat}: precompiling boot-path bytecode → packages/" >&2
  local started elapsed
  local scratch_home
  scratch_home="$(mktemp -d)"
  started="$(date +%s)"
  OCTOP_HOME="$scratch_home" "$py" "${REPO_ROOT}/desktop/portable/compile_boot_path.py" \
    "${staging}/packages" || {
    echo "[package] ${plat}: WARNING boot-path precompile failed — first launch will compile those modules" >&2
  }
  # The scratch home only holds compile caches; a failed delete must not abort
  # packaging (sandboxed shells may refuse to remove it).
  rm -rf "$scratch_home" || true
  elapsed=$(( $(date +%s) - started ))
  echo "[package] ${plat}: bytecode precompiled in ${elapsed}s" >&2
}

# Drop vendor payloads we do not ship (plan 008). Mandatory: a silent skip would
# let the size creep back.
prune_vendor_payloads() {
  local plat="$1"
  local staging="$2"
  local py
  py="$(runtime_python "${staging}/runtime")"
  if [[ ! -x "$py" && ! -f "$py" ]]; then
    echo "[package] ${plat}: ERROR no interpreter for vendor prune (${py})" >&2
    exit 1
  fi
  echo "[package] ${plat}: pruning vendor payloads (botocore data)" >&2
  if ! OCTOP_GREEN="${staging}" "$py" "${REPO_ROOT}/desktop/portable/prune_vendor.py" \
    "${staging}/packages"; then
    echo "[package] ${plat}: ERROR vendor prune failed" >&2
    exit 1
  fi
}

# Archive bulky pure-Python optional SDKs (e.g. lark_oapi) into single
# zip archives before zip_modules.py scans packages/, preventing duplicate
# packaging and cutting >10k loose files from the green zip (003 S6).
archive_staged_packages() {
  local plat="$1"
  local staging="$2"
  local host
  host="$(host_plat)"
  if [[ "$plat" != "$host" ]]; then
    echo "[package] ${plat}: skipping archive_packages (cross assemble on ${host})" >&2
    return 0
  fi
  local py
  py="$(runtime_python "${staging}/runtime")"
  if [[ ! -x "$py" && ! -f "$py" ]]; then
    echo "[package] ${plat}: ERROR no interpreter for archive_packages (${py})" >&2
    exit 1
  fi
  echo "[package] ${plat}: archiving standalone pure-Python packages" >&2
  if ! "$py" "${REPO_ROOT}/desktop/portable/archive_packages.py" "${staging}/packages"; then
    echo "[package] ${plat}: ERROR archive_packages failed" >&2
    exit 1
  fi
}

# Pack the startup path into packages/modules.zip (plan 007). Mandatory on the
# host platform: without the archive a cold start pays per module file, which is
# the dominant cost when a third-party antivirus is installed. Cross-assembled
# trees are skipped — their .pyc would carry the wrong magic.
zip_staged_packages() {
  local plat="$1"
  local staging="$2"
  local host
  host="$(host_plat)"
  if [[ "$plat" != "$host" ]]; then
    echo "[package] ${plat}: skipping modules.zip (cross assemble on ${host})" >&2
    return 0
  fi
  local py
  py="$(runtime_python "${staging}/runtime")"
  if [[ ! -x "$py" && ! -f "$py" ]]; then
    echo "[package] ${plat}: ERROR no interpreter for modules.zip (${py})" >&2
    exit 1
  fi
  echo "[package] ${plat}: packing boot path → packages/modules.zip" >&2
  if ! "$py" "${REPO_ROOT}/desktop/portable/zip_modules.py" "${staging}/packages"; then
    echo "[package] ${plat}: ERROR modules.zip failed" >&2
    exit 1
  fi
}

# Stage the bundled embedding model at the green root (plan/v0.1c/005). It must
# NOT live under packages/ (that directory is on sys.path) and stays out of
# modules.zip; the desktop shell unpacks non-packages entries itself, and one
# 95 MB file costs about half a second there.
stage_embedding_model() {
  local plat="$1"
  local staging="$2"
  local py=""
  if [[ "$plat" == "$(host_plat)" ]]; then
    py="$(runtime_python "${staging}/runtime")"
  else
    py="$(command -v python3 || command -v python || true)"
  fi
  if [[ -z "$py" || ( ! -x "$py" && ! -f "$py" ) ]]; then
    echo "[package] ${plat}: ERROR no interpreter for embedding staging" >&2
    exit 1
  fi
  echo "[package] ${plat}: staging embedding model ${GREEN_EMBEDDING_MODEL}" >&2
  if ! "$py" "${REPO_ROOT}/desktop/portable/stage_embedding_model.py" \
    --model "${GREEN_EMBEDDING_MODEL}" \
    --dest "${staging}/embedding_models" \
    --cache "${GREEN_CACHE}/embedding"; then
    echo "[package] ${plat}: ERROR embedding model staging failed" >&2
    exit 1
  fi
}

assemble_one() {
  local plat="$1"
  local runtime="${GREEN_RUNTIMES}/${plat}"
  local wheel_dir="${GREEN_WHEELS}/${plat}"
  local staging="${GREEN_RELEASE}/Octop-${plat}"
  local zip_path="${GREEN_RELEASE}/$(portable_zip_basename "$plat")"
  local pyplat

  if ! pyplat="$(uv_platform "$plat")"; then
    echo "unknown platform: $plat" >&2
    exit 1
  fi

  if [[ ! -d "$runtime" ]]; then
    echo "[package] missing runtime ${runtime}" >&2
    echo "  Run: bash desktop/portable/bootstrap-runtime.sh ${plat}" >&2
    exit 1
  fi

  mkdir -p "$wheel_dir" "$GREEN_RELEASE" "$GREEN_ROOT"
  local octop_whl
  octop_whl="$(build_octop_wheel "$wheel_dir")"

  local req_file="${GREEN_ROOT}/requirements-${plat}.txt"
  echo "[package] ${plat}: exporting frozen deps → ${req_file}" >&2
  local export_args=( --project "$REPO_ROOT" --frozen --no-dev --no-emit-project --no-hashes )
  if green_local_embedding_enabled "$plat"; then
    export_args+=( --extra local-embedding )
  fi
  uv export "${export_args[@]}" -o "$req_file" >/dev/null
  # Online --target upgrades need uv to reuse the bundled dependencies. pip
  # ignores installed packages with --target and resolves/downloads them again.
  echo "uv==${GREEN_UV_VERSION}" >> "$req_file"

  # Platform-specific pins / exclusions (see write_green_overrides in _common.sh).
  local override_file=""
  override_file="$(write_green_overrides "$plat" || true)"
  if [[ -n "$override_file" ]]; then
    echo "[package] ${plat}: using overrides → ${override_file}" >&2
    cat "$override_file" >&2 || true
  fi

  echo "[package] ${plat}: staging → ${staging}"
  rm -rf "$staging"
  mkdir -p "${staging}/packages"
  cp -a "$runtime" "${staging}/runtime"

  # onnxruntime links MSVCP140(.|_1).dll, which python-build-standalone does not
  # ship. Stage the redistributable copies; the app loads them only when a plain
  # import fails, so hosts that already have the runtime are unaffected.
  if [[ "$plat" == windows-* ]]; then
    local vc_dir="${REPO_ROOT}/desktop/portable/vendor/vc_runtime/${plat}"
    if [[ ! -f "${vc_dir}/msvcp140.dll" || ! -f "${vc_dir}/msvcp140_1.dll" ]]; then
      echo "[package] ${plat}: ERROR bundled VC runtime missing under ${vc_dir}" >&2
      exit 1
    fi
    mkdir -p "${staging}/runtime/vc_runtime"
    cp -a "${vc_dir}/." "${staging}/runtime/vc_runtime/"
  fi

  local common_args=(
    --target "${staging}/packages"
    --python-platform "$pyplat"
    --python-version 3.12
    # Never compile cryptography from sdist: on Intel macOS that links
    # Homebrew OpenSSL and breaks portable zips on machines without brew.
    --only-binary cryptography
  )
  if [[ -n "$override_file" ]]; then
    common_args+=( --overrides "$override_file" )
  fi
  local offline_args=()
  local host
  host="$(host_plat)"
  echo "[package] ${plat}: host=${host} RUNNER_ARCH=${RUNNER_ARCH:-} GREEN_HOST_PLAT=${GREEN_HOST_PLAT:-}" >&2

  # Last-resort correction: packaging windows-arm64 while shell looks amd64, but
  # Actions/toolcache clearly provides ARM64 (matches the failing CI symptom).
  if [[ "$plat" == "windows-arm64" && "$host" == "windows-amd64" ]]; then
    local py_arch=""
    py_arch="$(python_machine_arch 2>/dev/null || true)"
    if [[ "${RUNNER_ARCH:-}" == "ARM64" || "$py_arch" == "arm64" ]]; then
      echo "[package] ${plat}: overriding host windows-amd64 → windows-arm64 (RUNNER_ARCH=${RUNNER_ARCH:-} python=${py_arch:-unknown})" >&2
      host=windows-arm64
    fi
  fi

  # uv pip resolves against the host interpreter. macOS /usr/bin/python3 is
  # often Xcode 3.9, which cannot satisfy octop's requires-python >=3.12.
  if [[ "$plat" == "$host" ]]; then
    local install_python
    install_python="$(runtime_python "${staging}/runtime")"
    if [[ ! -x "$install_python" && ! -f "$install_python" ]]; then
      echo "[package] portable python missing: ${install_python}" >&2
      exit 1
    fi
    echo "[package] ${plat}: resolving with ${install_python}" >&2
    common_args+=( --python "$install_python" )
  else
    uv python install 3.12 >/dev/null
    echo "[package] ${plat}: resolving with uv-managed CPython 3.12" >&2
    common_args+=( --python 3.12 )
  fi

  # Cross-platform: refuse compiling sdists on the host (wrong ABI). Prefer
  # binary wheels only; for Linux use desktop/portable/package-linux-docker.sh.
  if [[ "$plat" != "$host" ]]; then
    common_args+=( --only-binary ":all:" )
    echo "[package] ${plat}: cross-assemble from ${host} (binary wheels only)" >&2
  fi

  if [[ "${OCTOP_GREEN_OFFLINE:-0}" == "1" ]]; then
    if ! wheel_cache_usable "$wheel_dir"; then
      echo "[package] OCTOP_GREEN_OFFLINE=1 but wheels cache incomplete (requires uv==${GREEN_UV_VERSION}): ${wheel_dir}" >&2
      echo "  Run: bash desktop/portable/vendor-wheels.sh ${plat}" >&2
      exit 1
    fi
    echo "[package] ${plat}: offline install from ${wheel_dir}"
    offline_args+=( --no-index --find-links "$wheel_dir" )
  elif wheel_cache_usable "$wheel_dir"; then
    echo "[package] ${plat}: install preferring local wheels (+ PyPI fallback)"
    offline_args+=( --find-links "$wheel_dir" )
  else
    echo "[package] ${plat}: online install from locked requirements"
  fi

  # Install locked deps first, then the local octop wheel without re-resolving deps.
  # bash 3.2 + set -u: empty array expansion is unbound — branch explicitly.
  set +e
  if [[ ${#offline_args[@]} -gt 0 ]]; then
    uv pip install "${common_args[@]}" "${offline_args[@]}" -r "$req_file"
    status=$?
    if [[ $status -eq 0 ]]; then
      uv pip install "${common_args[@]}" "${offline_args[@]}" --no-deps "$octop_whl"
      status=$?
    fi
  else
    uv pip install "${common_args[@]}" -r "$req_file"
    status=$?
    if [[ $status -eq 0 ]]; then
      uv pip install "${common_args[@]}" --no-deps "$octop_whl"
      status=$?
    fi
  fi
  # Windows markers: ensure pywin32 landed (mcp needs pywintypes).
  if [[ $status -eq 0 && "$plat" == windows-* ]]; then
    if [[ ! -d "${staging}/packages/pywin32_system32" ]]; then
      echo "[package] ${plat}: pywin32 missing — installing explicitly" >&2
      if [[ ${#offline_args[@]} -gt 0 ]]; then
        uv pip install "${common_args[@]}" "${offline_args[@]}" pywin32
      else
        uv pip install "${common_args[@]}" pywin32
      fi
      status=$?
    fi
  fi
  set -e
  if [[ $status -ne 0 ]]; then
    echo "[package] install failed for ${plat} (exit ${status})" >&2
    if [[ "$plat" != "$host" && "$plat" == linux-* ]]; then
      echo "  Tip: build Linux zips in Docker:" >&2
      echo "    bash desktop/portable/package-linux-docker.sh ${plat}" >&2
    elif [[ "$plat" != "$host" && "$plat" == windows-* ]]; then
      echo "  Tip: build Windows zips on a Windows host (or CI):" >&2
      echo "    make -f desktop/portable/Makefile green GREEN_PLAT=${plat}" >&2
    fi
    exit "$status"
  fi

  # Internal packages are reviewed as a set; do not let a resolver or a cached
  # wheel silently move the packaged runtime to another harness release.
  local pkg expected metadata
  for pkg in octop-harness octop-memory octop-gateway octop-browser; do
    expected="$(sed -n "s/^${pkg}==//p" "$req_file" | head -1 | tr -d '\r')"
    if [[ -z "$expected" ]]; then
      continue
    fi
    metadata="${staging}/packages/${pkg//-/_}-${expected}.dist-info/METADATA"
    if [[ ! -f "$metadata" ]]; then
      echo "[package] ${plat}: expected ${pkg}==${expected} in green packages" >&2
      exit 1
    fi
  done

  cp "${TEMPLATES}/start.sh" "${staging}/start.sh"
  cp "${TEMPLATES}/start.bat" "${staging}/start.bat"
  cp "${TEMPLATES}/launch.py" "${staging}/launch.py"
  cp "${TEMPLATES}/README.txt" "${staging}/README.txt"
  chmod +x "${staging}/start.sh"

  # Windows: pywin32 DLLs must be findable next to python.exe (or on PATH).
  # --target installs leave them under packages/pywin32_system32 only.
  if [[ "$plat" == windows-* ]]; then
    fix_windows_pywin32 "$staging" || {
      echo "[package] WARNING: pywin32 DLL fix failed — Windows runtime may miss pywintypes" >&2
    }
  fi

  # Bundle OfficeCLI beside the portable interpreter: launch.py puts runtime/ on
  # PATH, so agent shells can call `officecli` directly (see office-suite skill).
  if [[ "$plat" == windows-* ]]; then
    local officecli_bin="${OFFICECLI_WIN_BIN:-${REPO_ROOT}/.artifacts/officecli/officecli.exe}"
    if [[ -f "$officecli_bin" ]]; then
      cp -f "$officecli_bin" "${staging}/runtime/officecli.exe"
      echo "[package] ${plat}: bundled OfficeCLI → runtime/officecli.exe" >&2
    else
      echo "[package] WARNING: OfficeCLI binary not found at ${officecli_bin} — office-suite skill will be non-functional" >&2
    fi
  fi

  if green_local_embedding_enabled "$plat"; then
    stage_embedding_model "$plat" "$staging"
  fi

  # macOS: reject Homebrew-linked native extensions before zipping.
  verify_no_homebrew_dylibs "${staging}/packages" "$plat"

  compile_staged_packages "$plat" "$staging"
  prune_vendor_payloads "$plat" "$staging"
  archive_staged_packages "$plat" "$staging"
  zip_staged_packages "$plat" "$staging"

  local build_id="${OCTOP_BUILD_ID:-}"
  if [[ -z "${build_id}" && -n "${GITHUB_SHA:-}" ]]; then
    build_id="${GITHUB_SHA:0:12}"
  fi
  if [[ -z "${build_id}" ]]; then
    build_id="$(git -C "${REPO_ROOT}" rev-parse --short=12 HEAD 2>/dev/null || date -u +%Y%m%d%H%M%S)"
  fi
  if [[ -d "${REPO_ROOT}/.git" ]] && ! git -C "${REPO_ROOT}" diff --quiet --ignore-submodules -- 2>/dev/null; then
    build_id="${build_id}-dirty"
  fi

  {
    echo "platform=${plat}"
    echo "python=${PBS_PY}"
    echo "pbs_tag=${PBS_TAG}"
    sed -n 's/^version[[:space:]]*=[[:space:]]*"\([^"]*\)".*/octop_version=\1/p' \
      "${REPO_ROOT}/pyproject.toml" | head -1
    echo "build_id=${build_id}"
  } > "${staging}/VERSION.txt"

  rm -f "$zip_path"
  echo "[package] ${plat}: zipping → ${zip_path}"
  local zip_name zip_stem
  zip_name="$(basename "$zip_path")"
  zip_stem="${zip_name%.zip}"
  (
    cd "$GREEN_RELEASE"
    if command -v zip >/dev/null 2>&1; then
      zip -qry "$zip_name" "Octop-${plat}"
    else
      # Windows runners often have `python` but not `python3` / `zip`.
      py=""
      if command -v python3 >/dev/null 2>&1; then
        py=python3
      elif command -v python >/dev/null 2>&1; then
        py=python
      fi
      if [[ -z "$py" ]]; then
        echo "[package] need zip or python to create archive" >&2
        exit 1
      fi
      "$py" -c "import shutil; shutil.make_archive('${zip_stem}', 'zip', '.', 'Octop-${plat}')"
    fi
  )
  echo "[package] wrote ${zip_path}"
}

main() {
  local plat="${1:-}"
  if [[ -z "$plat" ]]; then
    plat="$(host_plat)"
  fi
  if ! is_known_plat "$plat"; then
    echo "unknown platform: $plat (known: ${ALL_PLATS[*]})" >&2
    exit 1
  fi
  assemble_one "$plat"
}

main "${1:-}"
