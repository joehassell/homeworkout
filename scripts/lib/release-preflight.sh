# shellcheck shell=bash
# Sourced by scripts/release.sh; uses its constants and output helpers.

# ============================================================================
# Preflight
# ============================================================================

preflight() {
  step "Preflight checks"

  cd "$REPO_ROOT"

  # 1. Required tools
  local tools=(git xcodebuild xcrun npm npx python3 awk sed)
  [[ "$COMMAND" == "metadata" ]] && tools+=(bundle ruby)
  for cmd in "${tools[@]}"; do
    command -v "$cmd" >/dev/null 2>&1 || die "Required tool not found: $cmd"
  done
  ok "Required tools present"

  # 2. On main? warn (not fatal — release branches may differ)
  local current_branch
  current_branch=$(git rev-parse --abbrev-ref HEAD)
  if [[ "$current_branch" == "main" ]]; then
    ok "On main branch"
  else
    warn "Not on main (branch: $current_branch)"
  fi

  # 3. Working tree clean
  if git diff-index --quiet HEAD -- 2>/dev/null; then
    ok "Working tree clean"
  else
    if [[ $FLAG_ALLOW_DIRTY -eq 1 ]]; then
      warn "Working tree dirty (--allow-dirty set)"
    else
      git status --short >&2
      die "Working tree dirty. Commit/stash first or pass --allow-dirty"
    fi
  fi

  # 4. Up to date with origin
  if git rev-parse --verify '@{u}' >/dev/null 2>&1; then
    git fetch --quiet origin || warn "git fetch failed (offline?)"
    local local_sha upstream_sha
    local_sha=$(git rev-parse HEAD)
    upstream_sha=$(git rev-parse '@{u}')
    if [[ "$local_sha" == "$upstream_sha" ]]; then
      ok "Up to date with upstream"
    else
      warn "HEAD differs from upstream — you may be ahead/behind"
    fi
  else
    warn "No upstream branch configured"
  fi

  # 5. Xcode + signing
  local xcode_ver
  xcode_ver=$(xcodebuild -version 2>/dev/null | head -1 || true)
  ok "$xcode_ver"

  if security find-identity -v -p codesigning 2>/dev/null | grep -q "Apple Distribution"; then
    ok "Apple Distribution code signing identity present"
  else
    die "No 'Apple Distribution' code signing identity in keychain. Open Xcode and let it download/install via Manage Certificates."
  fi

  # 6. App Store Connect API key
  if [[ -f "$ASC_CONFIG_FILE" ]]; then
    if python3 -c "import json,sys; json.load(open('$ASC_CONFIG_FILE'))" >/dev/null 2>&1; then
      local key_path
      key_path=$(python3 -c "import json,os; print(os.path.expanduser(json.load(open('$ASC_CONFIG_FILE'))['key_filepath']))")
      [[ -f "$key_path" ]] || die "API key file referenced by config does not exist: $key_path"
      ok "App Store Connect API key configured"
    else
      die "ASC config is not valid JSON: $ASC_CONFIG_FILE"
    fi
  else
    die "App Store Connect API key not configured. Run: ./scripts/release.sh setup"
  fi

  # 7. Fastlane + listing source (only the metadata command uses deliver).
  # Runs after the clean-tree check, so it must not rewrite Gemfile.lock.
  if [[ "$COMMAND" == "metadata" ]]; then
    bundle check >/dev/null 2>&1 || die "Gems missing or stale. Run: bundle install (then commit Gemfile.lock if it changed)"
    ok "Fastlane available via bundler"
    [[ -f "$LISTING_MD" ]] || die "Missing App Store listing source: $LISTING_MD"
    ok "App Store listing source: $LISTING_MD"
  fi

  # 8. node_modules ready (npm ci installs from the committed lockfile and
  # never rewrites it)
  if [[ ! -d "$REPO_ROOT/node_modules" ]]; then
    warn "node_modules missing — running npm ci"
    npm ci --silent
  fi
  ok "Node dependencies installed"
}

# ============================================================================
# Launch gate: the app must launch on the newest iOS simulator this Mac has,
# built with this Xcode, before anything is archived. Build 48 passed every
# other check and still crashed at launch on iOS 27.
# ============================================================================

launch_gate() {
  step "Launch tests on the newest iOS simulator"
  if [[ $FLAG_SKIP_UI_TESTS -eq 1 ]]; then
    warn "Skipping launch tests (--skip-ui-tests)"
    return
  fi
  "$REPO_ROOT/scripts/ios-ui-test.sh" --suite smoke --devices newest \
    || die "App failed its launch tests on the newest iOS simulator. Not archiving. (--skip-ui-tests to override)"
  ok "App launches on the newest iOS simulator"
}
