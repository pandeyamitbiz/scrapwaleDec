#!/usr/bin/env bash
# Merges the WhatsApp messages PR once Meta has approved every template, then starts the deploy workflow and switches this check off.
# Needs: GH_TOKEN, WHATSAPP_TOKEN, REPO, PR, WABA_ID. Never prints a token.
set -euo pipefail
API_VERSION=v27.0
say() { echo "$*"; if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "$*" >> "$GITHUB_STEP_SUMMARY"; fi; }
stop() { gh api -X PUT "repos/$REPO/actions/workflows/merge-when-templates-approved.yml/disable"; say "This check is now switched off."; }

pr=$(gh api "repos/$REPO/pulls/$PR" --jq '[.state, .merged, .head.sha] | @tsv')
IFS=$'\t' read -r state merged sha <<<"$pr"
if [ "$state" = closed ] && [ "$merged" != true ]; then say "PR $PR was closed without merging."; stop; exit 0; fi

if [ "$merged" != true ]; then
  [ -n "${WHATSAPP_TOKEN:-}" ] || { say "Add the WHATSAPP_TOKEN secret (Settings > Secrets and variables > Actions)."; exit 1; }
  # The header goes in on stdin so the token is never on a command line.
  answer=$(printf 'Authorization: Bearer %s' "$WHATSAPP_TOKEN" | curl -sS --max-time 30 -H @- \
    "https://graph.facebook.com/$API_VERSION/$WABA_ID/message_templates?fields=name,language,status&limit=250")
  if ! jq -e '.data | type == "array"' >/dev/null 2>&1 <<<"$answer"; then
    say "Meta did not return the templates: $(jq -r '.error.message // "no reason given"' <<<"$answer" 2>/dev/null || echo 'unreadable answer')"; exit 1
  fi
  waiting=0
  for name in customer_welcome customer_order_placed customer_order_completed vendor_welcome vendor_kyc_verified vendor_subscription_pending vendor_order_assigned admin_order_assigned; do
    for lang in en_US hi; do
      if [ "$name/$lang" = admin_order_assigned/hi ]; then continue; fi # English only
      status=$(jq -r --arg n "$name" --arg l "$lang" '[.data[] | select(.name == $n and .language == $l) | .status][0] // "NOT CREATED"' <<<"$answer")
      if [ "$status" != APPROVED ]; then say "- $name ($lang): $status"; waiting=$((waiting + 1)); fi
    done
  done
  if [ "$waiting" -gt 0 ]; then say "Waiting for $waiting template(s). Nothing merged."; exit 0; fi
  gh api -X PUT "repos/$REPO/pulls/$PR/merge" -f merge_method=squash -f sha="$sha" --jq .message
  say "All templates are approved. PR $PR is merged."
fi
# A merge made with the workflow token does not start other workflows, so start the migration and deploy here.
gh api -X POST "repos/$REPO/actions/workflows/deploy.yml/dispatches" -f ref=master
say "Migration and deploy started."
stop
