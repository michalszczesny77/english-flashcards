#!/usr/bin/env bash
# Zatrzymuje stos odpalony przez start.sh.
set -uo pipefail

LOG_DIR="$HOME/Library/Logs/angielski-fiszki"
PID_FILE="$LOG_DIR/dev.pid"

if [ -f "$PID_FILE" ]; then
  PID="$(cat "$PID_FILE")"
  # concurrently -k dostaje SIGTERM i sam sprzata oba procesy potomne.
  if kill "$PID" 2>/dev/null; then
    echo "zatrzymane (pid $PID)"
  else
    echo "proces $PID juz nie zyje"
  fi
  rm -f "$PID_FILE"
else
  echo "brak pliku pid, nic nie bylo odpalone przez start.sh"
fi
