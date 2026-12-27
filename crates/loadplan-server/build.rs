//! Puts the built web app into the binary when LOADPLAN_WEB_DIST names its folder.
//! A relative name counts from the root of the repository.

use std::fmt::Write;
use std::path::{Path, PathBuf};
use std::{env, fs};

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-env-changed=LOADPLAN_WEB_DIST");
    let mut code = String::from("pub static FILES: &[(&str, &[u8])] = &[\n");
    if let Some(dist) = env::var_os("LOADPLAN_WEB_DIST").filter(|d| !d.is_empty()) {
        let root = Path::new(&env::var("CARGO_MANIFEST_DIR").unwrap()).join("../..").join(dist);
        let root = fs::canonicalize(&root).unwrap_or(root);
        assert!(root.join("index.html").is_file(), "LOADPLAN_WEB_DIST: there is no index.html in {}", root.display());
        println!("cargo:rerun-if-changed={}", root.display());
        collect(&root, "", &mut code);
    }
    code.push_str("];\n");
    fs::write(Path::new(&env::var("OUT_DIR").unwrap()).join("site.rs"), code).unwrap();
}

fn collect(folder: &Path, prefix: &str, code: &mut String) {
    let mut entries: Vec<PathBuf> = fs::read_dir(folder).unwrap().map(|e| e.unwrap().path()).collect();
    entries.sort();
    for path in entries {
        let name = path.file_name().unwrap().to_str().expect("file names are plain text");
        if name.starts_with(['.', '_']) {
            continue;
        }
        if path.is_dir() {
            collect(&path, &format!("{prefix}{name}/"), code);
        } else {
            writeln!(code, "    ({:?}, include_bytes!({:?})),", format!("{prefix}{name}"), path.to_str().unwrap()).unwrap();
        }
    }
}
