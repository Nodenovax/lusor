//! `lusor skills` command: lists and installs Lusor skills in a single language (`en` or `ko`).
//!
//! Enforces bounded downloads, manual redirect validation, symlink and path-traversal
//! refusal on both archives and filesystem targets, ancestor realpath confinement,
//! local source/target overlap refusal, atomic file writes via `O_EXCL` temp file +
//! `rename`, and managed-twin-only EN <-> KO switching.

use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, OpenOptions};
use std::io::{Cursor, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use flate2::read::GzDecoder;
use serde::Serialize;
use tar::{Archive, EntryType};
use url::Url;

use crate::{
    is_loopback_host, print_error_exit, print_json_exit, print_stdout_text, take_flag_value,
    CliError, EXIT_OK,
};

/// Default archive URL for the public `lusor-ai/skills` catalog.
pub const DEFAULT_SKILLS_SOURCE_URL: &str =
    "https://codeload.github.com/lusor-ai/skills/tar.gz/refs/heads/main";
/// Environment variable overriding the default catalog URL.
pub const SKILLS_SOURCE_URL_ENV: &str = "LUSOR_SKILLS_SOURCE_URL";

const MAX_ARCHIVE_BYTES: usize = 50 * 1024 * 1024;
const MAX_EXTRACTED_BYTES: usize = 100 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES: usize = 10_000;
const MAX_REDIRECTS: usize = 5;
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(30);

static TMP_COUNTER: AtomicU64 = AtomicU64::new(0);

const SKILLS_USAGE: &str = "\
lusor skills: list and install Lusor skills in one language at a time.

Usage:
  lusor skills list [--lang <en|ko>] [--group <core|apps|kits|all>] [--source <dir|url>] [--json]
  lusor skills install [--lang <en|ko>] [--skill <name>...] [--group <core|apps|kits|all>]
                       [--agent <claude|cursor|codex|pi|agents>] [--scope <user|project>]
                       [--target <dir>] [--source <dir|url>] [--dry-run] [--json]

Options:
  --lang <en|ko>                           Language to list or install (default: en)
  --group <core|apps|kits|all>             Filter by skill group (default: all)
  --skill <name>                           Install specific skill name (repeatable or comma-separated)
  --source <dir|url>                       Read skills from a local directory or tar.gz URL
  --agent <claude|cursor|codex|pi|agents>  Target agent skills directory (default: agents)
  --scope <user|project>                   Install under home or current working directory (default: user)
  --target <dir>                           Install into an explicit directory
  --dry-run                                Preview planned writes and removals without writing to disk
  --json                                   Print JSON output (default)
  -h, --help                               Show this help text
";

/// Supported skill languages.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SkillLang {
    /// English (`SKILL.md`).
    En,
    /// Korean (`SKILL.ko.md` promoted to `SKILL.md`).
    Ko,
}

/// Skill catalog group.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SkillGroup {
    /// Core Lusor agent skills.
    Core,
    /// App-specific workflow skills.
    Apps,
    /// Multi-step workflow kits.
    Kits,
}

impl SkillGroup {
    const fn as_str(self) -> &'static str {
        match self {
            Self::Core => "core",
            Self::Apps => "apps",
            Self::Kits => "kits",
        }
    }
}

/// Filter over [`SkillGroup`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SkillGroupFilter {
    /// Core skills only.
    Core,
    /// App skills only.
    Apps,
    /// Kits only.
    Kits,
    /// All skill groups.
    All,
}

impl SkillGroupFilter {
    const fn matches(self, group: SkillGroup) -> bool {
        match self {
            Self::All => true,
            Self::Core => matches!(group, SkillGroup::Core),
            Self::Apps => matches!(group, SkillGroup::Apps),
            Self::Kits => matches!(group, SkillGroup::Kits),
        }
    }

    const fn as_str(self) -> &'static str {
        match self {
            Self::Core => "core",
            Self::Apps => "apps",
            Self::Kits => "kits",
            Self::All => "all",
        }
    }
}

/// Supported target agent presets for skill installation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SkillAgent {
    /// Claude Code (`.claude/skills`).
    Claude,
    /// Cursor (`.cursor/skills`).
    Cursor,
    /// Codex (`.codex/skills`).
    Codex,
    /// Pi (`.pi/agent/skills` or `.pi/skills`).
    Pi,
    /// Generic `.agents/skills`.
    Agents,
}

/// Scope for agent-preset target directory resolution.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SkillScope {
    /// Install under the user's home directory.
    User,
    /// Install under the current project directory.
    Project,
}

/// One skill item returned by `lusor skills list`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillListItem {
    /// Skill folder name.
    pub name: String,
    /// Skill group (`core`, `apps`, or `kits`).
    pub group: SkillGroup,
    /// Description from active-language frontmatter.
    pub description: String,
    /// Effective language (`en` or `ko`).
    pub language: SkillLang,
    /// `true` when `ko` was requested but no `SKILL.ko.md` exists.
    pub fallback: bool,
    /// Available languages for this skill.
    pub available_languages: Vec<SkillLang>,
    /// Optional target platforms declared in frontmatter.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub platform: Option<Vec<String>>,
    /// Optional capabilities declared in frontmatter.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub capabilities: Option<Vec<String>>,
    /// Reference files selected for the effective language.
    pub references: Vec<String>,
}

/// JSON report returned by `lusor skills list`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillsListReport {
    /// Always `true` on success.
    pub ok: bool,
    /// Action name (`"list"`).
    pub action: &'static str,
    /// Requested language.
    pub lang: SkillLang,
    /// Group filter applied.
    pub group: SkillGroupFilter,
    /// Resolved source path or sanitized URL.
    pub source: String,
    /// Number of returned skills.
    pub count: usize,
    /// Discovered skill metadata.
    pub skills: Vec<SkillListItem>,
}

/// One installed skill summary returned by `lusor skills install`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledSkillResult {
    /// Skill name.
    pub name: String,
    /// Skill group.
    pub group: SkillGroup,
    /// Installed skill directory path.
    pub target_dir: String,
    /// Effective installed language.
    pub language: SkillLang,
    /// `true` when `ko` was requested and English was installed as fallback.
    pub fallback: bool,
    /// Relative destination files written (or planned in `--dry-run`).
    pub files: Vec<String>,
    /// Relative stale opposite-language files removed (or planned in `--dry-run`).
    pub removed: Vec<String>,
}

/// JSON report returned by `lusor skills install`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillsInstallReport {
    /// Always `true` on success.
    pub ok: bool,
    /// Action name (`"install"`).
    pub action: &'static str,
    /// Whether disk changes were skipped.
    pub dry_run: bool,
    /// Requested language.
    pub lang: SkillLang,
    /// Group filter applied.
    pub group: SkillGroupFilter,
    /// Source path or sanitized URL.
    pub source: String,
    /// Confined target root directory.
    pub target: String,
    /// Target agent preset when `--target` was not specified.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub agent: Option<SkillAgent>,
    /// Target scope when `--target` was not specified.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scope: Option<SkillScope>,
    /// Number of skills installed.
    pub count: usize,
    /// Per-skill installation summaries.
    pub installed: Vec<InstalledSkillResult>,
}

#[derive(Debug, Default, Clone)]
struct ParsedFrontmatter {
    description: Option<String>,
    platform: Option<Vec<String>>,
    capabilities: Option<Vec<String>>,
}

#[derive(Debug, Clone)]
struct DiscoveredSkill {
    name: String,
    group: SkillGroup,
    dir: PathBuf,
    has_korean: bool,
    english: ParsedFrontmatter,
    korean: Option<ParsedFrontmatter>,
    references: Vec<String>,
}

#[derive(Debug)]
struct SourceFileEntry {
    rel_path: String,
    abs_path: PathBuf,
    mode: u32,
}

#[derive(Debug)]
struct PlannedCopy {
    src_path: PathBuf,
    rel_dest: String,
    dest_path: PathBuf,
    mode: u32,
}

#[derive(Debug)]
struct PlannedRemoval {
    rel_dest: String,
    dest_path: PathBuf,
}

#[derive(Debug)]
struct PlannedSkillInstall {
    name: String,
    group: SkillGroup,
    dest_dir: PathBuf,
    language: SkillLang,
    fallback: bool,
    copies: Vec<PlannedCopy>,
    removals: Vec<PlannedRemoval>,
}

struct TempDirGuard {
    path: PathBuf,
}

impl TempDirGuard {
    fn create(prefix: &str) -> Result<Self, CliError> {
        let base = std::env::temp_dir();
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_nanos());
        let seq = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = base.join(format!("{prefix}{}-{seq}-{nanos}", std::process::id()));
        fs::create_dir(&dir).map_err(|err| {
            CliError::runtime("io_error", format!("failed to create temp dir: {err}"))
        })?;
        Ok(Self { path: dir })
    }
}

impl Drop for TempDirGuard {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

/// Normalizes a language tag (`en`, `en-US`, `ko`, `ko-KR`) into [`SkillLang`].
#[must_use]
pub fn normalize_skill_lang(raw: &str) -> Option<SkillLang> {
    let lower = raw.trim().to_ascii_lowercase();
    let valid_chars = lower
        .bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    if !valid_chars {
        return None;
    }
    if lower == "en" || lower.starts_with("en-") {
        return Some(SkillLang::En);
    }
    if lower == "ko" || lower.starts_with("ko-") {
        return Some(SkillLang::Ko);
    }
    None
}

/// Validates a skill folder name (`^[a-z0-9][a-z0-9-]*$`).
#[must_use]
pub fn is_valid_skill_name(name: &str) -> bool {
    let bytes = name.as_bytes();
    let Some(&first) = bytes.first() else {
        return false;
    };
    (first.is_ascii_lowercase() || first.is_ascii_digit())
        && bytes
            .iter()
            .all(|&b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// Validates that a skills archive URL uses `https://` or loopback `http://` with no credentials.
///
/// # Errors
///
/// Returns exit-2 [`CliError`] if the URL is malformed, carries credentials, or uses
/// non-loopback plaintext HTTP.
pub fn validate_skills_source_url(raw: &str, label: &str) -> Result<Url, CliError> {
    let parsed = Url::parse(raw.trim()).map_err(|_| {
        CliError::bad_request(
            "bad_request",
            format!("{label} must be a valid https or loopback http URL"),
        )
    })?;
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(CliError::bad_request(
            "bad_request",
            format!("{label} must not include credentials"),
        ));
    }
    if parsed.scheme() == "https" {
        return Ok(parsed);
    }
    if parsed.scheme() == "http" && parsed.host_str().is_some_and(is_loopback_host) {
        return Ok(parsed);
    }
    Err(CliError::bad_request(
        "bad_request",
        format!("{label} must use https (or http only on loopback hosts)"),
    ))
}

fn sanitize_url_for_display(url: &Url) -> String {
    let host = url.host_str().unwrap_or("");
    let port = url.port().map_or(String::new(), |p| format!(":{p}"));
    format!("{}://{host}{port}{}", url.scheme(), url.path())
}

fn assert_not_symlink(path: &Path, label: &str) -> Result<Option<fs::Metadata>, CliError> {
    match fs::symlink_metadata(path) {
        Ok(meta) => {
            if meta.file_type().is_symlink() {
                return Err(CliError::bad_request(
                    "unsafe_path",
                    format!("refusing symbolic link at {label}: {}", path.display()),
                ));
            }
            Ok(Some(meta))
        }
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(err) => Err(CliError::runtime(
            "io_error",
            format!("failed to inspect {label} ({}): {err}", path.display()),
        )),
    }
}

fn read_dir_paths_sorted(dir: &Path) -> Result<Vec<PathBuf>, CliError> {
    let entries = fs::read_dir(dir).map_err(|err| {
        CliError::runtime(
            "io_error",
            format!("failed to read directory {}: {err}", dir.display()),
        )
    })?;
    let mut paths = Vec::new();
    for entry_res in entries {
        let entry = entry_res.map_err(|err| {
            CliError::runtime(
                "io_error",
                format!("failed to read entry in {}: {err}", dir.display()),
            )
        })?;
        paths.push(entry.path());
    }
    paths.sort();
    Ok(paths)
}

fn normalize_lexical(path: &Path) -> Result<PathBuf, CliError> {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::Prefix(prefix) => out.push(prefix.as_os_str()),
            Component::RootDir => out.push(comp.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                if !out.pop() {
                    return Err(CliError::bad_request(
                        "unsafe_path",
                        format!("path escapes root: {}", path.display()),
                    ));
                }
            }
            Component::Normal(seg) => out.push(seg),
        }
    }
    Ok(out)
}

fn path_anchor_root(path: &Path) -> PathBuf {
    let mut root = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::Prefix(_) | Component::RootDir => root.push(comp.as_os_str()),
            _ => break,
        }
    }
    if root.as_os_str().is_empty() {
        PathBuf::from(std::path::MAIN_SEPARATOR_STR)
    } else {
        root
    }
}

fn paths_overlap(a: &Path, b: &Path) -> bool {
    a == b || a.starts_with(b) || b.starts_with(a)
}

#[cfg(target_os = "macos")]
fn normalize_darwin_alias(path: PathBuf) -> PathBuf {
    for (alias, canonical) in [("/tmp", "/private/tmp"), ("/var", "/private/var")] {
        let alias_path = Path::new(alias);
        if let Ok(rest) = path.strip_prefix(alias_path) {
            if fs::symlink_metadata(alias_path).is_ok_and(|m| m.file_type().is_symlink())
                && fs::canonicalize(alias_path).is_ok_and(|c| c == Path::new(canonical))
            {
                return Path::new(canonical).join(rest);
            }
        }
    }
    path
}

#[cfg(not(target_os = "macos"))]
fn normalize_darwin_alias(path: PathBuf) -> PathBuf {
    path
}

fn assert_path_components_not_symlink(
    target: &Path,
    anchor: &Path,
    label: &str,
) -> Result<(), CliError> {
    let rel = target.strip_prefix(anchor).map_err(|_| {
        CliError::bad_request(
            "unsafe_path",
            format!(
                "{label} escapes anchor {}: {}",
                anchor.display(),
                target.display()
            ),
        )
    })?;
    if rel.as_os_str().is_empty() {
        if let Some(meta) = assert_not_symlink(anchor, label)? {
            if !meta.is_dir() {
                return Err(CliError::bad_request(
                    "unsafe_path",
                    format!("{label} path is not a directory: {}", anchor.display()),
                ));
            }
        }
        return Ok(());
    }

    let mut current = anchor.to_path_buf();
    for comp in rel.components() {
        match comp {
            Component::Normal(seg) => {
                current.push(seg);
                let Some(meta) = assert_not_symlink(&current, label)? else {
                    break;
                };
                if !meta.is_dir() {
                    return Err(CliError::bad_request(
                        "unsafe_path",
                        format!(
                            "{label} path component is not a directory: {}",
                            current.display()
                        ),
                    ));
                }
            }
            Component::CurDir => {}
            _ => {
                return Err(CliError::bad_request(
                    "unsafe_path",
                    format!(
                        "{label} contains disallowed path component: {}",
                        target.display()
                    ),
                ));
            }
        }
    }
    Ok(())
}

/// Resolves and confines a target installation directory against symlinks and ancestor escapes.
fn resolve_confined_target(
    raw_target: &Path,
    base_dir: Option<&Path>,
    cwd: &Path,
) -> Result<(PathBuf, PathBuf), CliError> {
    let abs_target = if raw_target.is_absolute() {
        raw_target.to_path_buf()
    } else {
        cwd.join(raw_target)
    };
    let normalized_target = normalize_darwin_alias(normalize_lexical(&abs_target)?);

    if let Some(base) = base_dir {
        let abs_base = if base.is_absolute() {
            base.to_path_buf()
        } else {
            cwd.join(base)
        };
        let norm_base = normalize_darwin_alias(normalize_lexical(&abs_base)?);
        let anchor = fs::canonicalize(&norm_base).map_err(|err| {
            if err.kind() == std::io::ErrorKind::NotFound {
                CliError::bad_request(
                    "not_found",
                    format!("base directory not found: {}", norm_base.display()),
                )
            } else {
                CliError::runtime("io_error", format!("failed to canonicalize base: {err}"))
            }
        })?;
        let anchor_meta = assert_not_symlink(&anchor, "target anchor")?;
        if !anchor_meta.is_some_and(|m| m.is_dir()) {
            return Err(CliError::bad_request(
                "unsafe_path",
                format!("target base is not a directory: {}", anchor.display()),
            ));
        }
        let rel = normalized_target.strip_prefix(&norm_base).map_err(|_| {
            CliError::bad_request(
                "unsafe_path",
                format!(
                    "target path escapes base directory: {}",
                    raw_target.display()
                ),
            )
        })?;
        let anchored_target = if rel.as_os_str().is_empty() {
            anchor.clone()
        } else {
            anchor.join(rel)
        };
        assert_path_components_not_symlink(&anchored_target, &anchor, "target")?;
        return Ok((anchored_target, anchor));
    }

    let root = path_anchor_root(&normalized_target);
    assert_path_components_not_symlink(&normalized_target, &root, "target")?;

    let mut existing = normalized_target.clone();
    let mut missing_tail = Vec::new();
    while fs::symlink_metadata(&existing).is_err() {
        let Some(name) = existing.file_name() else {
            break;
        };
        missing_tail.push(name.to_os_string());
        if !existing.pop() {
            break;
        }
    }
    let canonical_ancestor = fs::canonicalize(&existing).map_err(|err| {
        CliError::bad_request(
            "unsafe_path",
            format!(
                "failed to resolve target ancestor {}: {err}",
                existing.display()
            ),
        )
    })?;
    let mut confined = canonical_ancestor.clone();
    for seg in missing_tail.into_iter().rev() {
        confined.push(seg);
    }
    assert_path_components_not_symlink(&confined, &canonical_ancestor, "target")?;
    Ok((confined, canonical_ancestor))
}

fn ensure_safe_directory(dir: &Path, anchor: &Path, label: &str) -> Result<(), CliError> {
    let rel = dir.strip_prefix(anchor).map_err(|_| {
        CliError::bad_request(
            "unsafe_path",
            format!(
                "{label} escapes anchor {}: {}",
                anchor.display(),
                dir.display()
            ),
        )
    })?;
    let mut current = anchor.to_path_buf();
    for comp in rel.components() {
        let Component::Normal(seg) = comp else {
            continue;
        };
        current.push(seg);
        match assert_not_symlink(&current, label)? {
            None => {
                if let Err(err) = fs::create_dir(&current) {
                    if err.kind() != std::io::ErrorKind::AlreadyExists {
                        return Err(CliError::runtime(
                            "io_error",
                            format!("failed to create directory {}: {err}", current.display()),
                        ));
                    }
                }
                let created = assert_not_symlink(&current, label)?;
                if !created.is_some_and(|m| m.is_dir()) {
                    return Err(CliError::bad_request(
                        "unsafe_path",
                        format!(
                            "{label} path component is not a directory: {}",
                            current.display()
                        ),
                    ));
                }
            }
            Some(meta) if !meta.is_dir() => {
                return Err(CliError::bad_request(
                    "unsafe_path",
                    format!(
                        "{label} path component is not a directory: {}",
                        current.display()
                    ),
                ));
            }
            Some(_) => {}
        }
    }
    Ok(())
}

// INVARIANT: write to a fresh O_EXCL sibling temp file and rename so existing hard links are replaced, never mutated.
fn write_file_atomically(
    dest_path: &Path,
    content: &[u8],
    mode: u32,
    label: &str,
) -> Result<(), CliError> {
    if let Some(existing) = assert_not_symlink(dest_path, label)? {
        if !existing.is_file() {
            return Err(CliError::bad_request(
                "unsafe_path",
                format!(
                    "refusing non-regular entry at {label}: {}",
                    dest_path.display()
                ),
            ));
        }
    }

    let parent = dest_path.parent().ok_or_else(|| {
        CliError::bad_request(
            "unsafe_path",
            format!(
                "destination has no parent directory: {}",
                dest_path.display()
            ),
        )
    })?;

    let seq = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    let tmp_path = parent.join(format!(".lusor-tmp-{}-{seq}-{nanos}", std::process::id()));

    let write_res = (|| -> Result<(), CliError> {
        let mut opts = OpenOptions::new();
        opts.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            let file_mode = if (mode & 0o111) != 0 {
                mode & 0o777
            } else {
                0o644
            };
            opts.mode(file_mode);
        }
        let mut file = opts.open(&tmp_path).map_err(|err| {
            CliError::runtime(
                "io_error",
                format!("failed to create temp file {}: {err}", tmp_path.display()),
            )
        })?;
        file.write_all(content).map_err(|err| {
            CliError::runtime(
                "io_error",
                format!("failed to write temp file {}: {err}", tmp_path.display()),
            )
        })?;
        #[cfg(unix)]
        if (mode & 0o111) != 0 {
            use std::os::unix::fs::PermissionsExt;
            file.set_permissions(fs::Permissions::from_mode(mode & 0o777))
                .map_err(|err| {
                    CliError::runtime(
                        "io_error",
                        format!("failed to set permissions on {}: {err}", tmp_path.display()),
                    )
                })?;
        }
        drop(file);

        if let Some(pre) = assert_not_symlink(dest_path, label)? {
            if !pre.is_file() {
                return Err(CliError::bad_request(
                    "unsafe_path",
                    format!(
                        "refusing non-regular entry at {label}: {}",
                        dest_path.display()
                    ),
                ));
            }
        }
        fs::rename(&tmp_path, dest_path).map_err(|err| {
            CliError::runtime(
                "io_error",
                format!(
                    "failed to move {} into {}: {err}",
                    tmp_path.display(),
                    dest_path.display()
                ),
            )
        })?;
        Ok(())
    })();

    if write_res.is_err() {
        let _ = fs::remove_file(&tmp_path);
    }
    write_res
}

fn assert_directory_no_symlinks(dir: &Path, label: &str) -> Result<(), CliError> {
    let Some(meta) = assert_not_symlink(dir, label)? else {
        return Ok(());
    };
    if !meta.is_dir() {
        return Err(CliError::bad_request(
            "unsafe_path",
            format!("expected directory at {label}: {}", dir.display()),
        ));
    }
    for child in read_dir_paths_sorted(dir)? {
        let Some(child_meta) = assert_not_symlink(&child, label)? else {
            continue;
        };
        if child_meta.is_dir() {
            assert_directory_no_symlinks(&child, label)?;
        } else if !child_meta.is_file() {
            return Err(CliError::bad_request(
                "unsafe_path",
                format!("refusing non-regular entry at {label}: {}", child.display()),
            ));
        }
    }
    Ok(())
}

fn sanitize_tar_entry_path(raw_bytes: &[u8]) -> Result<String, CliError> {
    if raw_bytes.is_empty() || raw_bytes.contains(&0) {
        return Err(CliError::bad_request(
            "unsafe_archive",
            "archive contains an empty or NUL-byte entry path",
        ));
    }
    let raw = std::str::from_utf8(raw_bytes).map_err(|_| {
        CliError::bad_request("unsafe_archive", "archive contains a non-UTF-8 entry path")
    })?;
    if raw.starts_with('/')
        || raw.starts_with('\\')
        || raw.contains('\\')
        || (raw.len() >= 2 && raw.as_bytes()[0].is_ascii_alphabetic() && raw.as_bytes()[1] == b':')
    {
        return Err(CliError::bad_request(
            "unsafe_archive",
            format!("archive contains absolute or unsafe path: {raw}"),
        ));
    }
    let stripped = raw.trim_end_matches('/');
    let mut cleaned = Vec::new();
    for seg in stripped.split('/') {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." {
            return Err(CliError::bad_request(
                "unsafe_archive",
                format!("archive contains path traversal: {raw}"),
            ));
        }
        cleaned.push(seg);
    }
    Ok(cleaned.join("/"))
}

enum ValidatedTarEntry {
    Dir(String),
    File {
        path: String,
        mode: u32,
        offset: usize,
        len: usize,
    },
}

fn read_validated_tar_entries(tar_bytes: &[u8]) -> Result<Vec<ValidatedTarEntry>, CliError> {
    let mut archive = Archive::new(Cursor::new(tar_bytes));
    let raw_entries = archive.entries().map_err(|err| {
        CliError::bad_request("unsafe_archive", format!("invalid tar archive: {err}"))
    })?;

    let mut entries = Vec::new();
    let mut total_extracted = 0usize;

    for entry_res in raw_entries {
        let entry = entry_res.map_err(|err| {
            CliError::bad_request("unsafe_archive", format!("malformed tar entry: {err}"))
        })?;
        let entry_type = entry.header().entry_type();
        if matches!(entry_type, EntryType::XGlobalHeader) {
            continue;
        }
        let raw_path_bytes = entry.path_bytes().into_owned();
        let display_path = String::from_utf8_lossy(&raw_path_bytes).into_owned();

        match entry_type {
            EntryType::Symlink => {
                return Err(CliError::bad_request(
                    "unsafe_archive",
                    format!("archive contains symbolic link: {display_path}"),
                ));
            }
            EntryType::Link => {
                return Err(CliError::bad_request(
                    "unsafe_archive",
                    format!("archive contains hard link: {display_path}"),
                ));
            }
            EntryType::Regular | EntryType::Directory => {}
            other => {
                return Err(CliError::bad_request(
                    "unsafe_archive",
                    format!("archive contains unsupported entry type {other:?}: {display_path}"),
                ));
            }
        }

        let safe_path = sanitize_tar_entry_path(&raw_path_bytes)?;
        if safe_path.is_empty() {
            continue;
        }

        if entry_type == EntryType::Directory {
            entries.push(ValidatedTarEntry::Dir(safe_path));
        } else {
            let mode = entry.header().mode().unwrap_or(0o644);
            let offset = usize::try_from(entry.raw_file_position()).map_err(|_| {
                CliError::bad_request("unsafe_archive", "archive entry offset overflow")
            })?;
            let len = usize::try_from(entry.size()).map_err(|_| {
                CliError::bad_request("unsafe_archive", "archive entry size overflow")
            })?;
            if offset
                .checked_add(len)
                .is_none_or(|end| end > tar_bytes.len())
            {
                return Err(CliError::bad_request(
                    "unsafe_archive",
                    format!("archive entry {safe_path} is truncated"),
                ));
            }
            total_extracted = total_extracted.saturating_add(len);
            if total_extracted > MAX_EXTRACTED_BYTES {
                return Err(CliError::bad_request(
                    "unsafe_archive",
                    "archive exceeds maximum extracted size",
                ));
            }
            entries.push(ValidatedTarEntry::File {
                path: safe_path,
                mode,
                offset,
                len,
            });
        }

        if entries.len() > MAX_ARCHIVE_ENTRIES {
            return Err(CliError::bad_request(
                "unsafe_archive",
                format!("archive exceeds {MAX_ARCHIVE_ENTRIES} entries"),
            ));
        }
    }

    Ok(entries)
}

/// Safely extracts a `.tar.gz` archive into `dest_dir`.
///
/// Inspects every entry in memory before writing anything to disk, refusing symlinks,
/// hard links, non-regular entries, absolute paths, `..` traversal, and oversized streams.
///
/// # Errors
///
/// Returns exit-2 [`CliError`] with code `"unsafe_archive"` on any archive violation.
pub fn extract_tar_gz_safely(archive_bytes: &[u8], dest_dir: &Path) -> Result<(), CliError> {
    let mut decoder =
        GzDecoder::new(Cursor::new(archive_bytes)).take((MAX_EXTRACTED_BYTES + 1) as u64);
    let mut tar_bytes = Vec::new();
    decoder.read_to_end(&mut tar_bytes).map_err(|err| {
        CliError::bad_request(
            "unsafe_archive",
            format!("failed to decompress skills archive: {err}"),
        )
    })?;
    if tar_bytes.len() > MAX_EXTRACTED_BYTES {
        return Err(CliError::bad_request(
            "unsafe_archive",
            "archive exceeds maximum extracted size",
        ));
    }
    if tar_bytes.len() < 512 {
        return Err(CliError::bad_request(
            "unsafe_archive",
            "skills archive is truncated or not a valid tar stream",
        ));
    }

    let entries = read_validated_tar_entries(&tar_bytes)?;
    let root_canonical = fs::canonicalize(dest_dir).map_err(|err| {
        CliError::runtime(
            "io_error",
            format!("failed to canonicalize extract dir: {err}"),
        )
    })?;

    for entry in entries {
        match entry {
            ValidatedTarEntry::Dir(rel) => {
                let out_path = root_canonical.join(&rel);
                ensure_safe_directory(&out_path, &root_canonical, "archive dir")?;
            }
            ValidatedTarEntry::File {
                path: rel,
                mode,
                offset,
                len,
            } => {
                let out_path = root_canonical.join(&rel);
                if let Some(parent) = out_path.parent() {
                    ensure_safe_directory(parent, &root_canonical, "archive parent dir")?;
                }
                write_file_atomically(
                    &out_path,
                    &tar_bytes[offset..offset + len],
                    mode,
                    "archive file",
                )?;
            }
        }
    }

    Ok(())
}

fn fetch_archive_bytes(url: &Url, max_bytes: usize) -> Result<Vec<u8>, CliError> {
    let agent = ureq::Agent::config_builder()
        .http_status_as_error(false)
        .max_redirects(0)
        .max_redirects_will_error(false)
        .timeout_global(Some(DOWNLOAD_TIMEOUT))
        .build()
        .new_agent();

    let mut current = url.clone();
    for redirects in 0..=MAX_REDIRECTS {
        let display_url = sanitize_url_for_display(&current);
        let mut response = agent
            .get(current.as_str())
            .header("User-Agent", "lusor-cli")
            .call()
            .map_err(|err| {
                CliError::runtime(
                    "download_failed",
                    format!("could not fetch {display_url}: {err}"),
                )
            })?;

        let status = response.status().as_u16();
        if matches!(status, 301 | 302 | 303 | 307 | 308) {
            let location = response
                .headers()
                .get("location")
                .and_then(|v| v.to_str().ok())
                .map(str::trim)
                .filter(|s| !s.is_empty());
            let Some(loc) = location else {
                return Err(CliError::runtime(
                    "download_failed",
                    format!("{display_url} returned HTTP {status} without a Location header"),
                ));
            };
            if redirects == MAX_REDIRECTS {
                return Err(CliError::bad_request(
                    "bad_request",
                    format!(
                        "too many redirects (max {MAX_REDIRECTS}) while fetching {display_url}"
                    ),
                ));
            }
            let next_url = current.join(loc).map_err(|_| {
                CliError::bad_request(
                    "bad_request",
                    format!("invalid redirect target from {display_url}"),
                )
            })?;
            current = validate_skills_source_url(next_url.as_str(), "redirect URL")?;
            continue;
        }

        if !(200..300).contains(&status) {
            return Err(CliError::runtime(
                "download_failed",
                format!("{display_url} returned HTTP {status}"),
            ));
        }

        if let Some(cl) = response
            .headers()
            .get("content-length")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.trim().parse::<usize>().ok())
        {
            if cl > max_bytes {
                return Err(CliError::bad_request(
                    "unsafe_archive",
                    format!("skills archive exceeds {max_bytes} bytes"),
                ));
            }
        }

        let mut reader = response.body_mut().as_reader().take((max_bytes + 1) as u64);
        let mut buf = Vec::new();
        reader.read_to_end(&mut buf).map_err(|err| {
            CliError::runtime(
                "download_failed",
                format!("could not read {display_url}: {err}"),
            )
        })?;
        if buf.len() > max_bytes {
            return Err(CliError::bad_request(
                "unsafe_archive",
                format!("skills archive exceeds {max_bytes} bytes"),
            ));
        }
        return Ok(buf);
    }

    Err(CliError::bad_request(
        "bad_request",
        format!("too many redirects (max {MAX_REDIRECTS})"),
    ))
}

fn unwrap_single_root_dir(dir: &Path) -> Result<PathBuf, CliError> {
    let entries = read_dir_paths_sorted(dir)?;
    if entries.len() != 1 {
        return Ok(dir.to_path_buf());
    }
    let only = &entries[0];
    let meta = assert_not_symlink(only, "archive root")?;
    if meta.is_some_and(|m| m.is_dir()) && !has_skill_md(only)? {
        return Ok(only.clone());
    }
    Ok(dir.to_path_buf())
}

fn has_skill_md(dir: &Path) -> Result<bool, CliError> {
    let meta = assert_not_symlink(&dir.join("SKILL.md"), "source skill")?;
    Ok(meta.is_some_and(|m| m.is_file()))
}

fn strip_yaml_quotes(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.len() >= 2
        && ((trimmed.starts_with('"') && trimmed.ends_with('"'))
            || (trimmed.starts_with('\'') && trimmed.ends_with('\'')))
    {
        return trimmed[1..trimmed.len() - 1].to_string();
    }
    trimmed.to_string()
}

fn parse_inline_yaml_list(raw: &str) -> Option<Vec<String>> {
    let trimmed = raw.trim();
    let inner = trimmed.strip_prefix('[')?.strip_suffix(']')?;
    let items: Vec<String> = inner
        .split(',')
        .map(strip_yaml_quotes)
        .filter(|s| !s.is_empty())
        .collect();
    Some(items)
}

fn read_yaml_list_field(fm_lines: &[&str], idx: &mut usize, val: &str) -> Vec<String> {
    if let Some(inline) = parse_inline_yaml_list(val) {
        *idx += 1;
        return inline;
    }
    if !val.is_empty() {
        *idx += 1;
        let cleaned = strip_yaml_quotes(val);
        return if cleaned.is_empty() {
            Vec::new()
        } else {
            vec![cleaned]
        };
    }
    let mut items = Vec::new();
    *idx += 1;
    while *idx < fm_lines.len() {
        let sub = fm_lines[*idx].trim();
        if let Some(item) = sub.strip_prefix('-') {
            let cleaned = strip_yaml_quotes(item);
            if !cleaned.is_empty() {
                items.push(cleaned);
            }
            *idx += 1;
        } else if sub.is_empty() {
            *idx += 1;
        } else {
            break;
        }
    }
    items
}

fn parse_frontmatter(path: &Path) -> ParsedFrontmatter {
    let Ok(content) = fs::read_to_string(path) else {
        return ParsedFrontmatter::default();
    };
    let mut lines = content.lines();
    if lines.next().map(str::trim) != Some("---") {
        return ParsedFrontmatter::default();
    }

    let mut fm_lines = Vec::new();
    let mut closed = false;
    for line in lines {
        if line.trim() == "---" {
            closed = true;
            break;
        }
        fm_lines.push(line);
    }
    if !closed {
        return ParsedFrontmatter::default();
    }

    let mut out = ParsedFrontmatter::default();
    let mut idx = 0;
    while idx < fm_lines.len() {
        let line = fm_lines[idx];
        let trimmed = line.trim();
        if trimmed.is_empty()
            || trimmed.starts_with('#')
            || line.starts_with(' ')
            || line.starts_with('\t')
        {
            idx += 1;
            continue;
        }
        let Some((key, val_raw)) = trimmed.split_once(':') else {
            idx += 1;
            continue;
        };
        let key = key.trim();
        let val = val_raw.trim();

        match key {
            "description" => {
                if matches!(val, ">" | "|" | ">-" | "|-") {
                    let mut parts = Vec::new();
                    idx += 1;
                    while idx < fm_lines.len()
                        && (fm_lines[idx].starts_with(' ')
                            || fm_lines[idx].starts_with('\t')
                            || fm_lines[idx].trim().is_empty())
                    {
                        let seg = fm_lines[idx].trim();
                        if !seg.is_empty() {
                            parts.push(seg.to_string());
                        }
                        idx += 1;
                    }
                    if !parts.is_empty() {
                        out.description = Some(parts.join(" "));
                    }
                    continue;
                }
                let cleaned = strip_yaml_quotes(val);
                if !cleaned.is_empty() {
                    out.description = Some(cleaned);
                }
                idx += 1;
            }
            "platform" => {
                let items = read_yaml_list_field(&fm_lines, &mut idx, val);
                if !items.is_empty() {
                    out.platform = Some(items);
                }
            }
            "capabilities" => {
                let items = read_yaml_list_field(&fm_lines, &mut idx, val);
                if !items.is_empty() {
                    out.capabilities = Some(items);
                }
            }
            _ => idx += 1,
        }
    }

    out
}

#[cfg(unix)]
fn file_mode_bits(meta: &fs::Metadata) -> u32 {
    use std::os::unix::fs::PermissionsExt;
    meta.permissions().mode() & 0o777
}

#[cfg(not(unix))]
fn file_mode_bits(_meta: &fs::Metadata) -> u32 {
    0o644
}

fn collect_source_files(root: &Path, current: &Path) -> Result<Vec<SourceFileEntry>, CliError> {
    let names = read_dir_paths_sorted(current)?;

    let mut out = Vec::new();
    for abs_path in names {
        let Some(meta) = assert_not_symlink(&abs_path, "source skill")? else {
            continue;
        };
        if meta.is_dir() {
            out.extend(collect_source_files(root, &abs_path)?);
        } else if meta.is_file() {
            let rel = abs_path.strip_prefix(root).map_err(|_| {
                CliError::bad_request("unsafe_path", "source file escaped skill root")
            })?;
            let rel_path = rel
                .components()
                .map(|c| c.as_os_str().to_string_lossy().into_owned())
                .collect::<Vec<_>>()
                .join("/");
            out.push(SourceFileEntry {
                rel_path,
                abs_path,
                mode: file_mode_bits(&meta),
            });
        } else {
            return Err(CliError::bad_request(
                "unsafe_path",
                format!(
                    "refusing non-regular entry in source: {}",
                    abs_path.display()
                ),
            ));
        }
    }
    Ok(out)
}

fn collect_existing_files(root: &Path, current: &Path) -> Result<Vec<String>, CliError> {
    let Some(meta) = assert_not_symlink(current, "target")? else {
        return Ok(Vec::new());
    };
    if !meta.is_dir() {
        return Ok(Vec::new());
    }
    let children = read_dir_paths_sorted(current)?;

    let mut out = Vec::new();
    for abs_path in children {
        let Some(child_meta) = assert_not_symlink(&abs_path, "target")? else {
            continue;
        };
        if child_meta.is_dir() {
            out.extend(collect_existing_files(root, &abs_path)?);
        } else if child_meta.is_file() {
            let rel = abs_path.strip_prefix(root).map_err(|_| {
                CliError::bad_request("unsafe_path", "target file escaped skill root")
            })?;
            let rel_path = rel
                .components()
                .map(|c| c.as_os_str().to_string_lossy().into_owned())
                .collect::<Vec<_>>()
                .join("/");
            out.push(rel_path);
        } else {
            return Err(CliError::bad_request(
                "unsafe_path",
                format!(
                    "refusing non-regular entry in target: {}",
                    abs_path.display()
                ),
            ));
        }
    }
    Ok(out)
}

fn scan_group_dir(group_dir: &Path, group: SkillGroup) -> Result<Vec<DiscoveredSkill>, CliError> {
    let label = format!("source {}", group.as_str());
    let Some(meta) = assert_not_symlink(group_dir, &label)? else {
        return Ok(Vec::new());
    };
    if !meta.is_dir() {
        return Ok(Vec::new());
    }

    let entries = read_dir_paths_sorted(group_dir)?;

    let mut found = Vec::new();
    for skill_dir in entries {
        let Some(skill_meta) = assert_not_symlink(&skill_dir, &label)? else {
            continue;
        };
        if !skill_meta.is_dir() {
            continue;
        }
        let Some(name_os) = skill_dir.file_name() else {
            continue;
        };
        let name = name_os.to_string_lossy().into_owned();
        let skill_md = skill_dir.join("SKILL.md");
        let Some(md_meta) =
            assert_not_symlink(&skill_md, &format!("source {}/{name}", group.as_str()))?
        else {
            continue;
        };
        if !md_meta.is_file() {
            continue;
        }
        if !is_valid_skill_name(&name) {
            return Err(CliError::bad_request(
                "unsafe_path",
                format!(
                    "invalid skill folder name \"{name}\" in {}",
                    group_dir.display()
                ),
            ));
        }

        assert_directory_no_symlinks(&skill_dir, &format!("source skill {name}"))?;

        let skill_ko = skill_dir.join("SKILL.ko.md");
        let has_korean =
            assert_not_symlink(&skill_ko, &format!("source {}/{name}", group.as_str()))?
                .is_some_and(|m| m.is_file());

        let english = parse_frontmatter(&skill_md);
        let korean = has_korean.then(|| parse_frontmatter(&skill_ko));

        let refs_dir = skill_dir.join("references");
        let mut references = Vec::new();
        if assert_not_symlink(
            &refs_dir,
            &format!("source {}/{name}/references", group.as_str()),
        )?
        .is_some_and(|m| m.is_dir())
        {
            for ref_file in collect_source_files(&refs_dir, &refs_dir)? {
                if Path::new(&ref_file.rel_path)
                    .extension()
                    .is_some_and(|ext| ext == "md")
                {
                    references.push(ref_file.rel_path);
                }
            }
        }

        found.push(DiscoveredSkill {
            name,
            group,
            dir: skill_dir,
            has_korean,
            english,
            korean,
            references,
        });
    }

    Ok(found)
}

fn is_non_skill_dir(dir: &Path) -> Result<bool, CliError> {
    let meta = assert_not_symlink(dir, "source layout")?;
    Ok(meta.is_some_and(|m| m.is_dir()) && !has_skill_md(dir)?)
}

fn discover_skills_from_dir(source_dir: &Path) -> Result<Vec<DiscoveredSkill>, CliError> {
    let root_meta = assert_not_symlink(source_dir, "source")?;
    if !root_meta.is_some_and(|m| m.is_dir()) {
        return Err(CliError::bad_request(
            "not_found",
            format!(
                "skills source directory not found: {}",
                source_dir.display()
            ),
        ));
    }

    let skills_subdir = source_dir.join("skills");
    let is_catalog = is_non_skill_dir(&skills_subdir.join("core"))?
        || is_non_skill_dir(&skills_subdir.join("apps"))?
        || is_non_skill_dir(&skills_subdir.join("kits"))?;

    let mut discovered = if is_catalog {
        assert_not_symlink(&skills_subdir, "source skills")?;
        let mut all = scan_group_dir(&skills_subdir.join("core"), SkillGroup::Core)?;
        all.extend(scan_group_dir(
            &skills_subdir.join("apps"),
            SkillGroup::Apps,
        )?);
        all.extend(scan_group_dir(
            &skills_subdir.join("kits"),
            SkillGroup::Kits,
        )?);
        all
    } else {
        let core_dir = source_dir.join("plugins").join("lusor").join("skills");
        let kits_dir = source_dir.join("kits");
        if assert_not_symlink(&source_dir.join("plugins"), "source plugins")?
            .is_some_and(|m| m.is_dir())
        {
            assert_not_symlink(
                &source_dir.join("plugins").join("lusor"),
                "source plugins/lusor",
            )?;
        }
        let is_repo = is_non_skill_dir(&core_dir)?
            || is_non_skill_dir(&skills_subdir)?
            || is_non_skill_dir(&kits_dir)?;
        if is_repo {
            let mut all = scan_group_dir(&core_dir, SkillGroup::Core)?;
            all.extend(scan_group_dir(&skills_subdir, SkillGroup::Apps)?);
            all.extend(scan_group_dir(&kits_dir, SkillGroup::Kits)?);
            all
        } else {
            let folder = source_dir
                .file_name()
                .map(|n| n.to_string_lossy().to_ascii_lowercase())
                .unwrap_or_default();
            let flat_group = match folder.as_str() {
                "core" => SkillGroup::Core,
                "kits" => SkillGroup::Kits,
                _ => SkillGroup::Apps,
            };
            scan_group_dir(source_dir, flat_group)?
        }
    };

    let mut seen: BTreeMap<String, SkillGroup> = BTreeMap::new();
    for skill in &discovered {
        if let Some(prev) = seen.insert(skill.name.clone(), skill.group) {
            return Err(CliError::bad_request(
                "bad_request",
                format!(
                    "duplicate skill \"{}\" found in both {} and {}",
                    skill.name,
                    prev.as_str(),
                    skill.group.as_str()
                ),
            ));
        }
    }

    discovered.sort_by(|a, b| a.group.cmp(&b.group).then_with(|| a.name.cmp(&b.name)));
    Ok(discovered)
}

fn select_references_for_lang(references: &[String], lang: SkillLang) -> Vec<String> {
    if lang == SkillLang::En {
        return references
            .iter()
            .filter(|r| !r.ends_with(".ko.md"))
            .cloned()
            .collect();
    }
    let ko_bases: BTreeSet<&str> = references
        .iter()
        .filter_map(|r| r.strip_suffix(".ko.md"))
        .collect();
    references
        .iter()
        .filter(|r| {
            if r.ends_with(".ko.md") {
                return true;
            }
            if let Some(base) = r.strip_suffix(".md") {
                return !ko_bases.contains(base);
            }
            true
        })
        .cloned()
        .collect()
}

fn build_planned_copies(
    source_files: Vec<SourceFileEntry>,
    dest_dir: &Path,
    use_korean: bool,
    effective_lang: SkillLang,
    ko_twin_bases: &BTreeSet<String>,
) -> (Vec<PlannedCopy>, BTreeSet<String>) {
    let mut copies = Vec::new();
    let mut planned_dest_rels = BTreeSet::new();

    for file in source_files {
        if file.rel_path == "SKILL.md" {
            if !use_korean {
                copies.push(PlannedCopy {
                    src_path: file.abs_path,
                    rel_dest: "SKILL.md".to_string(),
                    dest_path: dest_dir.join("SKILL.md"),
                    mode: file.mode,
                });
                planned_dest_rels.insert("SKILL.md".to_string());
            }
            continue;
        }
        if file.rel_path == "SKILL.ko.md" {
            if use_korean {
                copies.push(PlannedCopy {
                    src_path: file.abs_path,
                    rel_dest: "SKILL.md".to_string(),
                    dest_path: dest_dir.join("SKILL.md"),
                    mode: file.mode,
                });
                planned_dest_rels.insert("SKILL.md".to_string());
            }
            continue;
        }
        if effective_lang == SkillLang::En {
            if file.rel_path.ends_with(".ko.md") {
                continue;
            }
        } else if !file.rel_path.ends_with(".ko.md")
            && file
                .rel_path
                .strip_suffix(".md")
                .is_some_and(|base| ko_twin_bases.contains(base))
        {
            continue;
        }

        let dest_path = dest_dir.join(&file.rel_path);
        planned_dest_rels.insert(file.rel_path.clone());
        copies.push(PlannedCopy {
            src_path: file.abs_path,
            rel_dest: file.rel_path,
            dest_path,
            mode: file.mode,
        });
    }

    copies.sort_by(|a, b| a.rel_dest.cmp(&b.rel_dest));
    (copies, planned_dest_rels)
}

fn assert_local_skill_not_overlapping(
    skill_dir: &Path,
    dest_dir: &Path,
    dest_exists: bool,
) -> Result<(), CliError> {
    let canonical_skill = fs::canonicalize(skill_dir).map_err(|err| {
        CliError::runtime(
            "io_error",
            format!(
                "failed to resolve source skill dir {}: {err}",
                skill_dir.display()
            ),
        )
    })?;
    let canonical_dest = if dest_exists {
        fs::canonicalize(dest_dir).map_err(|err| {
            CliError::runtime(
                "io_error",
                format!(
                    "failed to resolve destination skill dir {}: {err}",
                    dest_dir.display()
                ),
            )
        })?
    } else {
        dest_dir.to_path_buf()
    };
    if paths_overlap(&canonical_skill, &canonical_dest) {
        return Err(CliError::bad_request(
            "unsafe_path",
            format!(
                "source skill directory ({}) overlaps destination ({}); choose a separate --target directory",
                canonical_skill.display(),
                canonical_dest.display()
            ),
        ));
    }
    Ok(())
}

fn collect_managed_translation_rels(
    source_files: &[SourceFileEntry],
    ko_twin_bases: &BTreeSet<String>,
) -> (BTreeSet<String>, BTreeSet<String>) {
    // INVARIANT: prune only translation files managed by this source skill, never arbitrary user *.ko.md files.
    let managed_ko_rels: BTreeSet<String> = source_files
        .iter()
        .filter(|f| f.rel_path == "SKILL.ko.md" || f.rel_path.ends_with(".ko.md"))
        .map(|f| f.rel_path.clone())
        .collect();
    let managed_en_twin_rels: BTreeSet<String> = source_files
        .iter()
        .filter(|f| {
            f.rel_path != "SKILL.md"
                && !f.rel_path.ends_with(".ko.md")
                && f.rel_path
                    .strip_suffix(".md")
                    .is_some_and(|base| ko_twin_bases.contains(base))
        })
        .map(|f| f.rel_path.clone())
        .collect();
    (managed_ko_rels, managed_en_twin_rels)
}

fn plan_stale_removals(
    dest_dir: &Path,
    existing_files: Vec<String>,
    planned_dest_rels: &BTreeSet<String>,
    managed_ko_rels: &BTreeSet<String>,
    managed_en_twin_rels: &BTreeSet<String>,
    effective_lang: SkillLang,
) -> Vec<PlannedRemoval> {
    let mut removals = Vec::new();
    for existing_rel in existing_files {
        if planned_dest_rels.contains(&existing_rel) {
            continue;
        }
        let stale_skill_ko =
            existing_rel == "SKILL.ko.md" && managed_ko_rels.contains("SKILL.ko.md");
        let stale_ko_in_en =
            effective_lang == SkillLang::En && managed_ko_rels.contains(&existing_rel);
        let stale_en_twin_in_ko =
            effective_lang == SkillLang::Ko && managed_en_twin_rels.contains(&existing_rel);

        if stale_skill_ko || stale_ko_in_en || stale_en_twin_in_ko {
            removals.push(PlannedRemoval {
                dest_path: dest_dir.join(&existing_rel),
                rel_dest: existing_rel,
            });
        }
    }
    removals.sort_by(|a, b| a.rel_dest.cmp(&b.rel_dest));
    removals
}

fn plan_skill_install(
    skill: DiscoveredSkill,
    target_root: &Path,
    lang: SkillLang,
    is_local_source: bool,
) -> Result<PlannedSkillInstall, CliError> {
    if !is_valid_skill_name(&skill.name) {
        return Err(CliError::bad_request(
            "unsafe_path",
            format!("invalid skill name: {}", skill.name),
        ));
    }
    let dest_dir = target_root.join(&skill.name);
    if dest_dir.parent() != Some(target_root) {
        return Err(CliError::bad_request(
            "unsafe_path",
            format!("skill target escapes destination: {}", skill.name),
        ));
    }

    let dest_meta = assert_not_symlink(&dest_dir, &format!("target skill {}", skill.name))?;
    if dest_meta.as_ref().is_some_and(|m| !m.is_dir()) {
        return Err(CliError::bad_request(
            "unsafe_path",
            format!(
                "target skill path is not a directory: {}",
                dest_dir.display()
            ),
        ));
    }

    if is_local_source {
        assert_local_skill_not_overlapping(&skill.dir, &dest_dir, dest_meta.is_some())?;
    }

    let existing_files = if dest_meta.is_some() {
        collect_existing_files(&dest_dir, &dest_dir)?
    } else {
        Vec::new()
    };

    let source_files = collect_source_files(&skill.dir, &skill.dir)?;
    let use_korean = lang == SkillLang::Ko && skill.has_korean;
    let effective_lang = if use_korean {
        SkillLang::Ko
    } else {
        SkillLang::En
    };
    let fallback = lang == SkillLang::Ko && !skill.has_korean;

    let ko_twin_bases: BTreeSet<String> = source_files
        .iter()
        .filter(|f| f.rel_path != "SKILL.ko.md")
        .filter_map(|f| f.rel_path.strip_suffix(".ko.md").map(ToString::to_string))
        .collect();

    let (managed_ko_rels, managed_en_twin_rels) =
        collect_managed_translation_rels(&source_files, &ko_twin_bases);
    let (copies, planned_dest_rels) = build_planned_copies(
        source_files,
        &dest_dir,
        use_korean,
        effective_lang,
        &ko_twin_bases,
    );
    let removals = plan_stale_removals(
        &dest_dir,
        existing_files,
        &planned_dest_rels,
        &managed_ko_rels,
        &managed_en_twin_rels,
        effective_lang,
    );

    Ok(PlannedSkillInstall {
        name: skill.name,
        group: skill.group,
        dest_dir,
        language: effective_lang,
        fallback,
        copies,
        removals,
    })
}

fn execute_skill_install(
    plan: PlannedSkillInstall,
    anchor: &Path,
    dry_run: bool,
) -> Result<InstalledSkillResult, CliError> {
    if !dry_run {
        ensure_safe_directory(
            &plan.dest_dir,
            anchor,
            &format!("target skill {}", plan.name),
        )?;
        for copy in &plan.copies {
            if let Some(parent) = copy.dest_path.parent() {
                ensure_safe_directory(
                    parent,
                    &plan.dest_dir,
                    &format!("target directory for {}", copy.rel_dest),
                )?;
            }
            let content = fs::read(&copy.src_path).map_err(|err| {
                CliError::runtime(
                    "io_error",
                    format!("failed to read source {}: {err}", copy.src_path.display()),
                )
            })?;
            write_file_atomically(
                &copy.dest_path,
                &content,
                copy.mode,
                &format!("target file {}", copy.rel_dest),
            )?;
        }
        for removal in &plan.removals {
            if let Some(parent) = removal.dest_path.parent() {
                assert_path_components_not_symlink(
                    parent,
                    &plan.dest_dir,
                    &format!("stale directory for {}", removal.rel_dest),
                )?;
            }
            assert_not_symlink(
                &removal.dest_path,
                &format!("stale file {}", removal.rel_dest),
            )?;
            fs::remove_file(&removal.dest_path).map_err(|err| {
                CliError::runtime(
                    "io_error",
                    format!(
                        "failed to remove stale file {}: {err}",
                        removal.dest_path.display()
                    ),
                )
            })?;
        }
    }

    Ok(InstalledSkillResult {
        name: plan.name,
        group: plan.group,
        target_dir: plan.dest_dir.display().to_string(),
        language: plan.language,
        fallback: plan.fallback,
        files: plan.copies.into_iter().map(|c| c.rel_dest).collect(),
        removed: plan.removals.into_iter().map(|r| r.rel_dest).collect(),
    })
}

fn resolve_agent_target_dir(
    agent: SkillAgent,
    scope: SkillScope,
    home: &Path,
    cwd: &Path,
) -> PathBuf {
    let base = match scope {
        SkillScope::User => home,
        SkillScope::Project => cwd,
    };
    match agent {
        SkillAgent::Claude => base.join(".claude").join("skills"),
        SkillAgent::Cursor => base.join(".cursor").join("skills"),
        SkillAgent::Codex => base.join(".codex").join("skills"),
        SkillAgent::Pi => match scope {
            SkillScope::User => base.join(".pi").join("agent").join("skills"),
            SkillScope::Project => base.join(".pi").join("skills"),
        },
        SkillAgent::Agents => base.join(".agents").join("skills"),
    }
}

fn resolve_source(
    source_arg: Option<&str>,
    cwd: &Path,
) -> Result<(PathBuf, String, Option<TempDirGuard>), CliError> {
    if let Some(raw) = source_arg {
        let trimmed = raw.trim();
        if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
            let url = validate_skills_source_url(trimmed, "--source")?;
            let display = sanitize_url_for_display(&url);
            let bytes = fetch_archive_bytes(&url, MAX_ARCHIVE_BYTES)?;
            let guard = TempDirGuard::create("lusor-skills-")?;
            extract_tar_gz_safely(&bytes, &guard.path)?;
            let dir = unwrap_single_root_dir(&guard.path)?;
            return Ok((dir, display, Some(guard)));
        }
        let path = if Path::new(trimmed).is_absolute() {
            PathBuf::from(trimmed)
        } else {
            cwd.join(trimmed)
        };
        let label = path.display().to_string();
        return Ok((path, label, None));
    }

    let raw_url = std::env::var(SKILLS_SOURCE_URL_ENV)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| DEFAULT_SKILLS_SOURCE_URL.to_string());
    let url = validate_skills_source_url(&raw_url, SKILLS_SOURCE_URL_ENV)?;
    let display = sanitize_url_for_display(&url);
    let bytes = fetch_archive_bytes(&url, MAX_ARCHIVE_BYTES)?;
    let guard = TempDirGuard::create("lusor-skills-")?;
    extract_tar_gz_safely(&bytes, &guard.path)?;
    let dir = unwrap_single_root_dir(&guard.path)?;
    Ok((dir, display, Some(guard)))
}

/// Lists skills from a local directory or catalog archive URL.
///
/// # Errors
///
/// Returns [`CliError`] on invalid source, download error, or unsafe archive/path.
pub fn list_skills(
    lang: SkillLang,
    group: SkillGroupFilter,
    source_arg: Option<&str>,
    cwd: &Path,
) -> Result<SkillsListReport, CliError> {
    let (source_dir, source_label, _guard) = resolve_source(source_arg, cwd)?;
    let discovered = discover_skills_from_dir(&source_dir)?;
    let items: Vec<SkillListItem> = discovered
        .into_iter()
        .filter(|skill| group.matches(skill.group))
        .map(|skill| {
            let use_korean = lang == SkillLang::Ko && skill.has_korean;
            let effective_lang = if use_korean {
                SkillLang::Ko
            } else {
                SkillLang::En
            };
            let description = if use_korean {
                skill
                    .korean
                    .as_ref()
                    .and_then(|k| k.description.clone())
                    .or_else(|| skill.english.description.clone())
                    .unwrap_or_default()
            } else {
                skill.english.description.clone().unwrap_or_default()
            };
            let available_languages = if skill.has_korean {
                vec![SkillLang::En, SkillLang::Ko]
            } else {
                vec![SkillLang::En]
            };
            SkillListItem {
                name: skill.name,
                group: skill.group,
                description,
                language: effective_lang,
                fallback: lang == SkillLang::Ko && !skill.has_korean,
                available_languages,
                platform: skill.english.platform,
                capabilities: skill.english.capabilities,
                references: select_references_for_lang(&skill.references, effective_lang),
            }
        })
        .collect();

    Ok(SkillsListReport {
        ok: true,
        action: "list",
        lang,
        group,
        source: source_label,
        count: items.len(),
        skills: items,
    })
}

/// Options for [`install_skills`].
#[derive(Debug, Clone)]
pub struct InstallSkillsOptions {
    /// Target skill language (`en` or `ko`).
    pub lang: SkillLang,
    /// Optional skill group filter.
    pub group: SkillGroupFilter,
    /// Optional explicit list of skill names to install.
    pub skills: Vec<String>,
    /// Optional source directory or archive URL.
    pub source: Option<String>,
    /// Optional explicit target directory (mutually exclusive with `agent`/`scope`).
    pub target: Option<PathBuf>,
    /// Optional target agent preset.
    pub agent: Option<SkillAgent>,
    /// Optional install scope (`user` or `project`).
    pub scope: Option<SkillScope>,
    /// When `true`, plans writes/removals without modifying disk.
    pub dry_run: bool,
}

/// Installs selected skills into a confined target directory in a single language.
///
/// # Errors
///
/// Returns [`CliError`] on invalid options, unknown skill names, local source/target overlap,
/// symlink/traversal violations, or download/I/O failures.
pub fn install_skills(
    options: &InstallSkillsOptions,
    home_dir: &Path,
    cwd: &Path,
) -> Result<SkillsInstallReport, CliError> {
    if options.target.is_some() && (options.agent.is_some() || options.scope.is_some()) {
        return Err(CliError::bad_request(
            "bad_request",
            "--target cannot be combined with --agent or --scope",
        ));
    }

    let (raw_target, base_dir, agent, scope) = if let Some(explicit) = &options.target {
        (explicit.clone(), None, None, None)
    } else {
        let agent = options.agent.unwrap_or(SkillAgent::Agents);
        let scope = options.scope.unwrap_or(SkillScope::User);
        let base = match scope {
            SkillScope::User => home_dir,
            SkillScope::Project => cwd,
        };
        (
            resolve_agent_target_dir(agent, scope, home_dir, cwd),
            Some(base),
            Some(agent),
            Some(scope),
        )
    };

    let (target_dir, anchor_dir) = resolve_confined_target(&raw_target, base_dir, cwd)?;
    let (source_dir, source_label, source_guard) = resolve_source(options.source.as_deref(), cwd)?;
    let is_local_source = source_guard.is_none();

    if is_local_source {
        if let Ok(canonical_source) = fs::canonicalize(&source_dir) {
            if canonical_source == target_dir {
                return Err(CliError::bad_request(
                    "unsafe_path",
                    format!(
                        "source and target directories must not be the same directory ({})",
                        target_dir.display()
                    ),
                ));
            }
        }
    }

    let discovered = discover_skills_from_dir(&source_dir)?;

    let in_group: Vec<DiscoveredSkill> = discovered
        .into_iter()
        .filter(|s| options.group.matches(s.group))
        .collect();

    let selected = if options.skills.is_empty() {
        in_group
    } else {
        let mut by_name: BTreeMap<String, DiscoveredSkill> =
            in_group.into_iter().map(|s| (s.name.clone(), s)).collect();
        let mut chosen = Vec::new();
        let mut seen = BTreeSet::new();
        let mut missing = Vec::new();
        for name in &options.skills {
            if !seen.insert(name.as_str()) {
                continue;
            }
            if let Some(skill) = by_name.remove(name) {
                chosen.push(skill);
            } else {
                missing.push(name.clone());
            }
        }
        if !missing.is_empty() {
            let scope_hint = if options.group == SkillGroupFilter::All {
                String::new()
            } else {
                format!(" in group \"{}\"", options.group.as_str())
            };
            return Err(CliError::bad_request(
                "not_found",
                format!("skill not found{scope_hint}: {}", missing.join(", ")),
            ));
        }
        chosen
    };

    let mut plans = Vec::with_capacity(selected.len());
    for skill in selected {
        plans.push(plan_skill_install(
            skill,
            &target_dir,
            options.lang,
            is_local_source,
        )?);
    }

    let mut installed = Vec::with_capacity(plans.len());
    for plan in plans {
        installed.push(execute_skill_install(plan, &anchor_dir, options.dry_run)?);
    }

    Ok(SkillsInstallReport {
        ok: true,
        action: "install",
        dry_run: options.dry_run,
        lang: options.lang,
        group: options.group,
        source: source_label,
        target: target_dir.display().to_string(),
        agent,
        scope,
        count: installed.len(),
        installed,
    })
}

fn parse_group(raw: &str) -> Option<SkillGroupFilter> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "core" => Some(SkillGroupFilter::Core),
        "apps" => Some(SkillGroupFilter::Apps),
        "kits" => Some(SkillGroupFilter::Kits),
        "all" => Some(SkillGroupFilter::All),
        _ => None,
    }
}

fn parse_agent(raw: &str) -> Option<SkillAgent> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "claude" | "claude-code" => Some(SkillAgent::Claude),
        "cursor" => Some(SkillAgent::Cursor),
        "codex" => Some(SkillAgent::Codex),
        "pi" => Some(SkillAgent::Pi),
        "agents" => Some(SkillAgent::Agents),
        _ => None,
    }
}

fn parse_scope(raw: &str) -> Option<SkillScope> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "user" => Some(SkillScope::User),
        "project" => Some(SkillScope::Project),
        _ => None,
    }
}

fn home_directory() -> PathBuf {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map_or_else(|| PathBuf::from("."), PathBuf::from)
}

#[derive(Debug)]
enum ParsedSkillsCommand {
    List {
        lang: SkillLang,
        group: SkillGroupFilter,
        source: Option<String>,
    },
    Install(InstallSkillsOptions),
}

fn require_unique_flag(
    seen: &mut BTreeSet<&'static str>,
    flag: &'static str,
) -> Result<(), CliError> {
    if !seen.insert(flag) {
        return Err(CliError::bad_request(
            "bad_request",
            format!("{flag} is given more than once"),
        ));
    }
    Ok(())
}

#[derive(Default)]
struct InstallFlagState {
    target: Option<PathBuf>,
    agent: Option<SkillAgent>,
    scope: Option<SkillScope>,
    skills: Vec<String>,
    dry_run: bool,
}

fn try_parse_install_flag(
    args: &[String],
    idx: &mut usize,
    seen: &mut BTreeSet<&'static str>,
    state: &mut InstallFlagState,
) -> Result<bool, CliError> {
    let arg = args[*idx].as_str();
    if arg == "--dry-run" {
        state.dry_run = true;
        *idx += 1;
    } else if arg == "--skill" || arg.starts_with("--skill=") {
        let val = take_flag_value(args, idx, "--skill")?;
        let parts: Vec<&str> = val
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .collect();
        if parts.is_empty() {
            return Err(CliError::bad_request(
                "bad_request",
                "--skill needs a non-empty skill name",
            ));
        }
        for part in parts {
            if !is_valid_skill_name(part) {
                return Err(CliError::bad_request(
                    "bad_request",
                    format!(
                        "invalid --skill name \"{part}\"; use lowercase letters, digits, and hyphens"
                    ),
                ));
            }
            state.skills.push(part.to_string());
        }
    } else if arg == "--target" || arg.starts_with("--target=") {
        require_unique_flag(seen, "--target")?;
        state.target = Some(PathBuf::from(take_flag_value(args, idx, "--target")?));
    } else if arg == "--agent" || arg.starts_with("--agent=") {
        require_unique_flag(seen, "--agent")?;
        let val = take_flag_value(args, idx, "--agent")?;
        state.agent = Some(parse_agent(val).ok_or_else(|| {
            CliError::bad_request(
                "bad_request",
                format!("--agent must be claude, cursor, codex, pi, or agents, not \"{val}\""),
            )
        })?);
    } else if arg == "--scope" || arg.starts_with("--scope=") {
        require_unique_flag(seen, "--scope")?;
        let val = take_flag_value(args, idx, "--scope")?;
        state.scope = Some(parse_scope(val).ok_or_else(|| {
            CliError::bad_request(
                "bad_request",
                format!("--scope must be user or project, not \"{val}\""),
            )
        })?);
    } else {
        return Ok(false);
    }
    Ok(true)
}

fn parse_skills_args(args: &[String]) -> Result<ParsedSkillsCommand, CliError> {
    let sub = args[0].as_str();
    if sub != "list" && sub != "install" {
        return Err(CliError::bad_request(
            "bad_request",
            format!("unknown skills subcommand \"{sub}\"; use list or install"),
        ));
    }

    let mut lang = SkillLang::En;
    let mut group = SkillGroupFilter::All;
    let mut source: Option<String> = None;
    let mut install = InstallFlagState::default();
    let mut seen = BTreeSet::new();

    let mut idx = 1usize;
    while idx < args.len() {
        let arg = args[idx].as_str();
        if arg == "--json" {
            idx += 1;
        } else if arg == "--lang" || arg.starts_with("--lang=") {
            require_unique_flag(&mut seen, "--lang")?;
            let val = take_flag_value(args, &mut idx, "--lang")?;
            lang = normalize_skill_lang(val).ok_or_else(|| {
                CliError::bad_request(
                    "bad_request",
                    format!("--lang must be en or ko, not \"{val}\""),
                )
            })?;
        } else if arg == "--group" || arg.starts_with("--group=") {
            require_unique_flag(&mut seen, "--group")?;
            let val = take_flag_value(args, &mut idx, "--group")?;
            group = parse_group(val).ok_or_else(|| {
                CliError::bad_request(
                    "bad_request",
                    format!("--group must be core, apps, kits, or all, not \"{val}\""),
                )
            })?;
        } else if arg == "--source" || arg.starts_with("--source=") {
            require_unique_flag(&mut seen, "--source")?;
            source = Some(take_flag_value(args, &mut idx, "--source")?.to_string());
        } else if sub == "install"
            && try_parse_install_flag(args, &mut idx, &mut seen, &mut install)?
        {
        } else if arg.starts_with('-') {
            return Err(CliError::bad_request(
                "unsupported_option",
                format!("{arg} is not an option of lusor skills {sub}"),
            ));
        } else {
            return Err(CliError::bad_request(
                "bad_request",
                format!("lusor skills {sub} takes no extra positional arguments (got \"{arg}\")"),
            ));
        }
    }

    if sub == "list" {
        Ok(ParsedSkillsCommand::List {
            lang,
            group,
            source,
        })
    } else {
        Ok(ParsedSkillsCommand::Install(InstallSkillsOptions {
            lang,
            group,
            skills: install.skills,
            source,
            target: install.target,
            agent: install.agent,
            scope: install.scope,
            dry_run: install.dry_run,
        }))
    }
}

/// Executes `lusor skills <list|install> ...`.
#[must_use]
pub fn run_command(args: &[String]) -> u8 {
    if args.is_empty() || args.iter().any(|a| a == "-h" || a == "--help") {
        return print_stdout_text(SKILLS_USAGE);
    }

    let parsed = match parse_skills_args(args) {
        Ok(cmd) => cmd,
        Err(err) => return print_error_exit(&err),
    };

    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    let home = home_directory();

    match parsed {
        ParsedSkillsCommand::List {
            lang,
            group,
            source,
        } => match list_skills(lang, group, source.as_deref(), &cwd) {
            Ok(report) => print_json_exit(&report, EXIT_OK),
            Err(err) => print_error_exit(&err),
        },
        ParsedSkillsCommand::Install(opts) => match install_skills(&opts, &home, &cwd) {
            Ok(report) => print_json_exit(&report, EXIT_OK),
            Err(err) => print_error_exit(&err),
        },
    }
}

#[cfg(test)]
mod tests {
    use std::io::Write as _;
    use std::net::TcpListener;
    use std::thread;

    use flate2::write::GzEncoder;
    use flate2::Compression;
    use tar::{Builder, Header};
    use tempfile::tempdir;

    use super::*;
    use crate::EXIT_BAD_REQUEST;

    fn create_sample_catalog(root: &Path) {
        let bilingual = root.join("skills/apps/baemin");
        fs::create_dir_all(bilingual.join("references")).expect("mkdir bilingual");
        fs::write(
            bilingual.join("SKILL.md"),
            "---\nname: baemin\ndescription: Order food on Baemin.\nplatform: [android, ios]\n---\n# English Baemin\n",
        )
        .expect("write en skill");
        fs::write(
            bilingual.join("SKILL.ko.md"),
            "---\nname: baemin\ndescription: 배달의민족에서 음식을 주문합니다.\n---\n# 한국어 배민\n",
        )
        .expect("write ko skill");
        fs::write(bilingual.join("references/menu.md"), "# Menu EN\n").expect("ref en");
        fs::write(bilingual.join("references/menu.ko.md"), "# 메뉴 KO\n").expect("ref ko");
        fs::write(bilingual.join("config.json"), "{\"v\":1}\n").expect("companion json");

        let en_only = root.join("skills/core/phone-basics");
        fs::create_dir_all(&en_only).expect("mkdir core");
        fs::write(
            en_only.join("SKILL.md"),
            "---\nname: phone-basics\ndescription: Core phone gestures.\n---\n# Phone Basics\n",
        )
        .expect("write core");
    }

    fn build_tar_gz(builder_fn: impl FnOnce(&mut Builder<Vec<u8>>)) -> Vec<u8> {
        let mut tar_builder = Builder::new(Vec::new());
        builder_fn(&mut tar_builder);
        let tar_bytes = tar_builder.into_inner().expect("tar finish");
        let mut gz = GzEncoder::new(Vec::new(), Compression::default());
        gz.write_all(&tar_bytes).expect("gz write");
        gz.finish().expect("gz finish")
    }

    #[test]
    fn installs_en_ko_and_preserves_personal_destination_only_ko_files() {
        let tmp = tempdir().expect("tempdir");
        let catalog = tmp.path().join("catalog");
        create_sample_catalog(&catalog);
        let target = tmp.path().join("installed");

        let en_report = install_skills(
            &InstallSkillsOptions {
                lang: SkillLang::En,
                group: SkillGroupFilter::All,
                skills: Vec::new(),
                source: Some(catalog.display().to_string()),
                target: Some(target.clone()),
                agent: None,
                scope: None,
                dry_run: false,
            },
            tmp.path(),
            tmp.path(),
        )
        .expect("en install");
        assert_eq!(en_report.count, 2);
        let baemin_dir = target.join("baemin");
        assert!(fs::read_to_string(baemin_dir.join("SKILL.md"))
            .expect("read en skill")
            .contains("# English Baemin"));
        assert!(!baemin_dir.join("SKILL.ko.md").exists());
        assert!(baemin_dir.join("references/menu.md").exists());
        assert!(!baemin_dir.join("references/menu.ko.md").exists());
        assert!(baemin_dir.join("config.json").exists());

        fs::write(baemin_dir.join("my-notes.ko.md"), "# Personal KO notes\n").expect("personal");
        fs::write(
            baemin_dir.join("references/personal.ko.md"),
            "# Personal KO ref\n",
        )
        .expect("personal ref");

        let ko_report = install_skills(
            &InstallSkillsOptions {
                lang: SkillLang::Ko,
                group: SkillGroupFilter::All,
                skills: Vec::new(),
                source: Some(catalog.display().to_string()),
                target: Some(target.clone()),
                agent: None,
                scope: None,
                dry_run: false,
            },
            tmp.path(),
            tmp.path(),
        )
        .expect("ko install");
        let baemin_ko = ko_report
            .installed
            .iter()
            .find(|s| s.name == "baemin")
            .expect("baemin ko");
        assert_eq!(baemin_ko.language, SkillLang::Ko);
        assert!(!baemin_ko.fallback);
        assert_eq!(baemin_ko.removed, vec!["references/menu.md"]);
        assert!(fs::read_to_string(baemin_dir.join("SKILL.md"))
            .expect("read ko skill")
            .contains("# 한국어 배민"));
        assert!(!baemin_dir.join("SKILL.ko.md").exists());
        assert!(!baemin_dir.join("references/menu.md").exists());
        assert!(baemin_dir.join("references/menu.ko.md").exists());
        assert!(baemin_dir.join("config.json").exists());
        assert!(baemin_dir.join("my-notes.ko.md").exists());
        assert!(baemin_dir.join("references/personal.ko.md").exists());

        let core_ko = ko_report
            .installed
            .iter()
            .find(|s| s.name == "phone-basics")
            .expect("core fallback");
        assert_eq!(core_ko.language, SkillLang::En);
        assert!(core_ko.fallback);

        let back_en = install_skills(
            &InstallSkillsOptions {
                lang: SkillLang::En,
                group: SkillGroupFilter::All,
                skills: vec!["baemin".to_string()],
                source: Some(catalog.display().to_string()),
                target: Some(target.clone()),
                agent: None,
                scope: None,
                dry_run: false,
            },
            tmp.path(),
            tmp.path(),
        )
        .expect("back to en");
        assert_eq!(back_en.installed[0].removed, vec!["references/menu.ko.md"]);
        assert!(baemin_dir.join("references/menu.md").exists());
        assert!(!baemin_dir.join("references/menu.ko.md").exists());
        assert!(
            baemin_dir.join("my-notes.ko.md").exists(),
            "personal top-level *.ko.md must never be pruned"
        );
        assert!(
            baemin_dir.join("references/personal.ko.md").exists(),
            "personal nested *.ko.md must never be pruned"
        );
    }

    #[test]
    fn refuses_coincident_and_overlapping_local_source_and_target_without_mutating() {
        let tmp = tempdir().expect("tempdir");
        let flat = tmp.path().join("my-skills");
        let skill_dir = flat.join("baemin");
        fs::create_dir_all(&skill_dir).expect("mkdir");
        fs::write(
            skill_dir.join("SKILL.md"),
            "---\nname: baemin\ndescription: EN.\n---\n# EN\n",
        )
        .expect("en");
        fs::write(
            skill_dir.join("SKILL.ko.md"),
            "---\nname: baemin\ndescription: KO.\n---\n# KO\n",
        )
        .expect("ko");

        let same_err = install_skills(
            &InstallSkillsOptions {
                lang: SkillLang::Ko,
                group: SkillGroupFilter::All,
                skills: Vec::new(),
                source: Some(flat.display().to_string()),
                target: Some(flat.clone()),
                agent: None,
                scope: None,
                dry_run: false,
            },
            tmp.path(),
            tmp.path(),
        )
        .expect_err("must refuse coincident source and target");
        assert_eq!(same_err.code, "unsafe_path");
        assert!(skill_dir.join("SKILL.ko.md").exists());
        assert!(fs::read_to_string(skill_dir.join("SKILL.md"))
            .expect("en intact")
            .contains("# EN"));

        let nested_err = install_skills(
            &InstallSkillsOptions {
                lang: SkillLang::Ko,
                group: SkillGroupFilter::All,
                skills: Vec::new(),
                source: Some(flat.display().to_string()),
                target: Some(skill_dir.clone()),
                agent: None,
                scope: None,
                dry_run: false,
            },
            tmp.path(),
            tmp.path(),
        )
        .expect_err("must refuse target nested inside source skill");
        assert_eq!(nested_err.code, "unsafe_path");
        assert!(!skill_dir.join("baemin").exists());
    }

    #[test]
    fn rejects_missing_option_values_and_comma_only_skill_flag() {
        let missing_val = parse_skills_args(&[
            "install".to_string(),
            "--target".to_string(),
            "--dry-run".to_string(),
        ])
        .expect_err("must reject --target --dry-run");
        assert_eq!(missing_val.exit_code, EXIT_BAD_REQUEST);

        let comma_only = parse_skills_args(&[
            "install".to_string(),
            "--skill".to_string(),
            " , , ".to_string(),
        ])
        .expect_err("must reject comma-only --skill");
        assert_eq!(comma_only.exit_code, EXIT_BAD_REQUEST);
    }

    #[cfg(unix)]
    #[test]
    fn refuses_symlinks_in_source_and_target() {
        use std::os::unix::fs::symlink;

        let tmp = tempdir().expect("tempdir");
        let catalog = tmp.path().join("catalog");
        create_sample_catalog(&catalog);

        let real_outside = tmp.path().join("outside");
        fs::create_dir_all(&real_outside).expect("mkdir outside");
        let target_link = tmp.path().join("target-link");
        symlink(&real_outside, &target_link).expect("create target symlink");

        let err = install_skills(
            &InstallSkillsOptions {
                lang: SkillLang::En,
                group: SkillGroupFilter::All,
                skills: Vec::new(),
                source: Some(catalog.display().to_string()),
                target: Some(target_link),
                agent: None,
                scope: None,
                dry_run: false,
            },
            tmp.path(),
            tmp.path(),
        )
        .expect_err("must refuse symlink target");
        assert_eq!(err.code, "unsafe_path");

        let secret = tmp.path().join("secret.txt");
        fs::write(&secret, "top-secret").expect("write secret");
        symlink(&secret, catalog.join("skills/apps/baemin/leak.txt")).expect("source symlink");

        let src_err = list_skills(
            SkillLang::En,
            SkillGroupFilter::All,
            Some(&catalog.display().to_string()),
            tmp.path(),
        )
        .expect_err("must refuse source symlink");
        assert_eq!(src_err.code, "unsafe_path");
    }

    #[test]
    fn refuses_tar_gz_symlink_and_path_traversal_with_zero_writes() {
        let tmp = tempdir().expect("tempdir");

        let traversal_gz = {
            let mut raw = vec![0u8; 2048];
            let name = b"../escape.txt";
            raw[..name.len()].copy_from_slice(name);
            raw[100..108].copy_from_slice(b"0000644\0");
            raw[108..116].copy_from_slice(b"0000000\0");
            raw[116..124].copy_from_slice(b"0000000\0");
            raw[124..136].copy_from_slice(b"00000000004\0");
            raw[136..148].copy_from_slice(b"00000000000\0");
            raw[148..156].copy_from_slice(b"        ");
            raw[156] = b'0';
            raw[257..263].copy_from_slice(b"ustar\0");
            raw[263..265].copy_from_slice(b"00");
            let checksum: u32 = raw[..512].iter().map(|&b| u32::from(b)).sum();
            let cksum_str = format!("{checksum:06o}\0 ");
            raw[148..156].copy_from_slice(cksum_str.as_bytes());
            raw[512..516].copy_from_slice(b"evil");

            let mut gz = GzEncoder::new(Vec::new(), Compression::default());
            gz.write_all(&raw).expect("gz write");
            gz.finish().expect("gz finish")
        };

        let dest = tmp.path().join("extract-trav");
        fs::create_dir_all(&dest).expect("mkdir");
        let trav_err =
            extract_tar_gz_safely(&traversal_gz, &dest).expect_err("must refuse traversal");
        assert_eq!(trav_err.code, "unsafe_archive");
        assert!(!tmp.path().join("escape.txt").exists());

        let symlink_gz = build_tar_gz(|b| {
            let mut good = Header::new_gnu();
            good.set_size(2);
            good.set_mode(0o644);
            good.set_cksum();
            b.append_data(&mut good, "skills-main/good.txt", &b"ok"[..])
                .expect("append good");

            let mut link = Header::new_gnu();
            link.set_entry_type(EntryType::Symlink);
            link.set_size(0);
            link.set_mode(0o777);
            link.set_cksum();
            b.append_link(&mut link, "skills-main/bad-link", "/etc/passwd")
                .expect("append symlink");
        });

        let dest_sym = tmp.path().join("extract-sym");
        fs::create_dir_all(&dest_sym).expect("mkdir");
        let sym_err =
            extract_tar_gz_safely(&symlink_gz, &dest_sym).expect_err("must refuse symlink");
        assert_eq!(sym_err.code, "unsafe_archive");
        assert!(!dest_sym.join("skills-main/good.txt").exists());
    }

    #[test]
    fn lists_and_installs_from_loopback_tar_gz_url() {
        let archive = build_tar_gz(|b| {
            let body = b"---\nname: settings\ndescription: Control settings.\n---\n# Settings EN\n";
            let mut hdr = Header::new_gnu();
            hdr.set_size(body.len() as u64);
            hdr.set_mode(0o644);
            hdr.set_cksum();
            b.append_data(
                &mut hdr,
                "skills-main/skills/apps/settings/SKILL.md",
                &body[..],
            )
            .expect("append skill");
        });

        let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
        let addr = listener.local_addr().expect("addr");
        let payload = archive.clone();
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().expect("accept");
            let mut req_buf = [0u8; 1024];
            let _ = stream.read(&mut req_buf);
            let header = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/gzip\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                payload.len()
            );
            stream.write_all(header.as_bytes()).expect("hdr");
            stream.write_all(&payload).expect("body");
        });

        let tmp = tempdir().expect("tempdir");
        let url = format!("http://{addr}/skills.tar.gz");
        let report = list_skills(SkillLang::En, SkillGroupFilter::All, Some(&url), tmp.path())
            .expect("list from url");
        server.join().expect("join");

        assert_eq!(report.count, 1);
        assert_eq!(report.skills[0].name, "settings");
        assert_eq!(report.skills[0].description, "Control settings.");
    }

    #[test]
    fn extracts_gnu_long_path_tar_entries_with_exact_file_bytes() {
        let long_path = format!(
            "skills-main/skills/apps/baemin/references/{}/guide.md",
            "deep-segment-name".repeat(8)
        );
        let payload = b"Exact long-path markdown payload\n";
        let archive = build_tar_gz(|b| {
            let mut hdr = Header::new_gnu();
            hdr.set_size(payload.len() as u64);
            hdr.set_mode(0o644);
            hdr.set_cksum();
            b.append_data(&mut hdr, &long_path, &payload[..])
                .expect("append long path");
        });

        let tmp = tempdir().expect("tempdir");
        extract_tar_gz_safely(&archive, tmp.path()).expect("extract");
        assert_eq!(
            fs::read(tmp.path().join(&long_path)).expect("read extracted"),
            payload
        );
    }

    #[test]
    fn propagates_read_dir_errors_instead_of_silently_empty() {
        let tmp = tempdir().expect("tempdir");
        let file = tmp.path().join("not-a-dir");
        fs::write(&file, "x").expect("write");
        let err = read_dir_paths_sorted(&file).expect_err("must fail on file");
        assert_eq!(err.code, "io_error");
    }
}
