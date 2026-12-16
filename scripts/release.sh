#!/usr/bin/env bash
# scripts/release.sh — build SimpleWorkoutGen and upload it to TestFlight
#
# `release` uploads a build to App Store Connect, where it appears in
# TestFlight. It never submits anything for App Store review; do that by hand
# in App Store Connect when a TestFlight build is ready.
#
# USAGE
#   ./scripts/release.sh [command] [flags]
#
# COMMANDS
#   release      (default) bump build number + commit, build web, cap sync,
#                archive, export IPA, upload with altool, tag vX+N, push
#   dry-run      preflight + version preview + web build and cap sync;
#                changes no versions and makes no commits, tags or uploads
#   bump         bump versions in project.pbxproj and commit (no build)
#   metadata     push App Store listing text, screenshots and "What's New"
#                from docs/APP_STORE_LISTING.md via fastlane deliver
#   setup        first-time setup: install gems + store the App Store Connect API key
#   preflight    run all checks without changing anything
#   help         show this help
#
# FLAGS
#   --version=X.Y.Z      set marketing version explicitly
#   --minor              bump marketing minor version (1.0.0 -> 1.1.0)
#   --major              bump marketing major version (1.0.0 -> 2.0.0)
#   --allow-dirty        skip the clean-working-tree check
#   --skip-build         skip the version bump, web build, archive and export;
#                        upload the IPA already in build/export/ under the
#                        current version (e.g. to retry a failed upload)
#   --skip-upload        archive and export only, do not upload
#   --no-tag             do not create or push a git tag
#   --skip-ui-tests      skip the launch tests on the newest iOS simulator
#                        (they run before every archive; see scripts/ios-ui-test.sh)
#   --whats-new "..."    (metadata only) override the "What's New" text
#
# EXAMPLES
#   ./scripts/release.sh setup                        # one-time
#   ./scripts/release.sh dry-run                      # rehearse, changes nothing
#   ./scripts/release.sh release                      # next build to TestFlight
#   ./scripts/release.sh release --minor              # 1.0.0 -> 1.1.0 to TestFlight
#   ./scripts/release.sh metadata                     # listing text only

set -euo pipefail
# shellcheck disable=SC2154  # rc is assigned inside the trap string
trap 'rc=$?; if [[ $rc -ne 0 ]]; then err "Script failed at line $LINENO (exit $rc)"; fi' EXIT

# ============================================================================
# Constants
# ============================================================================

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly REPO_ROOT
readonly XCODE_PROJ="$REPO_ROOT/ios/App/App.xcodeproj"
readonly PBXPROJ="$XCODE_PROJ/project.pbxproj"
readonly LISTING_MD="$REPO_ROOT/docs/APP_STORE_LISTING.md"
readonly SCREENSHOT_SRC="$REPO_ROOT/screenshots"
readonly METADATA_DIR="$REPO_ROOT/fastlane/metadata/en-US"
readonly REVIEW_DIR="$METADATA_DIR/review_information"
readonly SCREENSHOT_DIR="$REPO_ROOT/fastlane/screenshots/en-US"
readonly BUILD_DIR="$REPO_ROOT/build"
readonly ASC_CONFIG_DIR="$HOME/.appstoreconnect"
readonly ASC_CONFIG_FILE="$ASC_CONFIG_DIR/config.json"

# Colors (only when stdout is a terminal)
if [[ -t 1 ]]; then
  RED=$'\e[31m'; GREEN=$'\e[32m'; YELLOW=$'\e[33m'; BLUE=$'\e[34m'; BOLD=$'\e[1m'; RESET=$'\e[0m'
else
  RED=''; GREEN=''; YELLOW=''; BLUE=''; BOLD=''; RESET=''
fi

# Flag state
COMMAND="release"
FLAG_VERSION=""
FLAG_BUMP=""        # "" | "minor" | "major"
FLAG_WHATS_NEW=""
FLAG_ALLOW_DIRTY=0
FLAG_SKIP_BUILD=0
FLAG_SKIP_UPLOAD=0
FLAG_NO_TAG=0
FLAG_SKIP_UI_TESTS=0

# ============================================================================
# Output helpers
# ============================================================================

info() { printf '%s[info]%s %s\n' "$BLUE" "$RESET" "$*"; }
ok()   { printf '%s[ ok ]%s %s\n' "$GREEN" "$RESET" "$*"; }
warn() { printf '%s[warn]%s %s\n' "$YELLOW" "$RESET" "$*"; }
err()  { printf '%s[err ]%s %s\n' "$RED"   "$RESET" "$*" >&2; }
die()  { err "$*"; exit 1; }
step() { printf '\n%s%s━━ %s ━━%s\n' "$BOLD" "$BLUE" "$*" "$RESET"; }

# shellcheck source=lib/release-preflight.sh
source "$REPO_ROOT/scripts/lib/release-preflight.sh"
# shellcheck source=lib/release-setup.sh
source "$REPO_ROOT/scripts/lib/release-setup.sh"
# shellcheck source=lib/release-metadata.sh
source "$REPO_ROOT/scripts/lib/release-metadata.sh"

# ============================================================================
# Argument parsing
# ============================================================================

usage() {
  awk '/^set -euo/ { exit } NR > 1 && /^#/ { sub(/^# ?/, ""); print }' "$0"
  exit 0
}

parse_args() {
  local seen_cmd=0
  while [[ $# -gt 0 ]]; do
    case "$1" in
      release|setup|preflight|bump|metadata|help)
        if [[ $seen_cmd -eq 0 ]]; then
          COMMAND="$1"
          seen_cmd=1
        fi
        [[ "$1" == "help" ]] && usage
        ;;
      dry-run)
        if [[ $seen_cmd -eq 0 ]]; then
          COMMAND="dry-run"
          seen_cmd=1
        fi
        ;;
      --version=*)    FLAG_VERSION="${1#--version=}" ;;
      --minor)        FLAG_BUMP="minor" ;;
      --major)        FLAG_BUMP="major" ;;
      --whats-new)    shift; FLAG_WHATS_NEW="${1:-}" ;;
      --whats-new=*)  FLAG_WHATS_NEW="${1#--whats-new=}" ;;
      --allow-dirty)  FLAG_ALLOW_DIRTY=1 ;;
      --skip-build)   FLAG_SKIP_BUILD=1 ;;
      --skip-upload)  FLAG_SKIP_UPLOAD=1 ;;
      --skip-submit|--auto-release)
        die "$1 was removed: release.sh only uploads to TestFlight and never submits for review" ;;
      --no-tag)       FLAG_NO_TAG=1 ;;
      --skip-ui-tests) FLAG_SKIP_UI_TESTS=1 ;;
      --dry-run)      COMMAND="dry-run" ;;
      -h|--help)      usage ;;
      *)              die "Unknown argument: $1 (try: ./scripts/release.sh help)" ;;
    esac
    shift
  done
}

# ============================================================================
# Versioning (pbxproj manipulation)
# ============================================================================

read_marketing_version() {
  grep -m1 "MARKETING_VERSION = " "$PBXPROJ" \
    | sed -E 's/.*MARKETING_VERSION = ([^;]+);.*/\1/' \
    | tr -d ' "'
}

read_build_number() {
  # Numerically max all CURRENT_PROJECT_VERSION values to handle any drift
  grep "CURRENT_PROJECT_VERSION = " "$PBXPROJ" \
    | sed -E 's/.*CURRENT_PROJECT_VERSION = ([^;]+);.*/\1/' \
    | tr -d ' "' \
    | sort -n \
    | tail -1
}

bump_marketing() {
  local current="$1" type="$2"
  local IFS=.
  read -ra parts <<< "$current"
  local maj="${parts[0]:-1}" min="${parts[1]:-0}" patch="${parts[2]:-0}"
  case "$type" in
    major) maj=$((maj + 1)); min=0; patch=0 ;;
    minor) min=$((min + 1)); patch=0 ;;
    *)     patch=$((patch + 1)) ;;
  esac
  printf '%d.%d.%d' "$maj" "$min" "$patch"
}

apply_versions() {
  local marketing="$1" build="$2"
  cd "$REPO_ROOT"

  info "Setting MARKETING_VERSION = $marketing across all targets/configs"
  sed -i '' "s/MARKETING_VERSION = [^;]*;/MARKETING_VERSION = $marketing;/g" "$PBXPROJ"

  info "Setting CURRENT_PROJECT_VERSION = $build across all targets/configs"
  sed -i '' "s/CURRENT_PROJECT_VERSION = [^;]*;/CURRENT_PROJECT_VERSION = $build;/g" "$PBXPROJ"

  ok "Version bumped: $marketing ($build)"
}

# ============================================================================
# Web build + Capacitor sync
# ============================================================================

build_web() {
  step "Build web bundle and sync into Xcode project"
  cd "$REPO_ROOT"
  npm run build:web
  npx cap sync ios
  ok "Web bundle synced"
}

# ============================================================================
# Git tagging
# ============================================================================

tag_release() {
  if [[ $FLAG_NO_TAG -eq 1 ]]; then
    info "Skipping git tag (--no-tag)"
    return
  fi

  local marketing="$1" build="$2"
  local tag="v${marketing}+${build}"

  cd "$REPO_ROOT"

  if git rev-parse "$tag" >/dev/null 2>&1; then
    warn "Tag $tag already exists — not retagging"
    return
  fi

  git tag -a "$tag" -m "Release $marketing build $build"
  ok "Tagged $tag"

  if git rev-parse --verify '@{u}' >/dev/null 2>&1; then
    info "Pushing commit + tag to origin..."
    git push origin HEAD --follow-tags
    ok "Pushed"
  else
    warn "No upstream — push manually: git push origin HEAD --follow-tags"
  fi
}

# ============================================================================
# Sub-commands
# ============================================================================

# Prints "<marketing> <build>" for the next release without changing anything.
next_versions() {
  local cur_marketing cur_build new_marketing
  cur_marketing=$(read_marketing_version)
  cur_build=$(read_build_number)
  if [[ -n "$FLAG_VERSION" ]]; then
    new_marketing="$FLAG_VERSION"
  elif [[ -n "$FLAG_BUMP" ]]; then
    new_marketing=$(bump_marketing "$cur_marketing" "$FLAG_BUMP")
  else
    new_marketing="$cur_marketing"
  fi
  printf '%s %s\n' "$new_marketing" "$((cur_build + 1))"
}

# Bumps project.pbxproj and commits it, so the tree stays clean.
bump_and_commit() {
  local marketing="$1" build="$2"
  apply_versions "$marketing" "$build"
  git add "$PBXPROJ"
  git commit -m "chore: bump to $marketing (build $build) [release]" --quiet
  ok "Committed version bump"
}

archive_and_export() {
  step "Archive and export IPA"
  local archive_path="$BUILD_DIR/App.xcarchive"
  local export_path="$BUILD_DIR/export"

  rm -rf "$archive_path" "$export_path"
  mkdir -p "$BUILD_DIR"

  # xcodebuild directly, not fastlane gym (gym's export options don't work
  # with Xcode 26).
  info "Archiving..."
  xcodebuild -project "$XCODE_PROJ" \
    -scheme App -configuration Release \
    -archivePath "$archive_path" \
    -allowProvisioningUpdates \
    archive 2>&1 | tail -3

  # Export locally (destination=export), then upload with altool and the API
  # key. destination=upload breaks when the Xcode account session times out.
  local export_plist
  export_plist=$(mktemp).plist
  cat > "$export_plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key>
	<string>app-store-connect</string>
	<key>destination</key>
	<string>export</string>
	<key>signingStyle</key>
	<string>automatic</string>
	<key>teamID</key>
	<string>T33B88TGA8</string>
	<key>uploadSymbols</key>
	<true/>
	<key>manageAppVersionAndBuildNumber</key>
	<false/>
</dict>
</plist>
PLIST

  info "Exporting IPA..."
  xcodebuild -exportArchive \
    -archivePath "$archive_path" \
    -exportPath "$export_path" \
    -exportOptionsPlist "$export_plist" \
    -allowProvisioningUpdates 2>&1 | tail -3
  rm -f "$export_plist"
}

find_ipa() {
  local ipa
  ipa=$(find "$BUILD_DIR/export" -name "*.ipa" -print -quit 2>/dev/null || true)
  [[ -n "$ipa" ]] || die "No IPA found in $BUILD_DIR/export"
  printf '%s\n' "$ipa"
}

upload_to_testflight() {
  local ipa="$1"
  step "Upload to TestFlight"
  local asc_key_id asc_issuer
  asc_key_id=$(python3 -c "import json; print(json.load(open('$ASC_CONFIG_FILE'))['key_id'])")
  asc_issuer=$(python3 -c "import json; print(json.load(open('$ASC_CONFIG_FILE'))['issuer_id'])")
  info "Uploading $(basename "$ipa") with altool..."
  xcrun altool --upload-app \
    --file "$ipa" \
    --type ios \
    --apiKey "$asc_key_id" \
    --apiIssuer "$asc_issuer" 2>&1 | tail -5
  ok "Upload complete"
}

cmd_dry_run() {
  preflight
  step "Dry run"
  local new_marketing new_build
  read -r new_marketing new_build < <(next_versions)
  info "A release now would be $new_marketing (build $new_build), tagged v${new_marketing}+${new_build}"
  build_web
  launch_gate

  local changed
  changed=$(git status --porcelain --untracked-files=no)
  if [[ -n "$changed" ]]; then
    warn "Web build / cap sync changed tracked files; a release would leave these uncommitted:"
    printf '%s\n' "$changed" >&2
  else
    ok "Web build and cap sync left the tree clean"
  fi

  printf '\n%sDRY RUN%s: no versions changed, nothing committed, tagged or uploaded.\n\n' "$YELLOW" "$RESET"
  printf 'To upload for real:\n  ./scripts/release.sh release%s\n\n' "$([[ -n "$FLAG_VERSION" ]] && echo " --version=$new_marketing")"
}

cmd_release() {
  preflight

  step "Determine new versions"
  local new_marketing new_build
  if [[ $FLAG_SKIP_BUILD -eq 0 ]]; then
    read -r new_marketing new_build < <(next_versions)
    info "Current: $(read_marketing_version) (build $(read_build_number))"
    ok "Releasing: $new_marketing (build $new_build)"
    launch_gate
    bump_and_commit "$new_marketing" "$new_build"
    build_web
    archive_and_export
  else
    # The existing IPA was built at the current version, so don't bump.
    new_marketing=$(read_marketing_version)
    new_build=$(read_build_number)
    ok "Re-releasing the existing build: $new_marketing (build $new_build)"
    info "Skipping version bump, web build, archive and export (--skip-build)"
  fi

  local ipa
  ipa=$(find_ipa)
  ok "IPA: $ipa"
  if [[ $FLAG_SKIP_BUILD -eq 1 ]]; then
    local ipa_build
    ipa_build=$(unzip -p "$ipa" 'Payload/*.app/Info.plist' | plutil -extract CFBundleVersion raw -o - - 2>/dev/null || true)
    [[ "$ipa_build" == "$new_build" ]] \
      || die "The IPA is build ${ipa_build:-unknown}, but the project is at build $new_build. Run without --skip-build."
  fi

  if [[ $FLAG_SKIP_UPLOAD -eq 0 ]]; then
    upload_to_testflight "$ipa"
  else
    info "Skipping upload (--skip-upload)"
  fi

  tag_release "$new_marketing" "$new_build"

  step "Done"
  if [[ $FLAG_SKIP_UPLOAD -eq 0 ]]; then
    printf '\n%s%s%s (build %s) uploaded to TestFlight%s\n\n' "$GREEN" "$BOLD" "$new_marketing" "$new_build" "$RESET"
    printf 'Apple processes the build before it shows in TestFlight (usually 5-30 min).\n'
    printf 'Nothing was submitted for App Store review.\n\n'
    printf '  TestFlight: https://appstoreconnect.apple.com/apps\n\n'
  else
    printf '\n%s%s%s (build %s) archived and exported; not uploaded.%s\n\n' "$GREEN" "$BOLD" "$new_marketing" "$new_build" "$RESET"
  fi
}

cmd_metadata_only() {
  preflight
  sync_metadata
  generate_whats_new

  step "Push metadata to App Store Connect"
  cd "$REPO_ROOT"
  bundle exec fastlane metadata_only
  ok "Metadata uploaded"
}

cmd_bump() {
  cd "$REPO_ROOT"
  local cur_marketing cur_build new_marketing new_build
  cur_marketing=$(read_marketing_version)
  cur_build=$(read_build_number)
  read -r new_marketing new_build < <(next_versions)
  bump_and_commit "$new_marketing" "$new_build"
  ok "$cur_marketing (build $cur_build) → $new_marketing (build $new_build)"
}

# ============================================================================
# Main
# ============================================================================

main() {
  parse_args "$@"
  case "$COMMAND" in
    setup)     cmd_setup ;;
    preflight) preflight ;;
    bump)      cmd_bump ;;
    metadata)  cmd_metadata_only ;;
    release)   cmd_release ;;
    dry-run)   cmd_dry_run ;;
    *)         die "Unknown command: $COMMAND" ;;
  esac
}

main "$@"
