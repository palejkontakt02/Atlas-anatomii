#!/usr/bin/env bash
# Kompresja build/raw/<system>.glb → public/models/<system>.glb (Meshopt, bez łączenia węzłów).
# Jeśli jest build/raw/<system>.vp.glb (pipeline/vertex_pass.mjs: spawanie, okluzja), bierzemy go.
# Użycie: pipeline/compress.sh [system ...]   (domyślnie wszystkie)
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p public/models
SYSTEMS=("$@"); [ ${#SYSTEMS[@]} -eq 0 ] && SYSTEMS=(bones joints muscles vessels nerves organs)
# Dodatkowe uproszczenie dla warstw przekraczających budżet (cel: ≤ 20 MB, bones ≤ 8 MB).
declare -A RATIO=( [muscles]=0.5 [nerves]=0.6 )
for s in "${SYSTEMS[@]}"; do
  extra=()
  if [ -n "${RATIO[$s]:-}" ]; then extra=(--simplify-ratio "${RATIO[$s]}"); fi
  src="build/raw/$s.glb"
  if [ -f "build/raw/$s.vp.glb" ]; then
    if [ "build/raw/$s.glb" -nt "build/raw/$s.vp.glb" ]; then
      echo "build/raw/$s.vp.glb jest starszy niż eksport: uruchom najpierw npm run vertex-pass" >&2; exit 1
    fi
    src="build/raw/$s.vp.glb"
  fi
  npx gltf-transform optimize "$src" "public/models/$s.glb" \
    --compress meshopt --join false --instance false --flatten false \
    --texture-compress false --palette false --simplify-error 0.0005 "${extra[@]}"
  ls -l "public/models/$s.glb"
done
