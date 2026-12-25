#!/bin/bash
set -euo pipefail

resolve_abs() {
  local raw="$1"
  [ -n "$raw" ] || return 0
  local base
  base="$(pwd -P)"
  if command -v node >/dev/null 2>&1; then
    node -e 'const path = require("node:path"); process.stdout.write(path.resolve(process.argv[1], process.argv[2]));' -- "$base" "$raw"
    return 0
  fi
  case "$raw" in
    /*) printf '%s' "$raw" ;;
    .) printf '%s' "$base" ;;
    ./*) printf '%s/%s' "$base" "${raw#./}" ;;
    *) printf '%s/%s' "$base" "$raw" ;;
  esac
}

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
config_file="${REX_CONFIG:-${XDG_CONFIG_HOME:-$HOME/.config}/rex/init.lua}"
config_dir="$(dirname "$config_file")"
appdir="$(resolve_abs "${APPDIR:-$HOME/Applications}")"
prefix="$(resolve_abs "${PREFIX:-$HOME/.local}")"
bindir="$prefix/bin"
skilldir="$(resolve_abs "${SKILLDIR:-$HOME/.agents/skills}")"
home_dir="$(resolve_abs "${REXPHONE_HOME:-$HOME/.rexphone}")"
native_only=0
skill_lang="${LUSOR_SKILL_LANG:-en}"

fail() { echo "rexphone: $*" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --native-only) native_only=1; shift ;;
    --lang)
      [ $# -ge 2 ] || fail "missing value for --lang (expected en or ko)"
      skill_lang="$2"
      shift 2
      ;;
    --lang=*)
      skill_lang="${1#--lang=}"
      shift
      ;;
    -h|--help)
      cat <<'EOF'
Install RexPhone for Superlogical Rex.

Usage:
  ./install.sh [--native-only] [--lang en|ko]

Options:
  --native-only   Install CLI, native Rex 1.1.0+ block plugin, Lua module, and skill
                  without building macOS RexPhone.app (default on Linux).
  --lang en|ko    Skill language to install (default: en; also reads LUSOR_SKILL_LANG).
EOF
      exit 0
      ;;
    *) fail "unknown flag: $1" ;;
  esac
done

case "$skill_lang" in
  en|ko) ;;
  *) fail "unsupported skill language: $skill_lang (expected en or ko)" ;;
esac

os_name="$(uname -s)"
if [ "$native_only" = 1 ] || [ "$os_name" != "Darwin" ]; then
  install_mode="native"
else
  install_mode="app"
fi

if [ "$install_mode" = "app" ]; then
  major="$(sw_vers -productVersion | cut -d. -f1)"
  [ "$major" -ge 14 ] || fail "RexPhone.app requires macOS 14 or later (found $(sw_vers -productVersion)). Pass --native-only for the native Rex 1.1.0+ block plugin."
  xcode-select -p >/dev/null 2>&1 && xcrun --find swiftc >/dev/null 2>&1 ||
    fail "RexPhone.app requires Xcode Command Line Tools (xcode-select --install), or pass --native-only for the native Rex 1.1.0+ block plugin."
fi

command -v node >/dev/null 2>&1 || fail "rexphone requires Node 22 or later."
node_major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
[ "$node_major" -ge 22 ] || fail "rexphone requires Node 22 or later. Found $(node -v)."

command -v jq >/dev/null 2>&1 || fail "rexphone requires jq. Install jq via your package manager."

find_rex() {
  if [ -n "${REX_BIN_DIR:-}" ] && [ -x "$REX_BIN_DIR/rex" ]; then echo "$REX_BIN_DIR/rex"; return; fi
  if [ -n "${REX_BIN:-}" ] && [ -x "$REX_BIN" ]; then echo "$REX_BIN"; return; fi
  if command -v rex >/dev/null 2>&1; then command -v rex; return; fi
  local candidate
  for candidate in \
    "/Applications/Rex.app/Contents/Helpers/Rex Server.rex/Contents/MacOS/rex" \
    "$HOME/Applications/Rex.app/Contents/Helpers/Rex Server.rex/Contents/MacOS/rex" \
    "/Applications/Rex Beta.app/Contents/Helpers/Rex Server.rex/Contents/MacOS/rex" \
    "/opt/homebrew/bin/rex" "/usr/local/bin/rex" "$HOME/.local/bin/rex"; do
    [ -x "$candidate" ] && { echo "$candidate"; return; }
  done
}

rex_bin="$(find_rex)"
[ -n "$rex_bin" ] || fail "rexphone requires Rex: https://www.superlogical.com/rex"
"$rex_bin" version >/dev/null 2>&1 || fail "$rex_bin did not run cleanly. Check your Rex install."

if [ "$install_mode" = "app" ]; then
  echo "Building RexPhone.app..."
  APPDIR="$appdir" PREFIX="$prefix" make -C "$here" install >/dev/null
  skill_src="$appdir/RexPhone.app/Contents/Resources/skills/rexphone"
  plugin_bin="$appdir/RexPhone.app/Contents/Resources/rexphone-plugin"
else
  echo "Installing RexPhone native Rex 1.1.0+ block plugin..."
  PREFIX="$prefix" make -C "$here" install-native >/dev/null
  skill_src="$prefix/share/rexphone/skills/rexphone"
  plugin_bin="$prefix/share/rexphone/bin/rexphone-plugin"
fi

is_managed_skill_dir() {
  local dst="$1"
  local marker="$dst/.rexphone-skill-install"
  local expected
  [ -d "$dst" ] && [ ! -L "$dst" ] || return 1
  [ -f "$marker" ] && [ ! -L "$marker" ] || return 1
  expected="$(printf 'rexphone-skill-install-v1\nx')"
  [ "$(cat -- "$marker" 2>/dev/null; printf x)" = "$expected" ]
}

has_extra_skill_entries() {
  local dst="$1"
  local _entry
  for _entry in "$dst"/* "$dst"/.[!.]* "$dst"/..?*; do
    if [ -e "$_entry" ] || [ -L "$_entry" ]; then
      case "$(basename -- "$_entry")" in
        SKILL.md|.rexphone-skill-install) ;;
        *) return 0 ;;
      esac
    fi
  done
  return 1
}

skill_dst="$skilldir/rexphone"
skill_installed=0
mkdir -p -- "$skilldir"
if [ "$skill_lang" = "ko" ]; then
  [ -f "$skill_src/SKILL.ko.md" ] || fail "Korean skill not found at $skill_src/SKILL.ko.md"
  if [ -L "$skill_dst" ]; then
    rm -f -- "$skill_dst"
  fi
  if [ ! -e "$skill_dst" ]; then
    mkdir -p -- "$skill_dst"
    printf 'rexphone-skill-install-v1\n' > "$skill_dst/.rexphone-skill-install"
    chmod 0644 "$skill_dst/.rexphone-skill-install"
    cp -- "$skill_src/SKILL.ko.md" "$skill_dst/SKILL.md"
    skill_installed=1
  elif is_managed_skill_dir "$skill_dst"; then
    if has_extra_skill_entries "$skill_dst"; then
      echo "Warning: $skill_dst contains extra files; leaving it untouched." >&2
    else
      printf 'rexphone-skill-install-v1\n' > "$skill_dst/.rexphone-skill-install"
      chmod 0644 "$skill_dst/.rexphone-skill-install"
      rm -f -- "$skill_dst/SKILL.md"
      cp -- "$skill_src/SKILL.ko.md" "$skill_dst/SKILL.md"
      skill_installed=1
    fi
  else
    echo "Warning: $skill_dst already exists and is not a symlink; leaving it untouched." >&2
  fi
else
  if [ -L "$skill_dst" ] || [ ! -e "$skill_dst" ]; then
    ln -sfn -- "$skill_src" "$skill_dst"
    skill_installed=1
  elif is_managed_skill_dir "$skill_dst"; then
    if has_extra_skill_entries "$skill_dst"; then
      echo "Warning: $skill_dst contains extra files; leaving it untouched." >&2
    else
      rm -f -- "$skill_dst/SKILL.md" "$skill_dst/.rexphone-skill-install"
      rmdir -- "$skill_dst"
      ln -sfn -- "$skill_src" "$skill_dst"
      skill_installed=1
    fi
  else
    echo "Warning: $skill_dst already exists and is not a symlink; leaving it untouched." >&2
  fi
fi

mkdir -p "$home_dir"
chmod 700 "$home_dir"
cfg="$home_dir/config.json"
if [ -f "$cfg" ] && jq -e 'type == "object"' "$cfg" >/dev/null 2>&1; then
  tmp="$(mktemp)"
  jq --arg b "$rex_bin" '.rex_bin = $b' "$cfg" > "$tmp" && mv "$tmp" "$cfg"
elif [ -f "$cfg" ]; then
  echo "Warning: $cfg is not valid JSON. Fix it and run ./install.sh again." >&2
else
  jq -n --arg b "$rex_bin" '{rex_bin: $b}' > "$cfg"
fi

node -e '
  const crypto = require("node:crypto");
  const fs = require("node:fs");
  const path = require("node:path");
  const [homeDir, cwd, appdir, prefix, skilldir, mode, skillLang, skillInstalled] = process.argv.slice(1);
  const manifestPath = path.join(homeDir, "install.json");
  let recordedSkillLang = skillInstalled === "1" ? skillLang : undefined;
  if (recordedSkillLang === undefined) {
    try {
      const prev = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      if (prev && typeof prev === "object" && (prev.skill_lang === "en" || prev.skill_lang === "ko")) {
        recordedSkillLang = prev.skill_lang;
      }
    } catch {}
  }
  const manifest = { version: 1, mode, cwd, appdir, prefix, skilldir };
  if (recordedSkillLang !== undefined) manifest.skill_lang = recordedSkillLang;
  const tmp = path.join(homeDir, `.install.json.${process.pid}.${crypto.randomBytes(6).toString("hex")}`);
  fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, manifestPath);
' -- "$home_dir" "$(pwd -P)" "$appdir" "$prefix" "$skilldir" "$install_mode" "$skill_lang" "$skill_installed"

mkdir -p "$config_dir/rexphone"
node -e '
  const fs = require("node:fs");
  const [srcPath, dstPath, appdir, prefix, pluginBin, rexphoneHome] = process.argv.slice(1);
  const luaQuote = (val) => "\"" + val.replace(/[\\"\x00-\x1f\x7f]/g, (ch) => {
    if (ch === "\\") return "\\\\";
    if (ch === "\"") return "\\\"";
    if (ch === "\n") return "\\n";
    if (ch === "\r") return "\\r";
    if (ch === "\t") return "\\t";
    return "\\" + String(ch.charCodeAt(0)).padStart(3, "0");
  }) + "\"";
  let out = fs.readFileSync(srcPath, "utf8");
  const placeholder = "local APPDIR = \"@APPDIR@\"";
  if (!out.includes(placeholder)) throw new Error("missing @APPDIR@ placeholder");
  out = out.replace(placeholder, () => `local APPDIR = ${luaQuote(appdir)}`);
  if (typeof prefix === "string" && prefix.length > 0 && out.includes("local PREFIX = \"@PREFIX@\"")) {
    out = out.replace("local PREFIX = \"@PREFIX@\"", () => `local PREFIX = ${luaQuote(prefix)}`);
  }
  if (typeof pluginBin === "string" && pluginBin.length > 0 && out.includes("local PLUGIN_BIN = \"@PLUGIN_BIN@\"")) {
    out = out.replace("local PLUGIN_BIN = \"@PLUGIN_BIN@\"", () => `local PLUGIN_BIN = ${luaQuote(pluginBin)}`);
  }
  if (typeof rexphoneHome === "string" && rexphoneHome.length > 0 && out.includes("local REXPHONE_HOME = \"@REXPHONE_HOME@\"")) {
    out = out.replace("local REXPHONE_HOME = \"@REXPHONE_HOME@\"", () => `local REXPHONE_HOME = ${luaQuote(rexphoneHome)}`);
  }
  fs.writeFileSync(dstPath, out);
' -- "$here/lua/rexphone.lua" "$config_dir/rexphone/init.lua" "$appdir" "$prefix" "$plugin_bin" "$home_dir"

line='require("rexphone").setup{}'
if ! grep -Eqs "require[[:space:]]*\(?[\"']rexphone[\"']" "$config_file" 2>/dev/null; then
  mkdir -p "$config_dir"
  [ -f "$config_file" ] && cp "$config_file" "$config_file.before-rexphone"
  printf '\n%s\n' "$line" >> "$config_file"
  if "$rex_bin" config check "$config_file" >/dev/null 2>&1 || ! "$rex_bin" config check --help >/dev/null 2>&1; then
    echo "Added $line to $config_file"
  else
    if [ -f "$config_file.before-rexphone" ]; then
      cp "$config_file.before-rexphone" "$config_file"
    else
      rm -f "$config_file"
    fi
    fail "Adding $line made $config_file invalid, so the previous file was restored."
  fi
fi

if ! "$rex_bin" config reload >/dev/null 2>&1; then
  echo 'Warning: rex config reload failed; run "rex config reload" manually.' >&2
fi

echo
"$bindir/rexphone" doctor || true
case ":$PATH:" in
  *":$bindir:"*) ;;
  *)
    echo
    echo "$bindir is not on your PATH. Add it with:"
    if [ "$os_name" = "Darwin" ]; then
      echo "  echo 'export PATH=\"$bindir:\$PATH\"' >> ~/.zprofile && export PATH=\"$bindir:\$PATH\""
    else
      echo "  echo 'export PATH=\"$bindir:\$PATH\"' >> ~/.profile && export PATH=\"$bindir:\$PATH\""
    fi
    ;;
esac
echo
if [ "$skill_installed" = 1 ]; then
  echo "Installed agent skill at $skill_dst"
fi
echo "Installed RexPhone. Open Rex's Command Palette and choose 'Open Phone Pane', or run: rexphone devices"
