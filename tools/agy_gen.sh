#!/usr/bin/env bash
set -euo pipefail
DESC="$1"
OUT="$2"
LOG="${3:-/tmp/agy_bioluminescentdeeptower_$(basename "$OUT" .png).log}"
mkdir -p "$(dirname "$OUT")"
DIR="$(dirname "$OUT")"
ABS_DIR="$(cd "$DIR" && pwd)"
ABS_OUT="$ABS_DIR/$(basename "$OUT")"

PROMPT="generate image: ${DESC}

Save the generated image as a PNG at exactly this absolute path:
${ABS_OUT}

Requirements:
- Create parent directories if needed.
- Overwrite if the file already exists.
- Do not write unrelated files.
- After the file is on disk, print a single line: SAVED: ${ABS_OUT}"

echo "=== agy start $(date -u +%H:%M:%S) -> $ABS_OUT" | tee "$LOG"
set +e
/home/ubuntu/.local/bin/agy --dangerously-skip-permissions \
  --add-dir "$ABS_DIR" \
  --add-dir /home/ubuntu/threejs_bioluminescentdeeptower \
  --print-timeout 8m \
  -p "$PROMPT" >>"$LOG" 2>&1
RC=$?
set -e
echo "agy_rc=$RC" >>"$LOG"

if [[ -s "$ABS_OUT" ]]; then
  echo "OK $ABS_OUT $(wc -c < "$ABS_OUT") bytes"
  exit 0
fi

FOUND="$(find "$ABS_DIR" /home/ubuntu/threejs_bioluminescentdeeptower /tmp /home/ubuntu -maxdepth 5 -type f \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.webp' \) -mmin -15 -printf '%T@ %p\n' 2>/dev/null | sort -nr | head -n 20)"
echo "candidates:" >>"$LOG"
echo "$FOUND" >>"$LOG"
NEWEST="$(echo "$FOUND" | head -n 1 | cut -d' ' -f2-)"
if [[ -n "${NEWEST:-}" && -s "$NEWEST" && "$NEWEST" != "$ABS_OUT" ]]; then
  cp -f "$NEWEST" "$ABS_OUT"
  echo "RELOCATED $NEWEST -> $ABS_OUT"
  exit 0
fi
echo "FAIL $ABS_OUT"
exit 1
