#!/usr/bin/env bash
# Build a Debian package from the single-file desktop binary.
#
# The package installs the shell binary, a desktop entry and an icon. The
# embedded portable runtime is expanded to ~/.metactl/portable on first start,
# so installing stays fast and the package stays close to the tarball size.
#
# Usage: build-deb.sh <version> [arch] [binary] [icon] [outdir]
#   arch   defaults to amd64
#   binary defaults to the largest executable under desktop/src/bin
#   icon   defaults to desktop/src/build/appicon.png
#   outdir defaults to desktop/src/bin
set -euo pipefail

VER=${1:?usage: build-deb.sh <version> [arch] [binary] [icon] [outdir]}
ARCH=${2:-amd64}
SRC_DIR=$(cd "$(dirname "$0")/../.." && pwd)
BIN=${3:-}
ICON=${4:-$SRC_DIR/build/appicon.png}
OUT=${5:-$SRC_DIR/bin}

PKG=metactl
DISPLAY_NAME=元控智能

# Debian versions must start with a digit. Fail before staging ~350 MB rather
# than let dpkg-deb reject the package at the end.
if [[ ! $VER =~ ^[0-9][A-Za-z0-9.+~-]*$ ]]; then
  echo "invalid Debian version: $VER" >&2
  exit 1
fi

case "$ARCH" in
  amd64|arm64) ;;
  *) echo "unsupported arch: $ARCH (expected amd64 or arm64)" >&2; exit 1 ;;
esac

if [[ -z $BIN ]]; then
  BIN=$(find "$SRC_DIR/bin" -maxdepth 1 -type f -executable -size +100M | head -n1)
fi
[[ -n $BIN && -f $BIN ]] || { echo "no shell binary found under $SRC_DIR/bin" >&2; exit 1; }
[[ -f $ICON ]] || { echo "no icon at $ICON" >&2; exit 1; }

# Refuse to package something that is not a native executable (covers a stray
# zip or shell script that happens to be large and executable).
if [[ $(head -c4 "$BIN" | od -An -tx1 | tr -d ' \n') != 7f454c46 ]]; then
  echo "not an ELF executable: $BIN" >&2
  exit 1
fi

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT

install -d "$stage/DEBIAN" \
           "$stage/opt/$PKG" \
           "$stage/usr/share/applications" \
           "$stage/usr/share/icons/hicolor/512x512/apps"

# mktemp creates the staging root as 0700. dpkg-deb would record that mode for
# the "./" entry and dpkg applies it to / on install.
chmod 0755 "$stage"

# ASCII path on disk, Chinese name only in the desktop entry: the shell does not
# depend on its own file name, and non-ASCII install paths upset some tools.
install -m 0755 "$BIN" "$stage/opt/$PKG/$PKG"
install -m 0644 "$ICON" "$stage/usr/share/icons/hicolor/512x512/apps/$PKG.png"

cat > "$stage/usr/share/applications/$PKG.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=$DISPLAY_NAME
Comment=$DISPLAY_NAME desktop client
Exec=/opt/$PKG/$PKG
Icon=$PKG
Terminal=false
Categories=Utility;
StartupWMClass=metactl
EOF

# The heredoc follows the build umask; a desktop entry should not be group-writable.
chmod 0644 "$stage/usr/share/applications/$PKG.desktop"

# Uninstall entry. The App Center only offers removal for snaps, so the package
# ships its own launcher; pkexec shows the standard system password dialog.
cat > "$stage/usr/share/applications/$PKG-uninstall.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=卸载 $DISPLAY_NAME
Comment=Removes the desktop client; user data in ~/.metactl is kept
Exec=pkexec /usr/libexec/$PKG-uninstall
Icon=$PKG
Terminal=false
Categories=Utility;
EOF
chmod 0644 "$stage/usr/share/applications/$PKG-uninstall.desktop"

install -d "$stage/usr/libexec"
cat > "$stage/usr/libexec/$PKG-uninstall" <<'EOF'
#!/bin/sh
# Runs as root through pkexec.
set -u
pkill -f '/opt/metactl/metactl' 2>/dev/null || true
sleep 1
apt-get remove -y metactl
EOF
chmod 0755 "$stage/usr/libexec/$PKG-uninstall"

if command -v desktop-file-validate >/dev/null 2>&1; then
  desktop-file-validate "$stage/usr/share/applications/$PKG.desktop"
  desktop-file-validate "$stage/usr/share/applications/$PKG-uninstall.desktop"
fi

# dpkg removes the install tree before postrm runs, so both scripts only touch
# shared caches and must never fail the transaction.
for hook in postinst postrm; do
  cat > "$stage/DEBIAN/$hook" <<'EOF'
#!/bin/sh
set -e
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database /usr/share/applications || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t /usr/share/icons/hicolor >/dev/null 2>&1 || true
fi
exit 0
EOF
  chmod 0755 "$stage/DEBIAN/$hook"
done

# DEBIAN/ holds control metadata, not installed bytes.
installed_kb=$(du -sk --exclude=DEBIAN "$stage" | cut -f1)

cat > "$stage/DEBIAN/control" <<EOF
Package: $PKG
Version: $VER
Section: utils
Priority: optional
Architecture: $ARCH
Installed-Size: $installed_kb
Depends: libgtk-4-1, libwebkitgtk-6.0-4
Maintainer: Octop <noreply@example.com>
Description: $DISPLAY_NAME desktop client
 Single-file desktop client with an embedded Python runtime.
 The runtime is expanded to ~/.metactl/portable on first start.
EOF

mkdir -p "$OUT"
deb="$OUT/${PKG}_${VER}_${ARCH}.deb"
dpkg-deb --build --root-owner-group "$stage" "$deb" > /dev/null

printf '%s  %s\n' "$(du -h "$deb" | cut -f1)" "$deb"
