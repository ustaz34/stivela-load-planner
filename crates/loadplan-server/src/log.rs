//! One JSON object per line on standard output. What customers send, their names, goods and
//! addresses, never appears here.

use serde::Serialize;
use serde_json::Value;
use std::io::Write;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[derive(Serialize)]
struct Line<'a> {
    time: String,
    event: &'a str,
    #[serde(flatten)]
    rest: Value,
}

pub fn log(event: &str, rest: Value) {
    let time = stamp(SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default());
    if let Ok(line) = serde_json::to_string(&Line { time, event, rest }) {
        // A closed pipe is no reason to stop serving.
        let _ = writeln!(std::io::stdout().lock(), "{line}");
    }
}

/// UTC as 2026-12-23T08:05:09.123Z.
fn stamp(since_1970: Duration) -> String {
    let s = since_1970.as_secs();
    let (y, m, d) = date(s / 86_400);
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{:03}Z", s / 3600 % 24, s / 60 % 60, s % 60, since_1970.subsec_millis())
}

/// Calendar date of a day counted from 1 January 1970 (Hinnant's `civil_from_days`).
fn date(day: u64) -> (u64, u64, u64) {
    let z = day + 719_468;
    let (era, doe) = (z / 146_097, z % 146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + u64::from(m <= 2), m, doy - (153 * mp + 2) / 5 + 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates() {
        for (secs, text) in [
            (0, "1970-01-01T00:00:00.000Z"),
            (951_782_399, "2000-02-28T23:59:59.000Z"),
            (951_782_400, "2000-02-29T00:00:00.000Z"),
            (1_766_448_000, "2025-12-23T00:00:00.000Z"),
            (1_798_761_599, "2026-12-31T23:59:59.000Z"),
            (4_107_542_400, "2100-03-01T00:00:00.000Z"),
        ] {
            assert_eq!(stamp(Duration::from_secs(secs)), text);
        }
        assert_eq!(stamp(Duration::from_millis(1_500)), "1970-01-01T00:00:01.500Z");
    }
}
