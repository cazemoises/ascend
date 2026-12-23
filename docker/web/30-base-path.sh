#!/bin/sh
# The same image serves /ascend/ and, in homologação, /ascend-hom/. Only
# index.html knows the path: everything else is relative to it or reads it
# from there (web/src/lib/base.ts).
set -eu
if [ -n "${ASCEND_BASE:-}" ]; then
  sed -i "s#/ascend/#$ASCEND_BASE/#g" /usr/share/nginx/html/index.html
fi
