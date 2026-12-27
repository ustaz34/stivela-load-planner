//! The web app, held in memory. Only names that were there at the start can be asked for, so
//! no request ever reaches the disk.

use axum::body::{Body, Bytes};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use flate2::{Compression, write::GzEncoder};
use std::collections::HashMap;
use std::hash::{DefaultHasher, Hasher};
use std::io::{self, Write};
use std::path::Path;

include!(concat!(env!("OUT_DIR"), "/site.rs"));

#[derive(Default)]
pub struct Site {
    files: HashMap<String, File>,
}

struct File {
    kind: &'static str,
    cache: &'static str,
    tag: HeaderValue,
    plain: Bytes,
    gzip: Option<Bytes>,
    brotli: Option<Bytes>,
}

impl Site {
    /// The app that was built into this binary; empty when none was.
    pub fn embedded() -> Self {
        Self::of(FILES.iter().map(|&(name, data)| (name.to_string(), Bytes::from_static(data))).collect())
    }

    pub fn folder(root: &Path) -> io::Result<Self> {
        let mut all = HashMap::new();
        collect(root, "", &mut all)?;
        if !all.contains_key("index.html") {
            return Err(io::Error::new(io::ErrorKind::NotFound, "there is no index.html"));
        }
        Ok(Self::of(all))
    }

    /// `name.br` and `name.gz` are packed copies of `name`. Where a copy is missing the
    /// server packs with gzip itself.
    fn of(mut all: HashMap<String, Bytes>) -> Self {
        let names: Vec<String> = all.keys().filter(|n| !n.ends_with(".br") && !n.ends_with(".gz")).cloned().collect();
        let files = names.into_iter().map(|name| {
            let plain = all.remove(&name).unwrap_or_default();
            let kind = kind(&name);
            let mut hash = DefaultHasher::new();
            hash.write(&plain);
            let file = File {
                kind,
                // The build puts a hash of the content into every name below assets/.
                cache: if name.starts_with("assets/") { "public, max-age=31536000, immutable" } else { "no-cache" },
                tag: HeaderValue::from_str(&format!("W/\"{:016x}\"", hash.finish())).expect("hexadecimal"),
                gzip: all.remove(&format!("{name}.gz")).or_else(|| packs(kind).then(|| gzip(&plain)).flatten()),
                brotli: all.remove(&format!("{name}.br")),
                plain,
            };
            (name, file)
        });
        Self { files: files.collect() }
    }

    pub fn len(&self) -> usize {
        self.files.len()
    }

    pub fn answer(&self, method: &Method, uri: &Uri, asked: &HeaderMap) -> Response {
        if method != Method::GET && method != Method::HEAD {
            return (StatusCode::METHOD_NOT_ALLOWED, [(header::ALLOW, "GET, HEAD")]).into_response();
        }
        let path = uri.path();
        let name = path.trim_start_matches('/');
        // Cloudflare offers a page without its ending, so its links have to work here too.
        let file = self.files.get(if name.is_empty() { "index.html" } else { name });
        if let Some(file) = file.or_else(|| self.files.get(&format!("{name}.html"))) {
            return file.answer(asked);
        }
        if self.files.is_empty() && name.is_empty() {
            return (StatusCode::NOT_FOUND, "This server was built without the web app. Set LOADPLAN_WEB to its folder.\n").into_response();
        }
        // The program is a single page. An address that could be a page leads there; the way
        // is relative, so it also holds below a folder of another server.
        if !self.files.is_empty() && !path.rsplit('/').next().unwrap_or("").contains('.') {
            let up = path.matches('/').count().saturating_sub(1);
            let query = uri.query().map(|q| format!("?{q}")).unwrap_or_default();
            let way = if up == 0 { "./".to_string() } else { "../".repeat(up) };
            return (StatusCode::FOUND, [(header::LOCATION, way + &query), (header::CACHE_CONTROL, "no-store".into())]).into_response();
        }
        (StatusCode::NOT_FOUND, [(header::CACHE_CONTROL, "no-store")], "Not found\n").into_response()
    }
}

impl File {
    fn answer(&self, asked: &HeaderMap) -> Response {
        let known = asked.get(header::IF_NONE_MATCH).and_then(|v| v.to_str().ok());
        let same = |tag: &str| {
            tag.trim() == "*" || tag.trim().trim_start_matches("W/") == self.tag.to_str().unwrap_or("").trim_start_matches("W/")
        };
        let mut answer = if known.is_some_and(|k| k.split(',').any(same)) {
            StatusCode::NOT_MODIFIED.into_response()
        } else {
            let (data, packing) = match (&self.brotli, &self.gzip) {
                (Some(b), _) if accepts(asked, "br") => (b, Some("br")),
                (_, Some(g)) if accepts(asked, "gzip") => (g, Some("gzip")),
                _ => (&self.plain, None),
            };
            let mut full = Response::new(Body::from(data.clone()));
            full.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static(self.kind));
            if let Some(p) = packing {
                full.headers_mut().insert(header::CONTENT_ENCODING, HeaderValue::from_static(p));
            }
            full
        };
        let h = answer.headers_mut();
        h.insert(header::ETAG, self.tag.clone());
        h.insert(header::CACHE_CONTROL, HeaderValue::from_static(self.cache));
        if self.brotli.is_some() || self.gzip.is_some() {
            h.insert(header::VARY, HeaderValue::from_static("accept-encoding"));
        }
        answer
    }
}

/// Whether the client takes this packing: named, or covered by `*`, and not refused with `q=0`.
pub fn accepts(asked: &HeaderMap, packing: &str) -> bool {
    let mut any = false;
    for part in asked.get_all(header::ACCEPT_ENCODING).iter().filter_map(|v| v.to_str().ok()).flat_map(|v| v.split(',')) {
        let (name, rest) = part.split_once(';').unwrap_or((part, ""));
        let wanted = rest.trim().strip_prefix("q=").is_none_or(|q| q.trim().parse::<f32>().is_ok_and(|q| q > 0.0));
        match name.trim() {
            n if n.eq_ignore_ascii_case(packing) => return wanted,
            "*" => any = wanted,
            _ => {}
        }
    }
    any
}

/// Packs data; nothing when that would not make it noticeably smaller.
pub fn gzip(data: &[u8]) -> Option<Bytes> {
    if data.len() < 1_400 {
        return None;
    }
    let mut z = GzEncoder::new(Vec::with_capacity(data.len() / 3), Compression::default());
    z.write_all(data).ok()?;
    z.finish().ok().filter(|p| p.len() < data.len() * 9 / 10).map(Bytes::from)
}

fn kind(name: &str) -> &'static str {
    match name.rsplit_once('.').map_or("", |n| n.1) {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "wasm" => "application/wasm",
        "json" | "map" => "application/json",
        "webmanifest" => "application/manifest+json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "txt" => "text/plain; charset=utf-8",
        "csv" => "text/csv; charset=utf-8",
        "xml" => "application/xml",
        "pdf" => "application/pdf",
        "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        _ => "application/octet-stream",
    }
}

fn packs(kind: &str) -> bool {
    kind.starts_with("text/")
        || ["application/wasm", "application/json", "application/manifest+json", "application/xml", "image/svg+xml", "font/ttf"]
            .contains(&kind)
}

fn collect(folder: &Path, prefix: &str, all: &mut HashMap<String, Bytes>) -> io::Result<()> {
    for entry in std::fs::read_dir(folder)? {
        let entry = entry?;
        let Ok(name) = entry.file_name().into_string() else {
            continue;
        };
        if name.starts_with(['.', '_']) {
            continue;
        }
        if entry.path().is_dir() {
            collect(&entry.path(), &format!("{prefix}{name}/"), all)?;
        } else {
            all.insert(format!("{prefix}{name}"), std::fs::read(entry.path())?.into());
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn asks(value: &str) -> HeaderMap {
        HeaderMap::from_iter([(header::ACCEPT_ENCODING, HeaderValue::from_str(value).unwrap())])
    }

    #[test]
    fn packing_follows_the_client() {
        assert!(accepts(&asks("gzip, deflate, br"), "br"));
        assert!(accepts(&asks("gzip;q=0.5, *"), "br"));
        assert!(accepts(&asks("GZIP"), "gzip"));
        assert!(!accepts(&asks("gzip, br;q=0"), "br"));
        assert!(!accepts(&asks("br;q=0, *;q=1"), "br"));
        assert!(!accepts(&asks("identity"), "gzip"));
        assert!(!accepts(&HeaderMap::new(), "gzip"));
    }

    #[test]
    fn pages_lead_to_the_program_from_any_depth() {
        let page = Bytes::from_static(b"<!doctype html>");
        let site = Site::of(HashMap::from([("index.html".to_string(), page.clone()), ("more.html".to_string(), page)]));
        let to = |uri: &str| {
            let r = site.answer(&Method::GET, &uri.parse().unwrap(), &HeaderMap::new());
            (r.status().as_u16(), r.headers().get(header::LOCATION).map(|l| l.to_str().unwrap().to_string()))
        };
        assert_eq!(to("/"), (200, None));
        assert_eq!(to("/index.html"), (200, None));
        assert_eq!(to("/more"), (200, None));
        assert_eq!(to("/plan"), (302, Some("./".into())));
        assert_eq!(to("/a/b/c?x=1"), (302, Some("../../?x=1".into())));
        assert_eq!(to("/assets/gone.js"), (404, None));
        assert_eq!(to("/../../etc/passwd.txt"), (404, None));
    }
}
