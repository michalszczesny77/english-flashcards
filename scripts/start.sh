#!/usr/bin/env bash
# Odpala caly stos (serwer tlumaczen + strone) i otwiera localhosta w przegladarce.
# Mozna wolac wielokrotnie: jesli stos juz chodzi, tylko otwiera karte.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WWW_PORT="${WWW_PORT:-5173}"
API_PORT="${PORT:-8791}"
URL="http://localhost:${WWW_PORT}"
LOG_DIR="$HOME/Library/Logs/angielski-fiszki"
LOG="$LOG_DIR/dev.log"
PID_FILE="$LOG_DIR/dev.pid"

# Apka odpalona ze Spotlighta nie czyta profilu shella, wiec dostaje goly PATH
# bez node. Dokladamy typowe miejsca instalacji recznie.
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"

mkdir -p "$LOG_DIR"

log() {
  printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" | tee -a "$LOG"
}

fail() {
  log "BLAD: $1"
  if [ ! -t 1 ]; then
    osascript -e "display dialog \"angfiszki nie wystartowaly.\n\n$1\n\nLog: $LOG\" buttons {\"OK\"} with icon stop" >/dev/null 2>&1
  fi
  exit 1
}

alive() {
  curl -fsS -o /dev/null --max-time 2 "$URL" 2>/dev/null
}

if alive; then
  log "stos juz chodzi, otwieram $URL"
  open "$URL"
  exit 0
fi

command -v node >/dev/null 2>&1 || fail "nie znalazlem node. Zainstaluj: brew install node"
cd "$ROOT" || fail "nie ma katalogu projektu: $ROOT"

if [ ! -d node_modules ]; then
  log "pierwsze uruchomienie, instaluje zaleznosci (to potrwa chwile)"
  npm install >>"$LOG" 2>&1 || fail "npm install nie przeszlo, zobacz log"
fi

log "startuje serwer (port $API_PORT) i strone (port $WWW_PORT)"
nohup npm run dev >>"$LOG" 2>&1 &
echo $! >"$PID_FILE"

for _ in $(seq 1 60); do
  alive && break
  sleep 1
done

alive || fail "strona nie wstala w 60 s, zobacz log"

log "gotowe, otwieram $URL"
open "$URL"

DATA_DIR="${FISZKI_DATA_DIR:-$HOME/Documents/angielski-fiszki}"
log "kopie fiszek leca do: $DATA_DIR"
