#!/usr/bin/env bash
set -euo pipefail

dist="${1:-dist}"

if [ ! -f "$dist/index.html" ]; then
  echo "Web export check failed: $dist/index.html not found"
  exit 1
fi

failed=0
pages=0
while IFS= read -r -d '' page; do
  pages=$((pages + 1))
  scripts=$(grep -oE '<script[^>]* src="[^"]+"' "$page" | sed -E 's/.* src="([^"]+)"/\1/' || true)
  styles=$(grep -oE '<link[^>]* rel="stylesheet"[^>]*>' "$page" | grep -oE 'href="[^"]+"' | sed -E 's/href="([^"]+)"/\1/' || true)

  if ! grep -qE '^/_expo/static/js/web/index-[^/]+\.js$' <<<"$scripts"; then
    echo "Web export check failed: $page does not reference the app entry bundle"
    failed=1
  fi

  while IFS= read -r ref; do
    case "$ref" in
      /*)
        if [ ! -f "$dist$ref" ]; then
          echo "Web export check failed: $page references $ref, which is not in $dist"
          failed=1
        fi
        ;;
    esac
  done <<<"$scripts"$'\n'"$styles"
done < <(find "$dist" -name '*.html' -print0)

if [ "$failed" -ne 0 ]; then
  exit 1
fi

echo "Web export check passed: $pages HTML files, each loading the app entry bundle, $(du -sh "$dist" | cut -f1) total"
