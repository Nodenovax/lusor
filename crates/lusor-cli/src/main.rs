//! Standalone `lusor` CLI entrypoint.

use std::process::ExitCode;

fn main() -> ExitCode {
    let code = lusor_cli::run_os(std::env::args_os().skip(1));
    ExitCode::from(code)
}
