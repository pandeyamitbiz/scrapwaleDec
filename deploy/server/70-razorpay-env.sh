#!/usr/bin/env bash
# Run on the server as root: prompts for the Razorpay keys (secrets hidden) and writes them to api.env.
# Press Enter at a prompt to keep the current value. Mode "test" moves no money; "live" does.
. "$(dirname "$0")/common.sh"
ENV_FILE="$CONF_DIR/api.env"
set_var() { # name value: rewrites the file without putting the value on any command line
  local tmp; tmp="$(mktemp)"
  grep -v "^$1=" "$ENV_FILE" > "$tmp" || true
  printf '%s=%s\n' "$1" "$2" >> "$tmp"
  cat "$tmp" > "$ENV_FILE"; rm -f "$tmp"
}
for name in RAZORPAY_TEST_KEY_ID RAZORPAY_TEST_KEY_SECRET RAZORPAY_TEST_WEBHOOK_SECRET \
            RAZORPAY_LIVE_KEY_ID RAZORPAY_LIVE_KEY_SECRET RAZORPAY_LIVE_WEBHOOK_SECRET; do
  value=""
  read -rsp "$name (hidden, Enter to keep): " value; echo
  value="${value//[$'\r\n ']/}"
  [ -n "$value" ] && set_var "$name" "$value"
done
value=""
read -rp "RAZORPAY_MODE test or live (Enter to keep, default test): " value
case "$value" in
  test|live) set_var RAZORPAY_MODE "$value" ;;
  "") ;;
  *) echo "Mode not changed: type test or live." ;;
esac
systemctl restart scrapwale-api
echo "saved and restarted"
echo "In each Razorpay mode, add the webhook https://api.${DOMAIN:-scrapwale.tech}/v1/webhooks/razorpay (events: payment.captured, order.paid)."
