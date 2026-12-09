# shellcheck shell=bash
# Sourced by scripts/release.sh; uses its constants and output helpers.

# ============================================================================
# Setup (first-time)
# ============================================================================

cmd_setup() {
  step "First-time setup"
  cd "$REPO_ROOT" || exit 1

  if [[ ! -f Gemfile ]]; then
    die "Gemfile missing at repo root — was this script copied without supporting files?"
  fi

  info "Installing fastlane and xcodeproj gems via bundler..."
  bundle install
  ok "Gems installed"

  mkdir -p "$ASC_CONFIG_DIR"
  chmod 700 "$ASC_CONFIG_DIR"

  if [[ -f "$ASC_CONFIG_FILE" ]]; then
    warn "Existing ASC config at $ASC_CONFIG_FILE"
    read -r -p "Overwrite? [y/N] " yn
    if ! [[ "$yn" =~ ^[Yy]$ ]]; then
      info "Keeping existing config"
      return 0
    fi
  fi

  cat <<EOF

To authenticate without your Apple ID + 2FA, you need an App Store Connect API key.

  1. Open ${BOLD}https://appstoreconnect.apple.com/access/integrations/api${RESET}
  2. Click "+" to generate a key (or "Generate API Key" the first time).
  3. Name it (e.g. "homeworkout-release"); access role: ${BOLD}App Manager${RESET}.
  4. Click Generate, then ${BOLD}download the .p8 file${RESET}.
     Apple shows it once — if you lose it, you must regenerate.
  5. Note the Key ID (10 chars next to the key) and the Issuer ID (UUID at
     the top of the API Keys page).

EOF

  local p8_path key_id issuer_id
  read -r -p "Path to the downloaded .p8 file: " p8_path
  p8_path="${p8_path/#\~/$HOME}"
  [[ -f "$p8_path" ]] || die "File not found: $p8_path"

  read -r -p "Key ID (10 uppercase alphanumeric chars): " key_id
  if ! [[ "$key_id" =~ ^[A-Z0-9]{10}$ ]]; then
    die "Key ID must be 10 uppercase alphanumeric characters"
  fi

  read -r -p "Issuer ID (UUID): " issuer_id
  if ! [[ "$issuer_id" =~ ^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$ ]]; then
    die "Issuer ID must be a UUID (lowercase hex with dashes)"
  fi

  local stored_key="$ASC_CONFIG_DIR/AuthKey_${key_id}.p8"
  cp "$p8_path" "$stored_key"
  chmod 600 "$stored_key"

  cat > "$ASC_CONFIG_FILE" <<JSON
{
  "key_id": "$key_id",
  "issuer_id": "$issuer_id",
  "key_filepath": "$stored_key"
}
JSON
  chmod 600 "$ASC_CONFIG_FILE"
  ok "Config saved to $ASC_CONFIG_FILE"

  info "Verifying the API key..."
  if bundle exec fastlane test_auth >/dev/null 2>&1; then
    ok "API key authenticated successfully"
  else
    warn "API key test failed — re-run \`bundle exec fastlane test_auth\` for details"
  fi

  cat <<EOF

${GREEN}${BOLD}Setup complete.${RESET}

Next steps:
  ${BOLD}./scripts/release.sh preflight${RESET}   verify everything
  ${BOLD}./scripts/release.sh dry-run${RESET}     rehearsal that changes nothing
  ${BOLD}./scripts/release.sh release${RESET}     upload a new build to TestFlight

EOF
}
