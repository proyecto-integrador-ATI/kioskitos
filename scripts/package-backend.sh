#!/usr/bin/env bash
# Builds the zip that is uploaded to Elastic Beanstalk ("Upload and deploy"): the backend/
# folder of the current commit, with the Dockerfile at the root of the zip. Only committed
# files go in, so bin/, obj/ and .env files never reach AWS.
#
# Usage: scripts/package-backend.sh            -> dist/kioskitos-backend-<commit>.zip
#        OUTPUT_DIR=/tmp scripts/package-backend.sh
set -euo pipefail

repo_root="$(git rev-parse --show-toplevel)"
cd "$repo_root"

if [[ -n "$(git status --porcelain -- backend)" ]]; then
  echo "warning: backend/ has uncommitted changes; they are NOT included in the zip." >&2
fi

output_dir="${OUTPUT_DIR:-dist}"
mkdir -p "$output_dir"
output="$output_dir/kioskitos-backend-$(git rev-parse --short HEAD).zip"

git archive --format=zip --output "$output" HEAD:backend
echo "$output"
