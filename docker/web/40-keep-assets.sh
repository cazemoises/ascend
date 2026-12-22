#!/bin/sh
# Copies this version's assets to the volume both colors serve from, so a tab
# opened before a deploy still finds the files it was built with. File names
# carry a content hash: the same name is always the same file.
set -eu
mkdir -p /srv/assets
for src in /usr/share/nginx/html/assets/*; do
  dst="/srv/assets/${src##*/}"
  if [ ! -e "$dst" ]; then
    # Renamed into place: the other color may be serving this directory.
    cp "$src" "$dst.new.$$"
    mv "$dst.new.$$" "$dst"
  fi
  touch "$dst"
done
find /srv/assets -type f -mtime +30 -delete
