//! Realistic loads for measuring and testing the planner.
//!
//! The public benchmark problems are puzzles: one hold, no weights, goods that just about
//! fill it. What a dispatcher types in looks different, and this module makes up loads of
//! that kind. Every recipe follows one trade. The seed varies sizes, weights and
//! quantities, so one set of loads can be used for tuning and others stay unseen for
//! validation.
//!
//! [`faults`] says what is wrong with a finished plan.

use crate::model::{Axles, Body, FleetEntry, IssueCode, Item, Kind, Load, Plan, Rules, Severity, Stop, Turn, Vehicle, VehicleKind};
use crate::verify;

/// SplitMix64: small, fast and the same on every platform.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// Uniform in `lo..=hi`.
    fn int(&mut self, lo: i32, hi: i32) -> i32 {
        lo + (self.next() % (hi - lo + 1) as u64) as i32
    }

    fn real(&mut self, lo: f64, hi: f64) -> f64 {
        lo + (hi - lo) * (self.next() >> 11) as f64 / (1u64 << 53) as f64
    }

    fn chance(&mut self, p: f64) -> bool {
        self.real(0.0, 1.0) < p
    }

    fn pick<T: Copy>(&mut self, v: &[T]) -> T {
        v[self.int(0, v.len() as i32 - 1) as usize]
    }

    /// `n` different indices below `len`, in rising order.
    fn choose(&mut self, len: usize, n: usize) -> Vec<usize> {
        let mut v: Vec<usize> = (0..len).collect();
        for i in 0..n.min(len) {
            let j = self.int(i as i32, len as i32 - 1) as usize;
            v.swap(i, j);
        }
        v.truncate(n);
        v.sort_unstable();
        v
    }
}

// ---------------------------------------------------------------- vehicles

#[allow(clippy::too_many_arguments)]
fn vehicle(
    id: &str,
    name: &str,
    kind: VehicleKind,
    inner: [i32; 3],
    door: Option<[i32; 2]>,
    payload: f64,
    tare: f64,
    axles: Axles,
) -> Vehicle {
    Vehicle { id: id.into(), name: name.into(), kind, inner, door, payload, tare, blocked: vec![], axles, body: Body::default() }
}

fn tractor(max_group: f64) -> Axles {
    Axles::Semi {
        kingpin: 1_650.0,
        group: 9_350.0,
        wheelbase: 3_750.0,
        fifth: 600.0,
        tare_steer: 5_450.0,
        tare_drive: 4_050.0,
        tare_group: 4_800.0,
        max_steer: 7_500.0,
        max_drive: 11_500.0,
        max_group,
        max_kingpin: None,
        max_gross: 40_000.0,
        group_axles: 3,
        drive_axles: 1,
        tare_kingpin: 0.0,
        least_drive: 0.0,
    }
}

pub fn semi() -> Vehicle {
    vehicle("semi", "Tır 13,60", VehicleKind::Semi, [13_600, 2_480, 2_700], None, 25_500.0, 6_600.0, tractor(24_000.0))
}

pub fn mega() -> Vehicle {
    vehicle("mega", "Mega tır", VehicleKind::Semi, [13_620, 2_480, 3_000], None, 24_800.0, 7_100.0, tractor(24_000.0))
}

pub fn reefer() -> Vehicle {
    vehicle("reefer", "Frigorifik tır", VehicleKind::Semi, [13_310, 2_460, 2_600], None, 22_500.0, 8_800.0, tractor(24_000.0))
}

pub fn box20() -> Vehicle {
    vehicle("20dc", "20' konteyner", VehicleKind::Container, [5_898, 2_352, 2_393], Some([2_340, 2_280]), 28_200.0, 2_280.0, Axles::None)
}

pub fn box40() -> Vehicle {
    vehicle("40dc", "40' konteyner", VehicleKind::Container, [12_032, 2_352, 2_393], Some([2_340, 2_280]), 26_700.0, 3_780.0, Axles::None)
}

pub fn box40hc() -> Vehicle {
    vehicle(
        "40hc",
        "40' HC konteyner",
        VehicleKind::Container,
        [12_032, 2_352, 2_698],
        Some([2_340, 2_585]),
        26_500.0,
        3_980.0,
        Axles::None,
    )
}

pub fn truck18() -> Vehicle {
    let axles = Axles::Rigid {
        front: -1_250.0,
        rear: 4_150.0,
        tare_front: 4_700.0,
        tare_rear: 3_900.0,
        max_front: 7_500.0,
        max_rear: 11_500.0,
        max_gross: 18_000.0,
        front_axles: 1,
        rear_axles: 1,
        least_drive: 0.0,
    };
    vehicle("kamyon18", "Kamyon 18 t", VehicleKind::Rigid, [7_300, 2_450, 2_600], None, 9_400.0, 8_600.0, axles)
}

pub fn truck26() -> Vehicle {
    let axles = Axles::Rigid {
        front: -1_300.0,
        rear: 4_900.0,
        tare_front: 5_500.0,
        tare_rear: 5_300.0,
        max_front: 8_000.0,
        max_rear: 19_000.0,
        max_gross: 26_000.0,
        front_axles: 1,
        rear_axles: 2,
        least_drive: 0.0,
    };
    vehicle("kamyon26", "Kamyon 26 t", VehicleKind::Rigid, [8_300, 2_450, 2_700], None, 15_200.0, 10_800.0, axles)
}

pub fn van35() -> Vehicle {
    let axles = Axles::Rigid {
        front: -800.0,
        rear: 2_850.0,
        tare_front: 1_300.0,
        tare_rear: 950.0,
        max_front: 1_850.0,
        max_rear: 2_400.0,
        max_gross: 3_500.0,
        front_axles: 1,
        rear_axles: 1,
        least_drive: 0.0,
    };
    vehicle("kamyonet", "Kamyonet 3,5 t", VehicleKind::Rigid, [4_200, 2_100, 2_200], None, 1_250.0, 2_250.0, axles)
}

/// Panel van with its two wheel arches.
pub fn panel_van() -> Vehicle {
    let mut v =
        vehicle("panelvan", "Panelvan", VehicleKind::Van, [3_300, 1_780, 1_900], Some([1_560, 1_840]), 1_150.0, 2_100.0, Axles::None);
    v.blocked = vec![[1_750, 0, 0, 850, 190, 280], [1_750, 1_590, 0, 850, 190, 280]];
    v
}

// ------------------------------------------------------------------- goods

fn goods(name: String, size: [i32; 3], weight: f64, qty: u32) -> Item {
    Item {
        id: String::new(),
        name,
        size,
        weight: (weight * 10.0).round() / 10.0,
        qty,
        turn: Turn::Upright,
        top_load: None,
        floor_only: false,
        stop: 0,
        kind: Kind::Carton,
    }
}

fn weight_of(size: [i32; 3], density: f64) -> f64 {
    size.iter().map(|&d| d as f64 / 1000.0).product::<f64>() * density
}

fn textile(r: &mut Rng, kinds: usize, turn: Turn, limit: bool) -> Vec<Item> {
    const BASES: [(i32, i32); 12] = [
        (600, 400),
        (580, 380),
        (590, 390),
        (550, 350),
        (500, 400),
        (600, 300),
        (450, 300),
        (400, 300),
        (620, 420),
        (700, 500),
        (640, 480),
        (570, 370),
    ];
    (0..kinds)
        .map(|i| {
            let (l, w) = r.pick(&BASES);
            // Outer sizes are measured, not ordered: a few millimetres off the catalogue size.
            let (l, w) = (l + r.int(-3, 9), w + r.int(-3, 9));
            let h = if r.chance(0.5) { r.int(18, 48) * 10 } else { r.int(180, 480) };
            let density = r.real(110.0, 260.0);
            let mut it = goods(format!("Tekstil kolisi {}", i + 1), [l, w, h], weight_of([l, w, h], density), r.int(5, 60) as u32);
            it.turn = turn;
            if limit {
                it.top_load = Some((it.weight * r.int(4, 8) as f64).round());
            }
            it
        })
        .collect()
}

fn appliances(r: &mut Rng, kinds: usize) -> Vec<Item> {
    // Name, size, weight, how many of its kind it carries, share of the order.
    const LIST: [(&str, [i32; 3], f64, i32, i32); 14] = [
        ("Buzdolabı No-Frost", [605, 665, 1865], 72.0, 0, 24),
        ("Kombi buzdolabı", [710, 745, 1905], 94.0, 0, 14),
        ("Mini buzdolabı", [505, 565, 865], 28.0, 2, 10),
        ("Çamaşır makinesi", [640, 620, 880], 68.0, 2, 34),
        ("Kurutma makinesi", [640, 665, 880], 47.0, 2, 14),
        ("Bulaşık makinesi", [650, 670, 890], 48.0, 2, 26),
        ("Ankastre fırın", [640, 660, 665], 36.0, 3, 18),
        ("Ankastre ocak", [625, 565, 160], 12.0, 8, 16),
        ("Davlumbaz", [645, 425, 430], 9.0, 5, 12),
        ("Mikrodalga", [545, 435, 330], 14.0, 6, 16),
        ("Televizyon 55 inç", [1360, 170, 850], 18.0, 0, 14),
        ("Klima iç ünite", [885, 290, 365], 11.0, 6, 18),
        ("Klima dış ünite", [865, 395, 615], 34.0, 3, 18),
        ("Derin dondurucu", [905, 605, 860], 44.0, 1, 8),
    ];
    r.choose(LIST.len(), kinds)
        .into_iter()
        .map(|k| {
            let (name, size, weight, carries, share) = LIST[k];
            let size = size.map(|d| d + r.int(-6, 8));
            let mut it = goods(name.into(), size, weight * r.real(0.9, 1.1), (share + r.int(-4, 8)).max(2) as u32);
            it.top_load = Some((it.weight * carries as f64).ceil());
            it
        })
        .collect()
}

fn pallets(r: &mut Rng, kinds: usize, euro_only: bool, stackable: f64, density: (f64, f64), heights: (i32, i32)) -> Vec<Item> {
    const NAMES: [&str; 10] =
        ["Süt ürünleri", "Konserve", "Bisküvi", "Zeytinyağı", "Makarna", "Meyve suyu", "Un", "Donuk gıda", "Çikolata", "Bakliyat"];
    (0..kinds)
        .map(|i| {
            let euro = euro_only || r.chance(0.65);
            let foot = if euro { [1200, 800] } else { [1200, 1000] };
            let h = r.int(heights.0 / 10, heights.1 / 10) * 10;
            let size = [foot[0], foot[1], h];
            let weight = 22.0 + weight_of([foot[0], foot[1], h - 144], r.real(density.0, density.1));
            let name = format!("{} paleti {}", NAMES[i % NAMES.len()], if euro { "80x120" } else { "100x120" });
            let mut it = goods(name, size, weight.min(1_400.0).round(), r.int(2, 9) as u32);
            it.kind = Kind::Pallet;
            it.top_load = Some(if r.chance(stackable) { (it.weight * 1.1).round() } else { 0.0 });
            it
        })
        .collect()
}

fn furniture(r: &mut Rng, kinds: usize) -> Vec<Item> {
    /// Name, size, weight, may lie on any side, load on top, share of the order.
    type Entry = (&'static str, [i32; 3], f64, bool, f64, i32);
    const LIST: [Entry; 18] = [
        ("Üçlü koltuk", [2150, 950, 900], 58.0, false, 60.0, 8),
        ("İkili koltuk", [1650, 950, 900], 46.0, false, 60.0, 8),
        ("Berjer", [850, 860, 1010], 24.0, false, 30.0, 12),
        ("Çift kişilik yatak", [2000, 1600, 260], 38.0, true, 190.0, 10),
        ("Tek kişilik yatak", [2000, 900, 240], 22.0, true, 130.0, 14),
        ("Gardırop paketi", [2350, 620, 140], 62.0, true, 500.0, 16),
        ("Gardırop kapak paketi", [2250, 520, 90], 34.0, true, 400.0, 16),
        ("Masa tablası", [1800, 950, 90], 42.0, true, 400.0, 10),
        ("Masa ayak kutusu", [780, 260, 180], 14.0, true, 120.0, 10),
        ("Sandalye kutusu", [1020, 500, 560], 17.0, false, 51.0, 24),
        ("Komodin", [560, 460, 560], 19.0, false, 100.0, 18),
        ("Şifonyer", [1000, 480, 900], 48.0, false, 100.0, 12),
        ("TV ünitesi", [1850, 460, 420], 44.0, false, 180.0, 10),
        ("Kitaplık paketi", [1900, 420, 130], 33.0, true, 350.0, 16),
        ("Baza", [2000, 1600, 380], 70.0, false, 210.0, 8),
        ("Sehpa kutusu", [1100, 650, 160], 21.0, true, 200.0, 14),
        ("Puf", [450, 450, 430], 6.0, false, 25.0, 20),
        ("Ayna paketi", [1750, 750, 80], 16.0, true, 60.0, 8),
    ];
    r.choose(LIST.len(), kinds.min(LIST.len()))
        .into_iter()
        .map(|k| {
            let (name, size, weight, any, top, share) = LIST[k];
            let size = [size[0] + r.int(-8, 8) * 5, size[1] + r.int(-4, 4) * 5, size[2] + r.int(-2, 2) * 5];
            let mut it = goods(name.into(), size, weight * r.real(0.9, 1.1), (share + r.int(-4, 6)).max(2) as u32);
            it.turn = if any { Turn::Any } else { Turn::Upright };
            it.top_load = Some(top);
            it
        })
        .collect()
}

fn spare_parts(r: &mut Rng, kinds: usize) -> Vec<Item> {
    let mut v: Vec<Item> = (0..kinds)
        .map(|i| {
            let mut size = [r.int(16, 62) * 10, r.int(12, 45) * 10, r.int(8, 40) * 10];
            if r.chance(0.12) {
                // Exhaust pipes, bumpers and other long parts.
                size = [r.int(90, 170) * 10, r.int(20, 45) * 10, r.int(12, 40) * 10];
            }
            let weight = weight_of(size, r.real(220.0, 800.0)).clamp(1.0, 38.0);
            let mut it = goods(format!("Parça kutusu {:03}", i + 1), size, weight, r.int(1, 30) as u32);
            it.turn = if r.chance(0.6) { Turn::Any } else { Turn::Upright };
            it.top_load = Some((it.weight * r.int(5, 12) as f64).round());
            it
        })
        .collect();
    let mut crate_box = goods("Motor sandığı".into(), [1200, 800, 850 + 10 * r.int(0, 12)], r.real(380.0, 720.0), r.int(1, 4) as u32);
    crate_box.top_load = Some(400.0);
    crate_box.kind = Kind::Crate;
    v.push(crate_box);
    v
}

fn heavy_crates(r: &mut Rng, crates: usize, heaviest: f64) -> Vec<Item> {
    let mut v: Vec<Item> = (0..crates)
        .map(|i| {
            let size = [r.int(24, 64) * 50, r.int(19, 44) * 50, r.int(18, 44) * 50];
            let weight = weight_of(size, r.real(420.0, 900.0)).clamp(900.0, heaviest);
            let mut it = goods(format!("Makine sandığı {}", i + 1), size, weight, 1);
            it.kind = Kind::Crate;
            it.floor_only = true;
            it.top_load = Some(if r.chance(0.4) { 300.0 } else { 0.0 });
            it
        })
        .collect();
    for i in 0..r.int(1, 3) {
        let size = [r.int(12, 24) * 50, r.int(10, 16) * 50, r.int(8, 18) * 50];
        let mut it = goods(format!("Aksesuar sandığı {}", i + 1), size, weight_of(size, r.real(250.0, 500.0)), r.int(2, 6) as u32);
        it.kind = Kind::Crate;
        it.top_load = Some((it.weight * 2.0).round());
        v.push(it);
    }
    v
}

fn long_goods(r: &mut Rng, kinds: usize) -> Vec<Item> {
    (0..kinds)
        .map(|i| {
            let (name, size, density) = match r.int(0, 3) {
                0 => ("Alüminyum profil demeti", [r.int(56, 65) * 100, r.int(16, 32) * 10, r.int(10, 24) * 10], r.real(700.0, 1_300.0)),
                1 => ("Boru demeti", [r.int(40, 61) * 100, r.int(25, 45) * 10, r.int(25, 45) * 10], r.real(350.0, 900.0)),
                2 => ("Panel paketi", [r.int(24, 42) * 100, r.int(100, 124) * 10, r.int(8, 30) * 10], r.real(150.0, 500.0)),
                _ => ("Halı rulosu", [r.int(30, 42) * 100, r.int(20, 42) * 10, r.int(20, 42) * 10], r.real(150.0, 260.0)),
            };
            let mut it = goods(format!("{name} {}", i + 1), size, weight_of(size, density), r.int(3, 16) as u32);
            it.top_load = Some((it.weight * r.int(3, 6) as f64).round());
            it
        })
        .collect()
}

fn light_goods(r: &mut Rng, kinds: usize) -> Vec<Item> {
    const LIST: [(&str, [i32; 3], f64, bool, i32); 8] = [
        ("Taş yünü paketi", [1200, 600, 500], 14.0, false, 40),
        ("EPS levha paketi", [1000, 500, 500], 4.5, true, 60),
        ("Tuvalet kağıdı kolisi", [610, 400, 385], 4.2, false, 80),
        ("Bebek bezi kolisi", [620, 405, 310], 7.5, false, 70),
        ("Plastik bardak kolisi", [600, 400, 460], 5.5, false, 50),
        ("Köpük rulo", [600, 600, 1250], 5.0, false, 24),
        ("Yastık kolisi", [700, 500, 450], 6.0, true, 36),
        ("Oyuncak kolisi", [580, 430, 395], 6.8, false, 60),
    ];
    r.choose(LIST.len(), kinds)
        .into_iter()
        .map(|k| {
            let (name, size, weight, any, share) = LIST[k];
            let size = [size[0] + r.int(-12, 12), size[1] + r.int(-10, 10), size[2] + r.int(-20, 20)];
            let mut it = goods(name.into(), size, weight * r.real(0.85, 1.15), (share + r.int(-15, 20)).max(5) as u32);
            it.turn = if any { Turn::Any } else { Turn::Upright };
            it.top_load = Some((it.weight * r.int(6, 10) as f64).round());
            it
        })
        .collect()
}

fn dense_goods(r: &mut Rng, kinds: usize) -> Vec<Item> {
    /// Name, size, weight, load on top, kind of package, share of the order.
    type Entry = (&'static str, [i32; 3], f64, f64, Kind, i32);
    const LIST: [Entry; 8] = [
        ("Seramik paleti", [1200, 800, 760], 1_150.0, 1_200.0, Kind::Pallet, 8),
        ("Çimento paleti", [1200, 1000, 980], 1_400.0, 0.0, Kind::Pallet, 6),
        ("İçecek paleti", [1200, 800, 1560], 860.0, 0.0, Kind::Pallet, 10),
        ("Boya kovası kolisi", [400, 400, 410], 34.0, 140.0, Kind::Carton, 40),
        ("Vida kutusu", [400, 300, 220], 26.0, 210.0, Kind::Carton, 60),
        ("Döküm parça sandığı", [800, 600, 520], 430.0, 900.0, Kind::Crate, 10),
        ("Kağıt paleti", [1220, 860, 1180], 940.0, 960.0, Kind::Pallet, 8),
        ("Deterjan kolisi", [390, 290, 310], 19.0, 115.0, Kind::Carton, 80),
    ];
    r.choose(LIST.len(), kinds)
        .into_iter()
        .map(|k| {
            let (name, size, weight, top, kind, share) = LIST[k];
            let mut size = size;
            size[2] += r.int(-4, 4) * 10;
            let mut it = goods(name.into(), size, weight * r.real(0.92, 1.08), (share + r.int(-3, 6)).max(2) as u32);
            it.top_load = Some(top);
            it.kind = kind;
            it
        })
        .collect()
}

fn parcels(r: &mut Rng, kinds: usize) -> Vec<Item> {
    (0..kinds)
        .map(|i| {
            let size = [r.int(18, 80) * 10, r.int(14, 55) * 10, r.int(6, 45) * 10];
            let weight = weight_of(size, r.real(70.0, 330.0)).clamp(0.4, 30.0);
            let mut it = goods(format!("Kargo {:02}", i + 1), size, weight, r.int(1, 12) as u32);
            it.turn = if r.chance(0.7) { Turn::Any } else { Turn::Upright };
            it.top_load = Some((it.weight * r.int(5, 14) as f64).max(12.0).round());
            it
        })
        .collect()
}

fn household(r: &mut Rng, kinds: usize) -> Vec<Item> {
    let mut v = textile(r, kinds.div_ceil(2), Turn::Upright, true);
    for i in 0..kinds / 2 {
        let size = [r.int(25, 95) * 10, r.int(20, 60) * 10, r.int(15, 60) * 10];
        let mut it =
            goods(format!("Ev gereci kolisi {}", i + 1), size, weight_of(size, r.real(90.0, 330.0)).min(45.0), r.int(5, 50) as u32);
        it.top_load = Some((it.weight * r.int(3, 8) as f64).round());
        v.push(it);
    }
    v
}

// ----------------------------------------------------------------- recipes

/// Scales the quantities so that the goods are worth `target` vehicles, by room or by
/// weight, whichever runs out first.
fn scale(items: &mut [Item], v: &Vehicle, target: f64) {
    let need = |items: &[Item]| {
        let vol: f64 = items.iter().map(|i| i.volume_m3() * i.qty as f64).sum();
        let weight: f64 = items.iter().map(|i| i.weight * i.qty as f64).sum();
        (vol / v.volume_m3()).max(weight / v.payload)
    };
    let k = target / need(items);
    for it in items.iter_mut() {
        it.qty = ((it.qty as f64 * k).round() as u32).clamp(1, 500);
    }
    // Rounding and the limits above shift the total; the most frequent goods make up for it.
    for _ in 0..4_000 {
        let off = target - need(items);
        let Some(i) =
            (0..items.len()).filter(|&i| if off > 0.0 { items[i].qty < 500 } else { items[i].qty > 1 }).max_by_key(|&i| (items[i].qty, i))
        else {
            break;
        };
        let mut other = items.to_vec();
        if off > 0.0 {
            other[i].qty += 1
        } else {
            other[i].qty -= 1
        }
        if (target - need(&other)).abs() >= off.abs() {
            break;
        }
        items.clone_from_slice(&other);
    }
}

fn spread(items: &mut [Item], stops: usize) {
    for (i, it) in items.iter_mut().enumerate() {
        it.stop = (i % stops) as u32;
    }
}

/// The same goods ordered by several customers.
fn split_orders(r: &mut Rng, items: Vec<Item>, stops: usize) -> Vec<Item> {
    let mut out = Vec::new();
    for s in 0..stops {
        for it in &items {
            if r.chance(0.25) {
                continue;
            }
            let mut it = it.clone();
            it.qty = ((it.qty as f64 * r.real(0.4, 1.4) / stops as f64).round() as u32).max(1);
            it.stop = s as u32;
            out.push(it);
        }
    }
    if out.is_empty() { items } else { out }
}

const CITIES: [&str; 6] = ["Gebze", "Bursa", "Eskişehir", "Ankara", "Konya", "Mersin"];

fn load(name: &str, items: Vec<Item>, stops: usize, fleet: Vec<(Vehicle, Option<u32>, f64)>, gap: i32) -> Load {
    let items = items.into_iter().enumerate().map(|(i, it)| Item { id: format!("K{:02}", i + 1), ..it }).collect();
    Load {
        name: name.into(),
        items,
        stops: if stops > 1 { CITIES[..stops].iter().map(|c| Stop { name: (*c).into() }).collect() } else { vec![] },
        fleet: fleet.into_iter().map(|(vehicle, count, cost)| FleetEntry { vehicle, count, cost }).collect(),
        rules: Rules { gap, ..Rules::default() },
    }
}

/// Forty-eight loads from twelve trades. The same seed always gives the same loads.
pub fn loads(seed: u64) -> Vec<Load> {
    let mut out = Vec::with_capacity(48);
    // Every recipe draws from its own stream, so changing one leaves the others alone.
    let stream = |k: u64| Rng(seed.wrapping_mul(0x5851_F42D_4C95_7F2D) ^ k.wrapping_mul(0x9E37_79B9_0000_0001));
    // `target` is the amount of goods in vehicles of the last kind; zero keeps the quantities.
    let mut add = |name: &str, mut items: Vec<Item>, stops: usize, target: f64, fleet: Vec<(Vehicle, Option<u32>, f64)>, gap: i32| {
        if target > 0.0 {
            scale(&mut items, &fleet[fleet.len() - 1].0, target);
        }
        out.push(load(name, items, stops, fleet, gap));
    };
    let one = |v: Vehicle| vec![(v, Some(1), 1_000.0)];
    let many = |v: Vehicle| vec![(v, None, 1_000.0)];

    // Export cartons in containers and trailers.
    let r = &mut stream(1);
    add("tekstil-1", textile(r, 8, Turn::Any, false), 1, r.real(0.92, 1.0), one(box40hc()), 0);
    let r = &mut stream(2);
    add("tekstil-2", textile(r, 20, Turn::Upright, true), 1, r.real(1.9, 2.5), many(box40hc()), 5);
    let r = &mut stream(3);
    let fleet = vec![(box20(), None, 1_450.0), (box40(), None, 2_300.0), (box40hc(), None, 2_400.0)];
    add("tekstil-3", textile(r, 14, Turn::Any, true), 1, r.real(0.6, 1.3), fleet, 0);
    let r = &mut stream(4);
    let mut items = textile(r, 30, Turn::Upright, true);
    spread(&mut items, 2);
    add("tekstil-4", items, 2, r.real(0.72, 0.9), many(semi()), 0);

    // Household appliances for dealers.
    let r = &mut stream(5);
    add("beyaz-1", appliances(r, 6), 1, r.real(0.6, 0.8), many(semi()), 0);
    let r = &mut stream(6);
    let items = appliances(r, 6);
    let items = split_orders(r, items, 3);
    add("beyaz-2", items, 3, r.real(0.55, 0.72), many(semi()), 0);
    let r = &mut stream(7);
    add("beyaz-3", appliances(r, 10), 1, r.real(1.6, 2.4), many(semi()), 0);
    let r = &mut stream(8);
    let items = appliances(r, 5);
    let items = split_orders(r, items, 4);
    let fleet = vec![(truck18(), None, 620.0), (truck26(), None, 780.0), (semi(), None, 1_000.0)];
    add("beyaz-4", items, 4, r.real(0.35, 0.65), fleet, 0);

    // Food and drink on pallets. The first one is the classic full trailer of 33 pallets.
    let r = &mut stream(9);
    let mut items = pallets(r, 6, true, 0.0, (240.0, 380.0), (1500, 2100));
    let mut rest = 33;
    for it in &mut items[1..] {
        it.qty = r.int(3, 6) as u32;
        rest -= it.qty;
    }
    items[0].qty = rest;
    add("gida-1", items, 1, 0.0, one(reefer()), 0);
    let r = &mut stream(10);
    add("gida-2", pallets(r, 8, false, 0.6, (250.0, 520.0), (900, 1300)), 1, r.real(0.7, 0.9), many(semi()), 0);
    let r = &mut stream(11);
    let mut items = pallets(r, 12, false, 0.35, (250.0, 480.0), (1000, 2200));
    spread(&mut items, 3);
    add("gida-3", items, 3, r.real(1.3, 2.0), many(semi()), 0);
    let r = &mut stream(12);
    let mut items = pallets(r, 7, true, 0.85, (350.0, 620.0), (900, 1290));
    spread(&mut items, 2);
    add("gida-4", items, 2, r.real(0.8, 1.0), many(reefer()), 0);

    // Furniture: bulky, partly flat packed, little may stand on upholstery.
    let r = &mut stream(13);
    add("mobilya-1", furniture(r, 12), 1, r.real(0.65, 0.85), many(semi()), 0);
    let r = &mut stream(14);
    let items = furniture(r, 7);
    let items = split_orders(r, items, 4);
    add("mobilya-2", items, 4, r.real(0.55, 0.75), many(truck26()), 0);
    let r = &mut stream(15);
    add("mobilya-3", furniture(r, 18), 1, r.real(1.5, 2.2), many(semi()), 0);
    let r = &mut stream(16);
    let fleet = vec![(truck18(), None, 620.0), (semi(), None, 1_000.0), (mega(), None, 1_060.0)];
    add("mobilya-4", furniture(r, 14), 1, r.real(0.5, 1.2), fleet, 0);

    // Spare parts: many kinds of small, dense boxes.
    let r = &mut stream(17);
    add("yedek-1", spare_parts(r, 40), 1, r.real(0.75, 0.95), one(truck18()), 0);
    let r = &mut stream(18);
    let mut items = spare_parts(r, 59);
    spread(&mut items, 3);
    add("yedek-2", items, 3, r.real(0.7, 1.3), many(truck26()), 0);
    let r = &mut stream(19);
    add("yedek-3", spare_parts(r, 30), 1, r.real(0.6, 0.95), one(van35()), 0);
    let r = &mut stream(20);
    add("yedek-4", spare_parts(r, 50), 1, r.real(0.75, 0.95), many(box20()), 0);

    // A few very heavy crates: the axles decide.
    let r = &mut stream(21);
    add("makine-1", heavy_crates(r, 5, 6_000.0), 1, 0.0, many(semi()), 0);
    let r = &mut stream(22);
    add("makine-2", heavy_crates(r, 9, 7_000.0), 1, 0.0, many(semi()), 0);
    let r = &mut stream(23);
    let fleet = vec![(box20(), None, 1_450.0), (box40(), None, 2_300.0)];
    add("makine-3", heavy_crates(r, 4, 8_000.0), 1, 0.0, fleet, 0);
    let r = &mut stream(24);
    let mut items = heavy_crates(r, 4, 5_000.0);
    items.extend(household(r, 10));
    let fleet = vec![(truck26(), None, 780.0), (semi(), None, 1_000.0)];
    add("makine-4", items, 1, 0.0, fleet, 0);

    // Profiles, pipes and panels up to six and a half metres.
    let r = &mut stream(25);
    add("uzun-1", long_goods(r, 5), 1, r.real(0.5, 0.75), many(semi()), 0);
    let r = &mut stream(26);
    let mut items = long_goods(r, 5);
    items.extend(household(r, 8));
    add("uzun-2", items, 1, r.real(0.8, 1.6), many(semi()), 0);
    let r = &mut stream(27);
    let mut items = long_goods(r, 8);
    spread(&mut items, 2);
    add("uzun-3", items, 2, r.real(0.5, 0.7), many(semi()), 0);
    let r = &mut stream(28);
    let mut items = long_goods(r, 3);
    items.extend(textile(r, 12, Turn::Upright, true));
    add("uzun-4", items, 1, r.real(0.75, 0.95), one(box40hc()), 0);

    // Distribution rounds with several customers.
    let r = &mut stream(29);
    let items = household(r, 7);
    let items = split_orders(r, items, 4);
    add("dagitim-1", items, 4, r.real(0.6, 0.8), many(truck18()), 0);
    let r = &mut stream(30);
    let items = household(r, 9);
    let items = split_orders(r, items, 5);
    add("dagitim-2", items, 5, r.real(0.55, 0.75), many(truck26()), 0);
    let r = &mut stream(31);
    let mut items = household(r, 10);
    items.extend(pallets(r, 3, true, 0.5, (200.0, 400.0), (800, 1500)));
    let items = split_orders(r, items, 3);
    add("dagitim-3", items, 3, r.real(0.65, 0.85), many(semi()), 5);
    let r = &mut stream(32);
    let items = household(r, 10);
    let items = split_orders(r, items, 5);
    let fleet = vec![(van35(), None, 340.0), (truck18(), None, 620.0), (truck26(), None, 780.0)];
    add("dagitim-4", items, 5, r.real(0.3, 0.9), fleet, 0);

    // Light goods: room runs out long before weight.
    let r = &mut stream(33);
    add("hafif-1", light_goods(r, 4), 1, r.real(1.4, 2.2), many(mega()), 0);
    let r = &mut stream(34);
    add("hafif-2", light_goods(r, 6), 1, r.real(0.95, 1.08), one(mega()), 0);
    let r = &mut stream(35);
    add("hafif-3", light_goods(r, 3), 1, r.real(1.3, 2.3), many(box40hc()), 0);
    let r = &mut stream(36);
    let mut items = light_goods(r, 5);
    spread(&mut items, 2);
    let fleet = vec![(semi(), None, 1_000.0), (mega(), None, 1_060.0)];
    add("hafif-4", items, 2, r.real(0.7, 1.4), fleet, 0);

    // Dense goods: weight runs out long before room.
    let r = &mut stream(37);
    add("agir-1", dense_goods(r, 3), 1, r.real(1.3, 2.3), many(semi()), 0);
    let r = &mut stream(38);
    add("agir-2", dense_goods(r, 5), 1, r.real(0.88, 0.98), one(semi()), 0);
    let r = &mut stream(39);
    add("agir-3", dense_goods(r, 4), 1, r.real(1.2, 2.2), many(box20()), 0);
    let r = &mut stream(40);
    let mut items = dense_goods(r, 4);
    spread(&mut items, 2);
    let fleet = vec![(truck26(), None, 780.0), (semi(), None, 1_000.0)];
    add("agir-4", items, 2, r.real(0.5, 1.5), fleet, 0);

    // Mixed goods and a choice of vehicles.
    let r = &mut stream(41);
    let fleet = vec![(van35(), None, 340.0), (truck18(), None, 620.0), (semi(), None, 1_000.0)];
    add("filo-1", household(r, 16), 1, r.real(0.2, 0.6), fleet, 0);
    let r = &mut stream(42);
    let fleet = vec![(truck18(), None, 620.0), (semi(), None, 1_000.0)];
    add("filo-2", household(r, 24), 1, r.real(1.2, 2.0), fleet, 0);
    let r = &mut stream(43);
    let mut items = textile(r, 10, Turn::Upright, true);
    items.extend(pallets(r, 4, false, 0.5, (150.0, 350.0), (900, 1900)));
    let fleet = vec![(box20(), None, 1_450.0), (box40hc(), None, 2_400.0)];
    add("filo-3", items, 1, r.real(0.7, 1.8), fleet, 0);
    let r = &mut stream(44);
    let fleet = vec![(truck18(), Some(1), 620.0), (truck26(), Some(1), 780.0), (semi(), Some(1), 1_000.0)];
    add("filo-4", household(r, 30), 1, r.real(1.2, 1.7), fleet, 0);

    // Parcels: dozens of kinds, a handful of each.
    let r = &mut stream(45);
    add("kargo-1", parcels(r, 45), 1, r.real(0.8, 0.95), one(panel_van()), 0);
    let r = &mut stream(46);
    add("kargo-2", parcels(r, 60), 1, r.real(0.75, 0.92), one(truck18()), 0);
    let r = &mut stream(47);
    let mut items = parcels(r, 50);
    spread(&mut items, 3);
    add("kargo-3", items, 3, r.real(0.8, 1.6), many(van35()), 0);
    let r = &mut stream(48);
    add("kargo-4", parcels(r, 40), 1, r.real(0.5, 0.75), many(semi()), 10);

    out
}

// ------------------------------------------------------------------- check

/// What the planner is to blame for in a plan, one line each: everything [`verify`] finds
/// except notes and most of what it says about the balance. An illegal axle load counts if
/// the user asked for legal ones. The rest does not, because the goods may leave no better
/// place for the centre of gravity.
pub fn faults(load: &Load, plan: &Plan) -> Vec<String> {
    let report = verify::check_plan(load, plan);
    let mut out: Vec<String> = report.faults.iter().map(|f| format!("{f:?}")).collect();
    for (v, issues) in report.vehicles.iter().enumerate() {
        for i in issues {
            let balance = matches!(i.code, IssueCode::Axle | IssueCode::AxleLight | IssueCode::SideBalance | IssueCode::LengthBalance);
            let harmless = if balance { i.severity < Severity::Error || !load.rules.use_axles } else { i.severity == Severity::Note };
            if !harmless {
                out.push(format!(
                    "vehicle {v}: {:?} {:?}, {:.3} where the limit is {:.3}, groups {:?}",
                    i.severity, i.code, i.value, i.limit, i.groups
                ));
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_seed_names_the_same_loads_every_time() {
        let a = loads(1);
        assert_eq!(a, loads(1));
        assert_ne!(a, loads(2));
        assert_eq!(a.len(), 48);
    }

    #[test]
    fn the_loads_are_of_the_size_customers_have() {
        for seed in 1..=5 {
            for l in loads(seed) {
                let kinds = l.items.len();
                assert!((3..=61).contains(&kinds), "{}: {kinds} kinds", l.name);
                assert!(l.items.iter().all(|i| (1..=500).contains(&i.qty)), "{}", l.name);
                assert!(l.items.iter().all(|i| i.stop == 0 || (i.stop as usize) < l.stops.len()), "{}", l.name);
                assert!(l.items.iter().all(|i| i.size.iter().all(|&d| d >= 50)), "{}", l.name);
            }
        }
    }
}
