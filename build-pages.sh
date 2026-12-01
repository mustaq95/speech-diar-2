#!/bin/sh
# Wrap the artifact pages (which omit <!doctype>/<head>) into standalone documents for GitHub Pages.
set -e
wrap() { { printf '<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0b1110"></head>\n<body style="margin:0">\n'; cat "$1"; printf '\n</body>\n</html>\n'; } > "$2"; }
wrap app.html docs/index.html
wrap basit.html docs/basit.html
