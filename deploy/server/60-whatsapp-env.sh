#!/usr/bin/env bash
# Run on the server as root: prompts for the WhatsApp secrets (hidden) and writes them to api.env.
# Press Enter at a prompt to keep the current value.
. "$(dirname "$0")/common.sh"
ENV_FILE="$CONF_DIR/api.env"
set_var() { # name value: rewrites the file without putting the value on any command line
  local tmp; tmp="$(mktemp)"
  grep -v "^$1=" "$ENV_FILE" > "$tmp" || true
  printf '%s=%s\n' "$1" "$2" >> "$tmp"
  cat "$tmp" > "$ENV_FILE"; rm -f "$tmp"
}
for name in WHATSAPP_TOKEN WHATSAPP_APP_SECRET WHATSAPP_VERIFY_TOKEN; do
  value=""
  read -rsp "$name (hidden, Enter to keep): " value; echo
  value="${value//[$'\r\n ']/}"
  [ -n "$value" ] && set_var "$name" "$value"
done
systemctl restart scrapwale-api
echo "saved and restarted"
