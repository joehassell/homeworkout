#!/usr/bin/env bash
# Run the XCUITest suite on the newest iOS simulator runtime this Mac has.
#
# Nothing here names an iOS version or an iPhone model: the runtime and
# devices are discovered from `xcrun simctl`, so a new Xcode, iOS release or
# iPhone is tested as soon as it is installed (locally or on the CI image).
# Build 48 crashed at launch on iOS 27 because nothing ran it there; this is
# the guard for that.
#
# USAGE
#   scripts/ios-ui-test.sh [--suite smoke|core|all] [--devices newest|iphones|all|"<name>"]
#                          [--xcode current|newest] [--no-sync]
#
#   --suite    smoke = AppLaunchTests only (fast; release gate)
#              core  = launch, lifecycle, builder and navigation (default)
#              all   = every suite, incl. HealthKit, IAP and native extras
#   --devices  newest = the newest iPhone on the newest runtime (default)
#              flagship = newest iPhone on the plain runtime (skips new form
#                         factors that ship with their own runtime)
#              iphones = every iPhone on the newest runtime
#              all     = every iPhone plus the newest iPad
#              "<name>" = that simulator, e.g. "iPhone 17 Pro Max"
#   --xcode    current = the selected Xcode (default locally)
#              newest  = the highest released /Applications/Xcode_*.app (CI default)
#              beta    = the highest beta/RC Xcode, if the machine has one
#   --no-sync  skip `npm run build:web` and `cap sync` (already done)
#
# Results: build/uitest/<device>.xcresult. Exit status is non-zero if any
# device fails. On GitHub Actions a summary is written to the job page.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT="$REPO_ROOT/ios/App/App.xcodeproj"
OUT="$REPO_ROOT/build/uitest"
DERIVED="$OUT/DerivedData"
BUNDLE_ID="com.nomaen.homeworkout"

SUITE="core"
DEVICES="newest"
XCODE="current"
[[ -n "${CI:-}" ]] && XCODE="newest"
SYNC=1

while [[ $# -gt 0 ]]; do
  case "$1" in
    --suite)   SUITE="$2"; shift ;;
    --devices) DEVICES="$2"; shift ;;
    --xcode)   XCODE="$2"; shift ;;
    --no-sync) SYNC=0 ;;
    -h|--help) awk 'NR>1 && /^#/ { sub(/^# ?/, ""); print; next } NR>1 { exit }' "$0"; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done

log() { printf '\033[1;34m[ui-test]\033[0m %s\n' "$*"; }
summary() { [[ -n "${GITHUB_STEP_SUMMARY:-}" ]] && printf '%s\n' "$*" >> "$GITHUB_STEP_SUMMARY"; return 0; }
die() { printf '\033[1;31m[ui-test]\033[0m %s\n' "$*" >&2; exit 1; }


# ---------------------------------------------------------------- Xcode
# Xcode apps on GitHub's images are named Xcode_<version>[_beta...].app.
pick_xcode() { # $1 = stable|beta
  local want="$1" app ver
  for app in /Applications/Xcode_*.app; do
    [[ -d "$app" ]] || continue
    ver="${app#/Applications/Xcode_}"; ver="${ver%.app}"
    # Plain ifs, not `[[ ]] &&`: under pipefail a false test on the last
    # app would fail the whole pipeline and kill the script (no beta Xcode).
    if [[ "$ver" =~ ^[0-9.]+$ ]]; then
      if [[ "$want" == "stable" ]]; then printf '%s %s\n' "$ver" "$app"; fi
    else
      if [[ "$want" == "beta" ]]; then printf '%s %s\n' "$(printf '%s' "$ver" | grep -oE '^[0-9.]+')" "$app"; fi
    fi
  done | sort -t. -k1,1n -k2,2n -k3,3n | tail -1 | cut -d' ' -f2-
}
case "$XCODE" in
  current) ;;
  newest|beta)
    chosen_xcode=$(pick_xcode "$([[ "$XCODE" == "beta" ]] && echo beta || echo stable)")
    if [[ -z "$chosen_xcode" ]]; then
      if [[ "$XCODE" == "beta" ]]; then
        log "No beta or RC Xcode installed; nothing to test"
        summary "No beta or RC Xcode on this runner yet."
        exit 0
      fi
      log "No /Applications/Xcode_*.app found; using the selected Xcode"
    else
      export DEVELOPER_DIR="$chosen_xcode/Contents/Developer"
    fi ;;
  *) die "Unknown --xcode: $XCODE" ;;
esac
# sed, not head: head exits early and pipefail turns the SIGPIPE into exit 141.
XCODE_VERSION=$(xcodebuild -version | sed -n 1p)
log "Using $XCODE_VERSION ($(xcode-select -p 2>/dev/null || true)${DEVELOPER_DIR:+, DEVELOPER_DIR=$DEVELOPER_DIR})"

# ---------------------------------------------------------------- Runtime + devices
# Pick with python3 (on every macOS runner and dev Mac) from simctl's JSON.
pick() {
  xcrun simctl list -j | python3 -c '
import json, re, sys
mode = sys.argv[1]
d = json.load(sys.stdin)
def ver(s): return tuple(int(x) for x in s.split("."))
rts = [r for r in d["runtimes"] if r.get("platform", "iOS") == "iOS"
       and r["identifier"].startswith("com.apple.CoreSimulator.SimRuntime.iOS")
       and r.get("isAvailable", True)]
if not rts: sys.exit("no iOS simulator runtime installed")
top = max(ver(r["version"]) for r in rts)
# A new model can ship with its own runtime of the same iOS version
# (e.g. ...SimRuntime.iOS-27-2-iPhone19-4): take every runtime at the top
# version. The plain one (shortest id) is the one to create devices on.
newest = sorted((r for r in rts if ver(r["version"]) == top), key=lambda r: len(r["identifier"]))
# Order models by their hardware id (iPhone19,4 > iPhone19,3 > iPhone18,5),
# not by list position: simctl does not promise an order.
def model(t):
    m = re.search(r"(\d+),(\d+)$", t.get("modelIdentifier", ""))
    return (int(m.group(1)), int(m.group(2))) if m else (0, 0)
models = {t["identifier"]: model(t) for t in d["devicetypes"]}
if mode == "runtime":
    print(newest[0]["version"] + "\t" + newest[0]["identifier"]); sys.exit()
if mode == "newest-type":
    t = max((t for t in d["devicetypes"] if t.get("productFamily") == "iPhone"), key=model)
    print(t["identifier"] + "\t" + t["name"]); sys.exit()
devs = [x for r in newest for x in d["devices"].get(r["identifier"], []) if x.get("isAvailable", True)]
devs.sort(key=lambda x: models.get(x["deviceTypeIdentifier"], (0, 0)))
phones = [x for x in devs if x["name"].startswith("iPhone")]
pads = [x for x in devs if x["name"].startswith("iPad")]
if mode == "newest": chosen = phones[-1:]
elif mode == "flagship":
    # Newest iPhone on the plain runtime: a mainstream model, not a new
    # form factor that ships with its own runtime (e.g. the folded Duo).
    plain = [x for x in phones if x in d["devices"].get(newest[0]["identifier"], [])]
    chosen = plain[-1:] or phones[-1:]
elif mode == "iphones": chosen = phones
elif mode == "all": chosen = phones + pads[-1:]
else: chosen = [x for x in devs if x["name"] == mode]
for x in chosen: print(x["udid"] + "\t" + x["name"])
' "$1"
}

IFS=$'\t' read -r RUNTIME_VERSION RUNTIME_ID < <(pick runtime) || die "No iOS simulator runtime found"
log "Newest iOS simulator runtime: iOS $RUNTIME_VERSION"

DEVICE_LINES=$(pick "$DEVICES" || true)
if [[ -z "$DEVICE_LINES" && ! "$DEVICES" =~ ^(newest|flagship|iphones|all)$ ]]; then
  die "No simulator named '$DEVICES' on iOS $RUNTIME_VERSION"
fi
if [[ -z "$DEVICE_LINES" ]]; then
  # A fresh runtime can arrive with no devices. Create one from the newest
  # iPhone device type rather than skipping the runtime.
  newest_type=$(pick newest-type)
  IFS=$'\t' read -r type_id type_name <<< "$newest_type"
  log "No iPhone simulator on iOS $RUNTIME_VERSION; creating $type_name"
  udid=$(xcrun simctl create "$type_name" "$type_id" "$RUNTIME_ID")
  DEVICE_LINES="$udid"$'\t'"$type_name"
fi

# ---------------------------------------------------------------- Suites
case "$SUITE" in
  smoke) ONLY=(AppLaunchTests) ;;
  core)  ONLY=(AppLaunchTests AppLifecycleTests WorkoutBuilderTests NavigationTests) ;;
  all)   ONLY=() ;;
  *) die "Unknown suite: $SUITE" ;;
esac
ONLY_ARGS=()
for s in "${ONLY[@]+"${ONLY[@]}"}"; do ONLY_ARGS+=("-only-testing:AppUITests/$s"); done

# ---------------------------------------------------------------- Build
if [[ $SYNC -eq 1 ]]; then
  log "Building web bundle and syncing into the iOS project"
  (cd "$REPO_ROOT" && npm run build:web) || die "npm run build:web failed"
  (cd "$REPO_ROOT" && npx cap sync ios) || die "npx cap sync ios failed"
fi

# In CI there is no Apple account: sign ad hoc for the simulator. Locally the
# project's own signing works and is closer to a real build.
SIGN_ARGS=()
if [[ -n "${CI:-}" ]]; then
  SIGN_ARGS=(CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM= PROVISIONING_PROFILE_SPECIFIER=)
fi

mkdir -p "$OUT"
log "Building app and UI tests for the simulator"
xcodebuild build-for-testing \
  -project "$PROJECT" -scheme App -configuration Debug \
  -destination "generic/platform=iOS Simulator" \
  -derivedDataPath "$DERIVED" \
  "${SIGN_ARGS[@]+"${SIGN_ARGS[@]}"}" \
  -quiet || die "Build for testing failed with $XCODE_VERSION"

# ---------------------------------------------------------------- Test

# A freshly booted simulator's system services can stay unresponsive for
# minutes (11 on a GitHub runner, run 49205035846). Thread samples of the app
# on a fresh simulator showed HealthKitPlugin.checkAuthorizationStatus waiting
# on the Health service, and the first tap's Web Speech audio unlock waiting
# on the text-to-speech service on the main thread.
# The app no longer blocks on either: the Health check now answers "unknown"
# after 2 s and asks for Health access on a later launch, once the service
# answers. That made the system "Health Access" sheet appear in whichever test
# launched the app first after the service woke up, over whatever the test
# was tapping (run 49751699512: testSettingsTab, 11 minutes in). So before
# testing, launch the app until its Health check gets a real answer from the
# service (not the "unknown" fallback): from then on the sheet shows at the
# first test's launch, where AppUITestCase answers it. Waits at most
# MEDIA_WAIT seconds, then carries on and says so.
MEDIA_WAIT="${MEDIA_WAIT:-1200}"
# True once the app's console log shows the Health check's real answer.
health_answered() {
  grep -qE '"status":"(not_determined|denied|authorized|unavailable)"' "$1"
}

wait_for_settled_simulator() {
  local udid="$1" slug="$2" app="$DERIVED/Build/Products/Debug-iphonesimulator/App.app"
  local console="$OUT/settle-$slug.log" start=$SECONDS attempt=0 i
  xcrun simctl install "$udid" "$app" || die "Could not install $app on the simulator"
  while (( SECONDS - start < MEDIA_WAIT )); do
    attempt=$((attempt + 1))
    : > "$console"
    # --console-pty: the app's stdout (Capacitor's bridge log) is only
    # flushed to a terminal.
    xcrun simctl launch --console-pty --terminate-running-process "$udid" "$BUNDLE_ID" >> "$console" 2>&1 &
    # The check answers within seconds either way; on the "unknown" fallback
    # the app won't ask again until its next launch, so relaunch.
    for ((i = 0; i < 60; i++)); do
      health_answered "$console" && break
      grep -q '"status":"unknown"' "$console" && { sleep 5; break; }
      sleep 1
    done
    xcrun simctl terminate "$udid" "$BUNDLE_ID" 2>/dev/null || true
    wait 2>/dev/null || true
    if health_answered "$console"; then
      log "Health service answered after $((SECONDS - start))s ($attempt launch(es))"
      return 0
    fi
    log "Health service not answering yet ($((SECONDS - start))s); relaunching"
  done
  log "WARNING: Health service still not answering after ${MEDIA_WAIT}s; testing anyway (the Health sheet may appear mid-test)"
  summary "⚠️ Simulator Health service did not answer within ${MEDIA_WAIT}s"
}

summary "### iOS UI tests"
summary "$XCODE_VERSION, iOS $RUNTIME_VERSION simulator, suite: $SUITE"
summary ""
summary "| Device | Result |"
summary "|---|---|"

failed=()
while IFS=$'\t' read -r udid name; do
  [[ -z "$udid" ]] && continue
  slug=$(printf '%s' "$name" | tr -c 'A-Za-z0-9' '-')
  result="$OUT/$slug-iOS$RUNTIME_VERSION.xcresult"
  rm -rf "$result"
  log "Testing on $name (iOS $RUNTIME_VERSION)"
  xcrun simctl boot "$udid" 2>/dev/null || true
  xcrun simctl bootstatus "$udid" -b >/dev/null
  # The app asks for Apple Music access at launch (music integration). Grant
  # it up front: XCTest's own alert handler swallows the tap that finds it.
  xcrun simctl privacy "$udid" grant media-library "$BUNDLE_ID" 2>/dev/null || true
  wait_for_settled_simulator "$udid" "$slug"
  if xcodebuild test-without-building \
      -project "$PROJECT" -scheme App \
      -destination "id=$udid" \
      -derivedDataPath "$DERIVED" \
      -resultBundlePath "$result" \
      "${ONLY_ARGS[@]+"${ONLY_ARGS[@]}"}" \
      -quiet; then
    log "PASS $name"
    summary "| $name | ✅ passed |"
  else
    log "FAIL $name (results: $result)"
    # Print each failing test with its message, file:line and call chain, so
    # CI logs say why and where without downloading the xcresult.
    python3 - "$result" <<'PY' || true
import json, os, subprocess, sys
res = sys.argv[1]
def get(*args):
    return json.loads(subprocess.check_output(["xcrun", "xcresulttool", "get", "test-results", *args, "--path", res]))
def failed(n, out):
    if n.get("nodeType") == "Test Case" and n.get("result") == "Failed":
        out.append(n)
    for c in n.get("children", []):
        failed(c, out)
tests = []
for t in get("tests").get("testNodes", []):
    failed(t, tests)
for n in tests:
    print("  FAILED " + n["nodeIdentifier"])
    stacks = {}
    try:
        def walk(a):
            if a.get("isAssociatedWithFailure") and a.get("childActivities"):
                frames = [c["title"] for c in a["childActivities"] if "(" in c["title"] and c["title"] != "Spindump"]
                if frames:
                    stacks[a["title"]] = frames
            for c in a.get("childActivities", []):
                walk(c)
        for run in get("activities", "--test-id", n["nodeIdentifier"]).get("testRuns", []):
            for a in run.get("activities", []):
                walk(a)
    except Exception:
        pass
    for c in n.get("children", []):
        if c.get("nodeType") != "Failure Message":
            continue
        loc = c.get("sourceLocation") or {}
        where = os.path.basename(loc.get("filePath", "?")) + ":" + str(loc.get("lineNumber", "?"))
        print("    " + where + ": " + c["name"])
        if stacks.get(c["name"]):
            print("      at " + " <- ".join(stacks[c["name"]]))
PY
    summary "| $name | ❌ failed |"
    failed+=("$name")
  fi
  xcrun simctl shutdown "$udid" 2>/dev/null || true
done <<< "$DEVICE_LINES"

if [[ ${#failed[@]} -gt 0 ]]; then
  die "UI tests failed on iOS $RUNTIME_VERSION: ${failed[*]}"
fi
log "All UI tests passed on iOS $RUNTIME_VERSION"
