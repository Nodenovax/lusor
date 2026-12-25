use std::env;
use std::fs;
use std::hint::black_box;
use std::io::{self, Write};
use std::process;
use std::time::Instant;

use lusor_drivers::uiautomator::{parse_uiautomator_xml, ScreenSize};
use lusor_format::{format_elements, FormatOptions, Verbosity};

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    if args.iter().any(|a| a == "--version" || a == "-V") {
        println!("lusor-rust-bench 0.2.8");
        return;
    }

    let mut file_path = String::new();
    let mut verbosity = Verbosity::Default;
    let mut width: u32 = 1080;
    let mut height: u32 = 2400;
    let mut bench_iters: u64 = 0;

    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--file" if i + 1 < args.len() => {
                i += 1;
                file_path = args[i].clone();
            }
            "--format" if i + 1 < args.len() => {
                i += 1;
                verbosity = match args[i].as_str() {
                    "compact" => Verbosity::Compact,
                    "full" => Verbosity::Full,
                    _ => Verbosity::Default,
                };
            }
            "--width" if i + 1 < args.len() => {
                i += 1;
                width = args[i].parse().unwrap_or(1080);
            }
            "--height" if i + 1 < args.len() => {
                i += 1;
                height = args[i].parse().unwrap_or(2400);
            }
            "--bench-iters" if i + 1 < args.len() => {
                i += 1;
                bench_iters = args[i].parse().unwrap_or(0);
            }
            _ => {}
        }
        i += 1;
    }

    if file_path.is_empty() {
        eprintln!("Usage: lusor-rust-bench --file <path> [--format default|compact|full] [--bench-iters <n>]");
        process::exit(2);
    }

    let xml = fs::read_to_string(&file_path).unwrap_or_else(|err| {
        eprintln!("failed to read {file_path}: {err}");
        process::exit(1);
    });
    let screen = ScreenSize::new(width, height);
    let opts = FormatOptions::new().with_verbosity(verbosity);

    if bench_iters > 0 {
        for _ in 0..3 {
            let n0 = parse_uiautomator_xml(black_box(&xml), screen);
            let _ = black_box(format_elements(&n0, &opts));
        }
        let start = Instant::now();
        let mut last_nodes: usize = 0;
        let mut last_elements: usize = 0;
        let mut last_bytes: usize = 0;
        let mut total_bytes: usize = 0;
        for _ in 0..bench_iters {
            let nodes = parse_uiautomator_xml(black_box(&xml), screen);
            last_nodes = nodes.len();
            let res = format_elements(black_box(&nodes), &opts);
            last_elements = res.element_count;
            last_bytes = res.elements.len();
            total_bytes += last_bytes;
        }
        let elapsed_ns = start.elapsed().as_nanos();
        let per_iter_us = (elapsed_ns as f64) / ((bench_iters as f64) * 1000.0);
        println!(
            "{{\"iterations\":{bench_iters},\"elapsed_ns\":{elapsed_ns},\"per_iter_us\":{per_iter_us:.3},\"node_count\":{last_nodes},\"element_count\":{last_elements},\"output_bytes\":{last_bytes},\"total_bytes\":{total_bytes}}}"
        );
        return;
    }

    let nodes = parse_uiautomator_xml(&xml, screen);
    let res = format_elements(&nodes, &opts);
    let mut out = io::stdout().lock();
    let _ = writeln!(out, "{}", res.elements);
}
