# shellcheck shell=bash
# Sourced by scripts/release.sh; uses its constants and output helpers.

# ============================================================================
# App Store metadata sync (markdown -> fastlane/metadata)
# ============================================================================

# Extract a `## Heading` section from APP_STORE_LISTING.md, trimming
# leading/trailing blank lines.
md_section() {
  local heading="$1"
  awk -v target="$heading" '
    BEGIN { active = 0 }
    /^## / {
      if (active) { exit }
      h = $0; sub(/^## /, "", h); sub(/[[:space:]]+$/, "", h)
      if (tolower(h) == tolower(target)) { active = 1; next }
    }
    active { print }
  ' "$LISTING_MD" \
    | awk 'BEGIN{started=0} { if (!started && $0 ~ /^[[:space:]]*$/) next; started=1; lines[NR]=$0 } END { for(i=1;i<=NR;i++) if(lines[i]!="") last=i; for(i=1;i<=last;i++) if(lines[i]!="" || (i>1 && lines[i-1]!="")) print lines[i] }'
}

# Pull a single value from the `## URLs` table, given a label like "Support URL"
md_url() {
  local label="$1"
  awk -v label="$label" '
    /^## URLs/    { in_section = 1; next }
    /^## /        { in_section = 0 }
    in_section && index($0, label) {
      n = split($0, parts, "|")
      if (n >= 4) {
        url = parts[3]
        gsub(/^[[:space:]]+|[[:space:]]+$/, "", url)
        print url
        exit
      }
    }
  ' "$LISTING_MD"
}

sync_metadata() {
  step "Sync App Store metadata from $(basename "$LISTING_MD")"

  rm -rf "$METADATA_DIR" "$SCREENSHOT_DIR"
  mkdir -p "$METADATA_DIR" "$REVIEW_DIR" "$SCREENSHOT_DIR"

  md_section "App Name"         > "$METADATA_DIR/name.txt"
  md_section "Subtitle"         > "$METADATA_DIR/subtitle.txt"
  md_section "Promotional Text" > "$METADATA_DIR/promotional_text.txt"
  md_section "Description"      > "$METADATA_DIR/description.txt"
  md_section "Keywords"         > "$METADATA_DIR/keywords.txt"

  md_url "Support URL"        > "$METADATA_DIR/support_url.txt"
  md_url "Privacy Policy URL" > "$METADATA_DIR/privacy_url.txt"
  : > "$METADATA_DIR/marketing_url.txt"

  printf 'Copyright © %s Joe Hassell. All rights reserved.\n' "$(date +%Y)" \
    > "$METADATA_DIR/copyright.txt"

  # Categories: deliver expects keys in App Store Connect's enum format
  printf 'HEALTH_AND_FITNESS\n' > "$METADATA_DIR/primary_category.txt"
  : > "$METADATA_DIR/secondary_category.txt"
  : > "$METADATA_DIR/primary_first_sub_category.txt"
  : > "$METADATA_DIR/primary_second_sub_category.txt"
  : > "$METADATA_DIR/secondary_first_sub_category.txt"
  : > "$METADATA_DIR/secondary_second_sub_category.txt"

  # Review information — values that don't change between releases
  cat > "$REVIEW_DIR/notes.txt" <<'EOF'
SimpleWorkoutGen stores all data locally and requires no account or login.
The reviewer can use the app immediately:

1. Tap any workout type, duration, intensity, and equipment.
2. Tap "Generate Workout" then "Start" to run the guided timer.
3. (Optional) Settings → enable Apple Health to test HealthKit; the app saves
   completed workouts and reads body weight + heart rate. Permission prompts
   appear on first use.
4. Apple Watch: paired watch shows live exercise/timer/heart rate while a
   workout runs on iPhone.

No login, no demo account, no in-app purchases.
EOF

  printf 'Joe\n'              > "$REVIEW_DIR/first_name.txt"
  printf 'Hassell\n'          > "$REVIEW_DIR/last_name.txt"
  printf 'joehassell@icloud.com\n' > "$REVIEW_DIR/email_address.txt"
  : > "$REVIEW_DIR/phone_number.txt"   # optional; deliver fills with ASC value
  : > "$REVIEW_DIR/demo_user.txt"
  : > "$REVIEW_DIR/demo_password.txt"

  ok "Metadata written to fastlane/metadata/en-US/"

  # Screenshots — copy from the canonical directory; deliver determines device
  # family from image dimensions, so filename only needs to be unique.
  if [[ -d "$SCREENSHOT_SRC" ]]; then
    local count=0
    shopt -s nullglob
    for f in "$SCREENSHOT_SRC"/*.png; do
      cp "$f" "$SCREENSHOT_DIR/$(basename "$f")"
      count=$((count + 1))
    done
    shopt -u nullglob
    if [[ $count -eq 0 ]]; then
      warn "No PNGs found in $SCREENSHOT_SRC"
    else
      ok "Copied $count screenshot(s) to fastlane/screenshots/en-US/"
    fi
  else
    warn "Screenshots directory missing: $SCREENSHOT_SRC"
  fi
}

# ============================================================================
# Release notes ("What's New")
# ============================================================================

generate_whats_new() {
  step "Generate \"What's New\" release notes"

  local notes_file="$METADATA_DIR/release_notes.txt"
  mkdir -p "$METADATA_DIR"

  if [[ -n "$FLAG_WHATS_NEW" ]]; then
    printf '%s\n' "$FLAG_WHATS_NEW" > "$notes_file"
    ok "Release notes from --whats-new flag"
    sed 's/^/    /' "$notes_file"
    return
  fi

  cd "$REPO_ROOT" || exit 1

  local last_tag
  last_tag=$(git tag -l 'v*' --sort=-v:refname | head -1 || true)

  local raw
  if [[ -z "$last_tag" ]]; then
    info "No previous v* tag — using last 15 commits"
    raw=$(git log --pretty=format:'%s' -15 HEAD)
  else
    info "Diffing against last tag: $last_tag"
    raw=$(git log --pretty=format:'%s' "$last_tag..HEAD")
  fi

  local notes
  notes=$(printf '%s\n' "$raw" \
    | grep -Ev '^(Merge|Revert|chore|ci|test|style|build|release)(\(|:)' \
    | grep -Ev '^docs(\(|:)' \
    | sed -E 's/^(feat|fix|perf|improve|refactor)(\([^)]*\))?:[[:space:]]*//' \
    | awk 'NF { sub(/\.$/, ""); printf("• %s\n", $0) }' \
    | head -10 || true)

  if [[ -z "$notes" ]]; then
    warn "No notable commits since last release — using a generic note"
    notes="• Bug fixes and improvements"
  fi

  printf '%s\n' "$notes" > "$notes_file"
  ok "Release notes:"
  sed 's/^/    /' "$notes_file"
}
