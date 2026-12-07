#!/usr/bin/env bash
set -euo pipefail

sudo chown vscode:vscode /ephemeral-web/node_modules

# ffmpeg for video transcoding (#77) and its tests, from Debian's packages like the image.
sudo apt-get update
sudo apt-get install -y --no-install-recommends ffmpeg
