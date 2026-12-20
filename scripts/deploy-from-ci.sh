#!/usr/bin/env bash
# Publishes a release's Android app, run on the server by the GitHub Actions
# workflow. The server and web app are a container, built by image.yml and put
# live from the pass-port admin panel; nothing here touches them.
#
# The workflow's SSH key is pinned to this script in ~/.ssh/authorized_keys
# (command="…/deploy-from-ci.sh",restrict), so that key can do nothing else.
#   SSH_ORIGINAL_COMMAND = "release <version> <build-number>"
#   stdin                = the signed APK
set -euo pipefail

# The container reads this folder and can't write to it.
RELEASES="${INFRAME_RELEASES:-/opt/var/inframe-data/releases}"

read -r action version build extra <<<"${SSH_ORIGINAL_COMMAND:-}" || true
if [[ "${action:-}" != "release" || -n "${extra:-}" ]]; then
  echo "usage: release <version> <build>" >&2
  exit 2
fi
[[ "$version" =~ ^[0-9A-Za-z.+-]{1,40}$ ]] || { echo "bad version" >&2; exit 2; }
[[ "$build" =~ ^[0-9]{1,9}$ ]] || { echo "bad build number" >&2; exit 2; }

[ -d "$RELEASES" ] || { echo "no folder at $RELEASES" >&2; exit 4; }
tmp="$(mktemp "$RELEASES/.inframe-apk.XXXXXX")"
trap 'rm -f "$tmp"' EXIT

cat >"$tmp"
size="$(stat -c %s "$tmp")"
if (( size < 1000000 )); then
  echo "APK is only $size bytes — refusing to publish it" >&2
  exit 3
fi
if [[ "$(head -c 2 "$tmp")" != "PK" ]]; then
  echo "upload is not an APK (zip) file" >&2
  exit 3
fi

echo "==> publishing APK $version ($build), $size bytes"
chmod 644 "$tmp"
mv "$tmp" "$RELEASES/inframe.apk"
trap - EXIT
printf '{"version":"%s","build":%s,"size":%s,"url":"/inframe.apk","publishedAt":"%s"}\n' \
  "$version" "$build" "$size" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"$RELEASES/app-version.json"
echo "published the InFrame $version app (build $build). Deploy v$version from the admin panel."
