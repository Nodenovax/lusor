//! Canonical keyboard keys accepted by press actions.

use std::fmt;
use std::str::FromStr;

use serde::{Deserialize, Serialize};

/// Keyboard key accepted by press actions.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum PressKey {
    /// Return / Enter key.
    Enter,
    /// Backspace / Delete-backward key.
    Backspace,
    /// Tab key.
    Tab,
    /// Escape key.
    Escape,
    /// Up arrow key.
    ArrowUp,
    /// Down arrow key.
    ArrowDown,
    /// Left arrow key.
    ArrowLeft,
    /// Right arrow key.
    ArrowRight,
    /// Mobile keyboard search or go key.
    Search,
}

/// Ordered list of all accepted [`PressKey`] values, matching `@lusor/format`'s `PRESS_KEYS`.
pub const PRESS_KEYS: [PressKey; 9] = [
    PressKey::Enter,
    PressKey::Backspace,
    PressKey::Tab,
    PressKey::Escape,
    PressKey::ArrowUp,
    PressKey::ArrowDown,
    PressKey::ArrowLeft,
    PressKey::ArrowRight,
    PressKey::Search,
];

/// Error returned when parsing an unrecognized [`PressKey`] string.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsePressKeyError {
    invalid: String,
}

impl fmt::Display for ParsePressKeyError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "unknown press key: {}", self.invalid)
    }
}

impl std::error::Error for ParsePressKeyError {}

impl PressKey {
    /// Returns the wire string name for this key.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Enter => "Enter",
            Self::Backspace => "Backspace",
            Self::Tab => "Tab",
            Self::Escape => "Escape",
            Self::ArrowUp => "ArrowUp",
            Self::ArrowDown => "ArrowDown",
            Self::ArrowLeft => "ArrowLeft",
            Self::ArrowRight => "ArrowRight",
            Self::Search => "Search",
        }
    }
}

impl AsRef<str> for PressKey {
    fn as_ref(&self) -> &str {
        self.as_str()
    }
}

impl fmt::Display for PressKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

impl FromStr for PressKey {
    type Err = ParsePressKeyError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s {
            "Enter" => Ok(Self::Enter),
            "Backspace" => Ok(Self::Backspace),
            "Tab" => Ok(Self::Tab),
            "Escape" => Ok(Self::Escape),
            "ArrowUp" => Ok(Self::ArrowUp),
            "ArrowDown" => Ok(Self::ArrowDown),
            "ArrowLeft" => Ok(Self::ArrowLeft),
            "ArrowRight" => Ok(Self::ArrowRight),
            "Search" => Ok(Self::Search),
            _ => Err(ParsePressKeyError {
                invalid: s.to_string(),
            }),
        }
    }
}
