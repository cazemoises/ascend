#!/bin/sh
# The same image serves any address: "/ascend" (the default), "/ascend-hom", or
# "/" on a domain of its own. Only index.html knows which: everything else is
# relative to it or reads it from there (web/src/lib/base.ts).
set -eu
index=/usr/share/nginx/html/index.html
if [ -n "${ASCEND_BASE:-}" ]; then
  sed -i "s#/ascend/#${ASCEND_BASE%/}/#g" "$index"
fi
if [ -n "${ASCEND_ENV:-}" ]; then
  sed -i "s#name=\"ascend-env\" content=\"production\"#name=\"ascend-env\" content=\"$ASCEND_ENV\"#" "$index"
fi
