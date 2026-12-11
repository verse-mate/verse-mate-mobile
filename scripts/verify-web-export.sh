#!/usr/bin/env bash
set -euo pipefail

dist="${1:-dist}"
index="$dist/index.html"

if [ ! -f "$index" ]; then
  echo "Web export check failed: $index not found"
  exit 1
fi

scripts=$(grep -oE '<script[^>]* src="[^"]+"' "$index" | sed -E 's/.* src="([^"]+)"/\1/' || true)

if ! grep -qE '^/_expo/static/js/web/index-[^/]+\.js$' <<<"$scripts"; then
  echo "Web export check failed: $index does not reference the app entry bundle"
  exit 1
fi

missing=0
while IFS= read -r src; do
  case "$src" in
    /*)
      if [ ! -f "$dist$src" ]; then
        echo "Web export check failed: $index references $src, which is not in $dist"
        missing=1
      fi
      ;;
  esac
done <<<"$scripts"

if [ "$missing" -ne 0 ]; then
  exit 1
fi

echo "Web export check passed: $(find "$dist" -name '*.html' | wc -l | tr -d ' ') HTML files, $(grep -c . <<<"$scripts") scripts in index.html, $(du -sh "$dist" | cut -f1) total"
