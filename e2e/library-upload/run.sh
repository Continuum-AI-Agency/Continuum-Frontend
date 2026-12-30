#!/usr/bin/env bash
# Runs the upload suite on Cloud Build for a commit (default: HEAD). Only what it needs is sent.
#   bash e2e/library-upload/run.sh [commit] [part of a test's name]
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
commit=$(git rev-parse "${1:-HEAD}")
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
git archive "$commit" src messages packages package.json bun.lock bunfig.toml bun-test-setup.ts tsconfig.json e2e/library-upload | tar -x -C "$dir"
echo "$commit" > "$dir/COMMIT"
gcloud builds submit "$dir" --config "$dir/e2e/library-upload/cloudbuild.yaml" \
  --substitutions "_ONLY=${2:-}"
