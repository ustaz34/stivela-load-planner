//! The checks of one arrangement, and the smallest number of straps that satisfies them all.

use super::formulas::*;
use super::shape::{Section, Shape, Span, Tower, VOID, angle_at};
use super::*;

/// Widest gap that is closed with empty pallets or timber; one pallet length. Our choice.
pub(crate) const FILL: i32 = 1_200;
/// Goods this close to the front wall stand tight against it: Luxembourg guide p. 50.
pub(crate) const TIGHT: i32 = 20;
/// What a vehicle without straps needs besides strong walls, Luxembourg guide p. 32: void to
/// the sides, and friction.
const SNUG: i32 = 80;
const SNUG_MU: f64 = 0.3;
/// Goods taller than their neighbour by less than this still lean on it.
const EDGE: i32 = 50;
/// More straps than this cannot be a plan.
const MANY: u32 = 400;
const EPS: f64 = 1e-6;

/// In the order in which the answer names one of several that ask for the same number.
const REASONS: [Reason; 9] = [
    Reason::Front,
    Reason::Side,
    Reason::Rear,
    Reason::TiltFront,
    Reason::TiltSide,
    Reason::TiltRear,
    Reason::Spread,
    Reason::Least,
    Reason::Pair,
];

/// Figures that follow from vehicle and options.
pub(super) struct Case<'a> {
    items: &'a [Item],
    pub v: &'a Vehicle,
    o: &'a Options,
    pub rules: RuleSet,
    pub legs: Vec<Leg>,
    gross: f64,
    pub walls: Walls,
    /// Test load, t.
    pub p: f64,
    /// Tension of a strap, its capacity in a straight pull and half of that, kN.
    pub ft: f64,
    lc: f64,
    pub half: f64,
    pub point: f64,
    /// The straps hook into a perforated side frame.
    pub frame: bool,
    /// Friction factor of every item on the swept floor and on other goods, and whether a
    /// table lists the pair on the floor.
    mu: Vec<(f64, f64, bool)>,
}

/// Goods that lean on each other in one direction, seen from the wall, and what holds them
/// when the wall does not: load bars behind them (kN) or loops around their front.
struct Chain {
    sections: Vec<usize>,
    wall: Wall,
    bar: f64,
    loops: u32,
}

/// Stacks that could tilt: their mass, the most slender one, the fewest side by side, and
/// the highest centre of gravity.
struct Risk {
    kg: f64,
    slender: f64,
    rows: u32,
    z: i32,
}

impl<'a> Case<'a> {
    pub fn new(items: &'a [Item], v: &'a Vehicle, o: &'a Options) -> Self {
        let gross = match v.axles {
            Axles::Semi { max_gross, .. } | Axles::Rigid { max_gross, .. } if max_gross > 0.0 => max_gross,
            _ => v.tare + v.payload,
        };
        let container = v.kind == VehicleKind::Container;
        let rules = o.rules.unwrap_or(match () {
            _ if container => RuleSet::Ctu,
            _ if gross <= 3_500.0 => RuleSet::Vdi,
            _ => RuleSet::En,
        });
        let legs = match (o.legs.is_empty(), rules) {
            (_, RuleSet::Vdi) | (true, RuleSet::En) => vec![Leg::Road],
            (true, RuleSet::Ctu) => vec![Leg::Road, Leg::SeaC],
            _ => o.legs.clone(),
        };
        let own = |f, s, r| Walls { id: "own", front: f, side: s, rear: r, front_most: None, rear_most: None, tall: !container };
        let b = v.body;
        let mut classes = WALLS.iter().filter(|w| w.fits(v.kind));
        let walls = match classes.clone().find(|w| w.id == o.walls) {
            Some(w) => *w,
            None if o.walls == "own" => own(o.front, o.side, o.rear),
            None => {
                let same = classes.find(|w| (w.front, w.side, w.rear) == (b.front, b.side, b.rear));
                same.copied().unwrap_or(own(b.front, b.side, b.rear))
            }
        };
        let least = if container { 1_000.0 } else { lashing_point(gross, v.kind == VehicleKind::Van) };
        let frame = o.frame && matches!(v.kind, VehicleKind::Semi | VehicleKind::Rigid);
        let point = if o.point > 0.0 { o.point.min(2.0 * least) } else { least };
        let point = if frame { point.min(FRAME_POINT) } else { point };
        // Only the certificate of a body states a test load, and it lies near the payload.
        let p = if walls.tall && (0.5..=1.5).contains(&(o.test_load / v.payload)) { o.test_load } else { v.payload };
        let lc = o.lc.max(1.0);
        // EN 12195-1 clause 5.4.1: the tension stays below half of the capacity.
        let ft = o.stf.max(1.0).min(lc / 2.0).min(point);

        let table = |id: &str| PAIRS.iter().find(|p| p.id == id).and_then(|p| p.mu(rules));
        let asked = if o.pair == "own" { Some(o.mu) } else { table(&o.pair) };
        let mat = |on: bool, mu: f64| if on { mu.max(MAT_MU) } else { mu }.clamp(0.01, 1.0);
        let guess = rules.unknown_mu(b.mu);
        let mu = items
            .iter()
            .map(|item| {
                let wood = matches!(item.kind, Kind::Pallet | Kind::Crate);
                let floor = asked.or(if wood { table(o.floor.under_wood()) } else { None });
                let tier = match item.kind {
                    Kind::Pallet | Kind::Crate => table("sawn_wood__shrink_film"),
                    // The lowest figure of all lists, so it may stand in every rule set.
                    Kind::Drum => Some(0.2),
                    Kind::Carton => table("cardboard__cardboard"),
                };
                let known = floor.is_some() || o.mats != Mats::None;
                (mat(o.mats != Mats::None, floor.unwrap_or(guess)), mat(o.mats == Mats::All, tier.unwrap_or(guess)), known)
            })
            .collect();
        Case {
            items,
            v,
            o,
            rules,
            legs,
            gross,
            walls,
            p: p / 1_000.0,
            ft: ft / 100.0,
            lc: lc.min(point) / 100.0,
            half: (lc / 2.0).min(point) / 100.0,
            point,
            frame,
            mu,
        }
    }

    /// Pairs of lashing points that can be counted on in the whole vehicle.
    pub fn pairs(&self) -> u32 {
        let length = self.v.inner[0];
        if self.frame { frame_straps(length as f64) } else { lashing_pairs(length, self.v.payload, self.point) }
    }

    /// Lowest friction factor under the goods of a section, on the floor or between tiers.
    fn least_mu(&self, s: &Section, floor: bool, leg: Leg) -> f64 {
        let on = s.parts().filter(|p| if floor { p.g.pos[2] == 0 } else { p.top() > p.g.unit[2] });
        let mu = on.map(|p| if floor { self.mu[p.item].0 } else { self.mu[p.item].1 }).fold(1.0, f64::min);
        if floor && !self.o.clean { mu.min(self.rules.dirty_mu(leg)) } else { mu }
    }

    // -------------------------------------------------------------- walls

    /// What goods that stand against a wall up to `height` can expect from it. The shares of
    /// EN 12642 hold for a load spread over three quarters of the wall height and at least
    /// 1.6 m, in the 2006 edition of code L over all of it; lower goods get only what the
    /// certificate states for a height of 800 mm. Container walls are tested with an even
    /// load, so they count by the height in contact.
    fn wall(&self, share: f64, most: Option<f64>, low: f64, touches: bool, height: i32, width: f64) -> Wall {
        let h = self.v.inner[2];
        let whole = self.o.old && self.walls.front_most.is_some();
        let least = if !self.walls.tall {
            0
        } else if whole {
            h
        } else {
            (h * 3 / 4).max(1_600).min(h)
        };
        let (why, share) = match () {
            _ if !touches => (Why::Gap, 0.0),
            _ if height <= 0 => (Why::Narrow, 0.0),
            _ if share <= 0.0 => (Why::Weak, 0.0),
            _ if !self.walls.tall => (Why::Holds, share * (height as f64 / h as f64).min(1.0)),
            _ if height >= least => (Why::Holds, share),
            _ if height >= 800 && low > 0.0 => (Why::Part, low.min(share)),
            _ => (Why::Low, 0.0),
        };
        Wall { why, share, force: wall_force(share, self.p, most) * width, gap: 0, height, least, width }
    }

    fn side(&self, s: &Span) -> Wall {
        let fill = self.o.fill_side && s.free <= FILL;
        let (touches, height) = if fill { (true, s.back) } else { (s.free <= VOID, s.contact) };
        Wall { gap: s.free, ..self.wall(self.walls.side, None, self.o.low_side, touches, height, s.len() as f64 / self.v.inner[0] as f64) }
    }

    /// Goods that push the same wall. A longer void ends the chain.
    fn chains(&self, shape: &Shape, dir: Dir) -> Vec<Chain> {
        let front = dir == Dir::Front;
        let closed = |gap: i32| if gap <= FILL && if front { self.o.fill_front } else { self.o.fill_rear } { 0 } else { gap };
        let wall = if front {
            let f = shape.front;
            Wall {
                gap: f.gap,
                ..self.wall(self.walls.front, self.walls.front_most, self.o.low_front, closed(f.gap) <= TIGHT, f.height, f.width)
            }
        } else {
            let f = shape.rear;
            Wall { gap: f.gap, ..self.wall(self.walls.rear, self.walls.rear_most, 0.0, closed(f.gap) <= VOID, f.height, f.width) }
        };
        let n = shape.sections.len();
        // Things of different stiffness do not share a force (CTU Code p. 134), so loops count
        // only where the wall does not.
        let loops = |w: &Wall| if front && w.force <= 0.0 { self.o.loops.min(2) } else { 0 };
        let chain = |wall: Wall, bar: f64| Chain { sections: vec![], loops: loops(&wall), wall, bar: if front { 0.0 } else { bar } };
        let mut out = vec![chain(wall, self.o.bar / 100.0)];
        let mut void = if wall.stands() { closed(wall.gap) } else { 0 };
        for k in 0..n {
            let i = if front { k } else { n - 1 - k };
            if k > 0 {
                void += closed(shape.sections[if front { i } else { i + 1 }].gap);
                if void > VOID {
                    void = 0;
                    out.push(chain(Wall { why: Why::Gap, share: 0.0, force: 0.0, ..wall }, 0.0));
                }
            }
            out.last_mut().unwrap().sections.push(i);
        }
        out
    }

    /// What holds the end of a chain, as a force against goods above the height `z`. Loops
    /// hold with the reduced friction of a direct lashing; beside straps they count with the
    /// mass they hold alone (EU guide p. 42), which is turned into a force here.
    fn block(&self, shape: &Shape, c: &Chain, z: i32, mu: f64, a: Acc, tilt: bool) -> (By, f64) {
        if c.wall.force > 0.0 {
            (By::Wall, c.wall.force * if tilt { 1.0 } else { above(c.wall.height, z) })
        } else if c.loops > 0 {
            let d = self.loops(&shape.sections[c.sections[0]], c.loops);
            let slide = || spring_sliding_mass(d, mu, self.moving_mu(), a).map_or(0.0, |m| m * slip(mu, a));
            (By::Loops, if tilt { spring_tilting_force(d) } else { slide() })
        } else {
            (By::None, 0.0)
        }
    }

    /// Loops over the upper front edge, drawn back to the rails as far as the edge is high.
    fn loops(&self, s: &Section, n: u32) -> Direct {
        let k = &s.spans[0];
        let (alpha, beta) = spring_angles(k.back as f64, k.back as f64, k.free as f64 / 2.0);
        Direct { n: n as f64, lc: self.lc, alpha, beta }
    }

    // -------------------------------------------------------------- checks

    fn demand(&self, leg: Leg, dir: Dir, tilting: bool) -> Demand {
        self.rules.demand(leg, dir, tilting, self.gross)
    }

    /// Part of the friction factor that counts in direct lashings.
    fn moving_mu(&self) -> f64 {
        self.rules.moving_mu(self.o.mats != Mats::None)
    }

    fn check(&self, kind: Kinds, dir: Dir, leg: Leg, d: Demand) -> Check {
        let Demand { acc: Acc { c, cz }, fs, transfer } = d;
        Check {
            kind,
            dir,
            leg,
            c,
            cz,
            fs,
            transfer,
            second: false,
            z: 0,
            members: vec![],
            by: By::None,
            need: 0.0,
            wall: 0.0,
            count: 0,
            hold: 0.0,
        }
    }

    /// `kg` of a section above the height `z`, sliding on what is below them.
    fn sliding(&self, i: usize, s: &Section, z: i32, kg: f64, leg: Leg, d: Demand) -> Member {
        let mu = self.least_mu(s, z == 0, leg);
        let alpha = angle(s, z);
        Member {
            section: i as u32,
            kg,
            mu,
            alpha,
            slender: 0.0,
            rows: 1,
            need: kg / 1_000.0 * slip(mu, d.acc),
            grip: topover_grip(d.transfer, mu, alpha, self.ft),
        }
    }

    fn risk(&self, s: &Section, side: bool, acc: Acc, with: impl Fn(&Tower) -> bool) -> Risk {
        let slender = |t: &Tower| t.d / if side { t.by } else { t.bx }.max(1.0);
        let mut r = Risk { kg: 0.0, slender: 0.0, rows: u32::MAX, z: 0 };
        let mut firm: f64 = 0.0;
        for t in s.towers.iter().filter(|t| with(t)) {
            if topple(slender(t), acc) <= EPS {
                firm = firm.max(slender(t));
                continue;
            }
            // Friction between rows counts only for units that bear the pressure and keep their
            // shape (clause 5.4.3.2): not for loose cartons, nor for drums.
            let firm = matches!(self.items[t.item].kind, Kind::Pallet | Kind::Crate);
            let rows = if side && firm { t.across } else { 1 };
            r = Risk { kg: r.kg + t.kg, slender: r.slender.max(slender(t)), rows: r.rows.min(rows), z: r.z.max(t.d as i32) };
        }
        if r.kg > 0.0 { r } else { Risk { slender: firm, rows: 1, ..r } }
    }

    /// Stacks at risk as a force at the height of their centre of gravity, all of them taken
    /// as slender as the worst.
    fn tilting(&self, i: usize, s: &Section, r: &Risk, acc: Acc, ft: f64, transfer: f64) -> Member {
        let (alpha, slender) = (angle(s, r.z), r.slender.max(EPS));
        let need = r.kg / 1_000.0 * topple(slender, acc).max(0.0) / slender;
        Member {
            section: i as u32,
            kg: r.kg,
            mu: 0.0,
            alpha,
            slender: r.slender,
            rows: r.rows,
            need,
            grip: topover_press_inclined(transfer, alpha, ft, r.rows as f64) / slender,
        }
    }

    fn side_checks(&self, i: usize, s: &Section, walls: &[Wall], leg: Leg, out: &mut Vec<Check>) {
        let by = |wall: f64| if wall > 0.0 { By::Wall } else { By::None };
        let d = self.demand(leg, Dir::Side, false);
        let mut upper: Option<Check> = None;
        for &z in &s.levels {
            let m = self.sliding(i, s, z, s.kg_above(z), leg, d);
            let per = slip(m.mu, d.acc).max(0.0) / 1_000.0;
            // Every stretch of the wall holds the goods that stand against it.
            let wall = s.spans.iter().zip(walls).map(|(k, w)| (k.kg_above(z) * per).min(w.force * above(w.height, z))).sum();
            let kind = if z == 0 { Kinds::Slide } else { Kinds::Upper };
            let c = Check { members: vec![m], z, wall, by: by(wall), ..self.check(kind, Dir::Side, leg, d) };
            if z == 0 {
                out.push(c);
            } else if c.straps() > upper.as_ref().map_or(EPS, Check::straps) {
                upper = Some(c);
            }
        }
        out.extend(upper);

        let d = self.demand(leg, Dir::Side, true);
        let r = self.risk(s, true, d.acc, |_| true);
        let mut lean = vec![0.0; s.spans.len()];
        for t in &s.towers {
            if walls[t.span].force > 0.0 && walls[t.span].height as f64 >= t.d && topple(t.d / t.by.max(1.0), d.acc) > EPS {
                lean[t.span] += t.kg;
            }
        }
        let with = |acc: Acc, ft: f64| {
            let m = self.tilting(i, s, &r, acc, ft, d.transfer);
            let per = if r.kg > 0.0 { m.need / r.kg } else { 0.0 };
            let wall = lean.iter().zip(walls).map(|(kg, w)| (kg * per).min(w.force)).sum();
            Check { members: vec![m], z: r.z, wall, by: by(wall), ..self.check(Kinds::Tilt, Dir::Side, leg, d) }
        };
        let mut c = with(d.acc, self.ft);
        // On the road EN 12195-1 counts tilting to the side twice; the worse one stands.
        if self.rules == RuleSet::En && leg == Leg::Road {
            let second = with(Acc { c: SIDE_TILT_SECOND, ..d.acc }, self.half);
            if second.straps() > c.straps() {
                c = Check { second: true, c: SIDE_TILT_SECOND, ..second };
            }
        }
        out.push(c);
    }

    fn long_checks(&self, shape: &Shape, dir: Dir, chain: &Chain, leg: Leg, out: &mut Vec<Check>) {
        let sections: Vec<(usize, &Section)> = chain.sections.iter().map(|&i| (i, &shape.sections[i])).collect();
        let least = |floor: bool| sections.iter().map(|(_, s)| self.least_mu(s, floor, leg)).fold(1.0, f64::min);
        let d = self.demand(leg, dir, false);
        let (by, wall) = self.block(shape, chain, 0, least(true), d.acc, false);
        let members = sections.iter().map(|&(i, s)| self.sliding(i, s, 0, s.kg, leg, d)).collect();
        let end = if chain.bar > wall { (By::Bar, chain.bar) } else { (by, wall) };
        out.push(Check { members, by: end.0, wall: end.1, ..self.check(Kinds::Slide, dir, leg, d) });

        // Height up to which every stretch finds goods or the wall to lean on.
        let mut reach = match by {
            By::Wall => chain.wall.height,
            By::Loops => i32::MAX,
            _ => 0,
        };
        let mut lean: Vec<Vec<i32>> = Vec::new();
        for (_, s) in &sections {
            let n = s.spans.len();
            let mut at = vec![0; n];
            for k in 0..n {
                let k = if dir == Dir::Front { k } else { n - 1 - k };
                at[k] = reach;
                reach = reach.min(s.spans[k].back);
            }
            lean.push(at);
        }
        // What stands higher than its neighbour has only the bars, or the straps over it.
        let mut open = |kind: Kinds, d: Demand, all: Vec<(Member, i32)>| {
            if chain.bar > 0.0 && !all.is_empty() {
                let z = all.iter().map(|m| m.1);
                let z = if kind == Kinds::Tilt { z.max() } else { z.min() }.unwrap_or(0);
                out.push(Check {
                    members: all.iter().map(|m| m.0).collect(),
                    z,
                    by: By::Bar,
                    wall: chain.bar,
                    ..self.check(kind, dir, leg, d)
                });
            } else {
                out.extend(all.into_iter().map(|(m, z)| Check { members: vec![m], z, ..self.check(kind, dir, leg, d) }));
            }
        };

        // Upper tiers push the upper part of the wall.
        let mut tiers = Check { z: i32::MAX, ..self.check(Kinds::Upper, dir, leg, d) };
        let mut high = Vec::new();
        for (&(i, s), lean) in sections.iter().zip(&lean) {
            if let Some(&z) = s.levels.get(1).filter(|_| by != By::None) {
                tiers.z = tiers.z.min(z);
                tiers.members.push(self.sliding(i, s, z, s.kg_above(z), leg, d));
            }
            let (mut kg, mut z) = (0.0, i32::MAX);
            for (k, &reach) in s.spans.iter().zip(lean) {
                let from = (reach - EDGE).max(1);
                if let Some(level) = k.level(from) {
                    (kg, z) = (kg + k.kg_above(from), z.min(level));
                }
            }
            if kg > 0.0 {
                high.push((self.sliding(i, s, z, kg, leg, d), z));
            }
        }
        high.retain(|(m, _)| m.need > EPS);
        open(Kinds::Upper, d, high);

        // Rows held by straps do not push the others, the rest leans on the wall: every row
        // is held by one of the two.
        let t = self.demand(leg, dir, true);
        let tilt = |i: usize, s: &Section, r: &Risk| self.tilting(i, s, r, t.acc, self.ft, t.transfer);
        let mut loose = Vec::new();
        for (&(i, s), lean) in sections.iter().zip(&lean) {
            let r = self.risk(s, false, t.acc, |t| (lean[t.span] as f64) < t.d);
            if by == By::None || r.kg > 0.0 {
                loose.push((tilt(i, s, &r), r.z));
            }
        }
        open(Kinds::Tilt, t, loose);
        if tiers.push(None, 1.0) > EPS {
            let (by, wall) = self.block(shape, chain, tiers.z, least(false), d.acc, false);
            out.push(Check { by, wall, ..tiers });
        }
        if by != By::None {
            let all: Vec<Risk> = sections.iter().map(|(_, s)| self.risk(s, false, t.acc, |_| true)).collect();
            let members = sections.iter().zip(&all).map(|(&(i, s), r)| tilt(i, s, r)).collect();
            let (by, wall) = self.block(shape, chain, 0, 0.0, t.acc, true);
            out.push(Check { members, by, wall, z: all.iter().map(|r| r.z).max().unwrap_or(0), ..self.check(Kinds::Tilt, dir, leg, t) });
        }
    }

    // -------------------------------------------------------------- straps

    pub fn state(&self, after: u32, left: &[u32], shape: &Shape) -> State {
        let sections = &shape.sections;
        let n = sections.len();
        let walls: Vec<Vec<Wall>> = sections.iter().map(|s| s.spans.iter().map(|k| self.side(k)).collect()).collect();
        let (fronts, rears) = (self.chains(shape, Dir::Front), self.chains(shape, Dir::Rear));
        let mut checks = Vec::new();
        for &leg in &self.legs {
            for (i, s) in sections.iter().enumerate() {
                self.side_checks(i, s, &walls[i], leg, &mut checks);
            }
            for (dir, chains) in [(Dir::Front, &fronts), (Dir::Rear, &rears)] {
                for c in chains {
                    self.long_checks(shape, dir, c, leg, &mut checks);
                }
            }
        }
        for c in &mut checks {
            c.need = c.push(None, 1.0);
            c.count = fewest(&[&*c], sections).iter().sum();
        }

        // Rules that ask for a number of straps whatever the forces are.
        let rows: Vec<u32> = sections.iter().map(|s| self.rows(s)).collect();
        let held =
            |chains: &[Chain], i: usize| chains[0].sections.contains(&i) && (chains[0].wall.why == Why::Holds || chains[0].bar > 0.0);
        let enclosed = |i: usize| {
            let snug = self.rules == RuleSet::Ctu
                || (self.least_mu(&sections[i], true, self.legs[0]) >= SNUG_MU
                    && (self.o.fill_side || sections[i].spans.iter().all(|k| k.free <= SNUG)));
            snug && held(&fronts, i) && held(&rears, i) && walls[i].iter().all(|w| w.why == Why::Holds)
        };
        let open: Vec<usize> = (0..n).filter(|&i| !enclosed(i)).collect();
        let sideways = |i: usize| checks.iter().any(|c| c.dir == Dir::Side && c.count > 0 && c.members[0].section == i as u32);
        let tail = |i: usize| rears[0].wall.stands() && rears[0].sections.contains(&i);
        let alone: Vec<&Chain> = fronts.iter().filter(|c| !c.wall.stands() && !c.sections.iter().any(|&i| tail(i))).collect();
        let kg: f64 = open.iter().map(|&i| sections[i].kg).sum();
        let mut rules: Vec<(Reason, Check)> = Vec::new();
        let mut ask = |reason, among: &[usize], least: u32| rules.push((reason, self.rule(among, least)));
        open.iter().filter(|&&i| sideways(i)).for_each(|&i| ask(Reason::Spread, &[i], if rows[i] > 1 { rows[i] / 2 + 1 } else { 1 }));
        ask(Reason::Least, &open, whole(kg / 4_000.0));
        alone.iter().for_each(|c| ask(Reason::Pair, &c.sections, 2));

        let all: Vec<(Reason, &Check)> = checks.iter().map(|c| (c.reason(), c)).chain(rules.iter().map(|(r, c)| (*r, c))).collect();
        let every: Vec<&Check> = all.iter().map(|a| a.1).collect();
        let plan = fewest(&every, sections);
        let count: u32 = plan.iter().sum();
        // Straps every reason would ask for by itself, and the one that decides.
        let counts: Vec<(Reason, u32)> = REASONS
            .iter()
            .map(|&r| (r, fewest(&all.iter().filter(|a| a.0 == r).map(|a| a.1).collect::<Vec<_>>(), sections).iter().sum()))
            .collect();
        let deciding = counts.iter().rev().max_by_key(|(_, c)| *c).filter(|(_, c)| *c > 0).map_or(Reason::None, |(r, _)| *r);
        // What fails in a section with one strap less.
        let binding = |i: usize| {
            let mut less = plan.clone();
            less[i] = less[i].checked_sub(1)?;
            all.iter().find(|(_, c)| c.short(&less)).map(|(r, _)| *r)
        };
        let by: Vec<Reason> = (0..n).map(|i| binding(i).unwrap_or(Reason::None)).collect();

        for c in &mut checks {
            c.hold = c.members.iter().map(|m| plan[m.section as usize] as f64 * m.grip).sum();
        }
        let infos: Vec<SectionInfo> =
            (0..n).map(|i| self.info(&sections[i], &walls[i], rows[i], plan[i], by[i], !open.contains(&i))).collect();
        let width = shape.hold[1];
        let mut straps = Vec::new();
        for (i, s) in sections.iter().enumerate() {
            for x in s.seats(plan[i], width) {
                if let Some(row) = s.rows.iter().find(|r| r.from <= x && x <= r.to) {
                    let path = row.outline(x, width);
                    straps.push(Strap { x, section: i as u32, alpha: angle_at(&path, 0), path });
                }
            }
        }
        let loops = fronts.iter().filter(|c| c.loops > 0).map(|c| self.around(&sections[c.sections[0]], c)).collect();
        State {
            after,
            groups: left.to_vec(),
            kg: shape.kg,
            count,
            by: deciding,
            counts,
            bearable: infos.iter().all(|s| s.bear.is_none_or(|b| s.count <= b)),
            enclosed: open.is_empty(),
            front: fronts[0].wall,
            rear: rears[0].wall,
            tension: self.tension(&checks, &plan),
            bar: self.bar(shape, &rears[0]),
            loops,
            cross: alone.iter().filter_map(|c| self.cross(c, sections)).collect(),
            notes: self.notes(shape, &infos, &straps),
            sections: infos,
            checks: worst(checks),
            straps,
        }
    }

    /// A number of straps as a requirement like the others: each of them counts one.
    fn rule(&self, among: &[usize], least: u32) -> Check {
        let one = |&i: &usize| Member { section: i as u32, kg: 0.0, mu: 0.0, alpha: 0.0, slender: 0.0, rows: 1, need: 0.0, grip: 1.0 };
        let mut c = self.check(Kinds::Slide, Dir::Side, Leg::Road, self.demand(Leg::Road, Dir::Side, false));
        c.members = among.iter().map(one).collect();
        if let Some(m) = c.members.last_mut() {
            m.need = least as f64;
        }
        c
    }

    /// Rows of unit loads along the vehicle. Loose cartons stand as one block.
    fn rows(&self, s: &Section) -> u32 {
        s.rows.iter().filter(|r| r.parts.iter().any(|p| p.g.pos[2] == 0 && self.items[p.item].kind != Kind::Carton)).count() as u32
    }

    fn around(&self, s: &Section, c: &Chain) -> Loop {
        let (d, k) = (self.loops(s, c.loops), &s.spans[0]);
        let edge = |p: Option<i32>, or: i32| p.unwrap_or(or);
        let front = || k.parts.iter().map(|(p, _)| p).filter(|p| p.top() >= k.back);
        let (left, right) = (edge(front().map(|p| p.g.pos[1]).min(), 0), edge(front().map(|p| p.right()).max(), self.v.inner[1]));
        let back = (s.from + k.back).min(self.v.inner[0]);
        Loop {
            n: c.loops,
            section: c.sections[0] as u32,
            alpha: d.alpha,
            beta: d.beta,
            lc: d.lc * 100.0,
            f_mu: self.moving_mu(),
            path: vec![[back, -1, 0], [s.from, left, k.back], [s.from, right, k.back], [back, self.v.inner[1] + 1, 0]],
        }
    }

    /// Four diagonal lashings instead of straps over a unit that stands free, the capacity
    /// each of them needs in the worst direction (Eq. 22; tilting with the lashing point
    /// above the tilting edge, the worst place).
    fn cross(&self, c: &Chain, sections: &[Section]) -> Option<Cross> {
        let [i] = c.sections[..] else { return None };
        let s = &sections[i];
        if s.towers.len() > 2 || s.parts().any(|p| self.items[p.item].kind == Kind::Carton) {
            return None;
        }
        let (alpha, beta, t) = (45.0, 45.0, s.kg / 1_000.0);
        let one = Direct { n: 2.0, lc: 1.0, alpha, beta };
        let mut worst: Option<Cross> = None;
        for &leg in &self.legs {
            for dir in [Dir::Front, Dir::Side, Dir::Rear] {
                let mu = self.least_mu(s, true, leg);
                let slide = self.demand(leg, dir, false).acc;
                let risk = self.demand(leg, dir, true).acc;
                let twice = dir == Dir::Side && self.rules == RuleSet::En && leg == Leg::Road;
                let acc = if twice { Acc { c: SIDE_TILT_SECOND, ..risk } } else { risk };
                let slender = self.risk(s, dir == Dir::Side, risk, |_| true).slender;
                let sliding = if slip(mu, slide) > EPS { diagonal_force(t, mu, self.moving_mu(), alpha, beta, slide) } else { 0.0 };
                let tilting = direct_tilting_mass(one, slender, risk, acc).map_or(0.0, |m| t / m);
                let lc = sliding.max(tilting) * 100.0;
                if worst.as_ref().is_none_or(|w| lc > w.lc) {
                    let a = if tilting > sliding { acc } else { slide };
                    worst = Some(Cross {
                        section: i as u32,
                        kg: s.kg,
                        dir,
                        leg,
                        tilts: tilting > sliding,
                        c: a.c,
                        cz: a.cz,
                        mu,
                        slender,
                        alpha,
                        beta,
                        lashings: 4,
                        lc,
                        f_mu: self.moving_mu(),
                    });
                }
            }
        }
        let pairs = self.pairs();
        let mut worst = worst.filter(|w| w.lc > 0.0)?;
        // No lashing holds more than the point it hangs on. The forces of two at each corner
        // add up (EN 12195-1), and each of them needs a point of its own, four on each side.
        if worst.lc > 2.0 * self.point || (worst.lc > self.point && pairs < 4) {
            worst.lashings = 0;
        } else if worst.lc > self.point {
            (worst.lashings, worst.lc) = (8, worst.lc / 2.0);
        }
        Some(worst)
    }

    /// Force that bars, a net or timber behind the last goods have to take when no strap
    /// holds these goods to the rear, daN, rounded up to 50.
    fn bar(&self, shape: &Shape, last: &Chain) -> f64 {
        let braced = Chain { sections: last.sections.clone(), bar: f64::MAX, ..*last };
        let mut checks = Vec::new();
        self.legs.iter().for_each(|&leg| self.long_checks(shape, Dir::Rear, &braced, leg, &mut checks));
        let push = checks.iter().filter(|c| c.by == By::Bar).map(|c| (c.kind, c.push(None, 1.0)));
        let need = push.filter(|&(kind, push)| kind != Kinds::Slide || push > last.wall.force).map(|p| p.1).fold(0.0, f64::max);
        (need * 2.0 - EPS).ceil().max(0.0) * 50.0
    }

    /// Lowest tension with which the planned straps still satisfy every check, daN.
    fn tension(&self, checks: &[Check], plan: &[u32]) -> f64 {
        let (mut lo, mut hi) = (0.0, 1.0);
        for _ in 0..12 {
            let mid = (lo + hi) / 2.0;
            let holds = checks.iter().all(|c| c.push(Some(plan), if c.second { 1.0 } else { mid }) <= c.wall + EPS);
            if holds { hi = mid } else { lo = mid }
        }
        let ft = self.ft * 100.0;
        ((hi * ft / 5.0 - EPS).ceil() * 5.0).max(0.1 * self.o.lc).min(ft)
    }

    // -------------------------------------------------------------- answer

    fn info(&self, s: &Section, walls: &[Wall], rows: u32, count: u32, by: Reason, enclosed: bool) -> SectionInfo {
        let alpha = angle(s, 0);
        let mut items: Vec<u32> = s.parts().map(|p| p.item as u32).collect();
        items.sort_unstable();
        items.dedup();
        // The wall as it is along most of the section.
        let along = |why: Why| s.spans.iter().zip(walls).filter(|(_, w)| w.why == why).map(|(k, _)| k.len()).sum::<i32>();
        let most = walls.iter().max_by_key(|w| along(w.why)).unwrap();
        let side = Wall {
            force: walls.iter().map(|w| w.force).sum(),
            width: s.len() as f64 / self.v.inner[0] as f64,
            gap: s.spans.iter().map(|k| k.free).max().unwrap_or(0),
            ..*most
        };
        let (bear, profile) = self.pressure(s, alpha);
        // Edge profiles also carry the pressure of a strap to the rows between two straps, of
        // cartons too: nothing else holds those rows.
        let spread = if count > 0 && (count as usize) < s.rows.len() { s.len() / count as i32 } else { 0 };
        SectionInfo {
            from: s.from,
            to: s.to,
            kg: s.kg,
            top: s.top,
            rows,
            items,
            side,
            enclosed,
            mu: self.legs.iter().map(|&l| self.least_mu(s, true, l)).fold(1.0, f64::min),
            alpha,
            count,
            by,
            bear,
            profile: if count > 0 { profile.max(spread) } else { 0 },
        }
    }

    /// Straps the cartons under the upper edges bear, and the length of the edge profile that
    /// spreads one strap over enough of them. Other goods set no limit.
    fn pressure(&self, s: &Section, alpha: f64) -> (Option<u32>, i32) {
        // What a strap presses on each upper edge, in kg.
        let press = self.ft * 1_000.0 / G * alpha.to_radians().sin();
        let mut bear = Some([0.0; 2]);
        let mut profile = 0;
        for k in &s.spans {
            let corner = |at: Option<&[i32; 2]>, right: bool| {
                let at = at?;
                k.parts.iter().find(|(p, _)| p.top() == at[1] && if right { p.right() } else { p.g.pos[1] } == at[0])
            };
            let ends = [corner(k.path.get(1), false), corner(k.path.len().checked_sub(2).and_then(|i| k.path.get(i)), true)];
            for (e, end) in ends.into_iter().enumerate() {
                let limit = end.and_then(|(p, share)| {
                    self.items[p.item].top_load.filter(|_| self.items[p.item].kind == Kind::Carton).map(|most| (most, p, share))
                });
                let Some((most, p, share)) = limit else {
                    bear = None;
                    continue;
                };
                if let Some(b) = &mut bear {
                    b[e] += most * p.g.n[0] as f64 * share;
                }
                if most < press {
                    profile = profile.max((press / most.max(1.0)).ceil().min(100.0) as i32 * p.g.unit[0]);
                }
            }
        }
        (bear.map(|b| (b[0].min(b[1]) / press.max(1.0)) as u32), profile)
    }

    fn notes(&self, shape: &Shape, infos: &[SectionInfo], straps: &[Strap]) -> Vec<Note> {
        let mut out = Vec::new();
        let which = |f: &dyn Fn(usize, &SectionInfo) -> bool| -> Vec<u32> {
            infos.iter().enumerate().filter(|(i, s)| f(*i, s)).map(|(i, _)| i as u32).collect()
        };
        let mut note = |code, value: f64, sections: Vec<u32>| {
            if !sections.is_empty() {
                out.push(Note { code, sections, value, need: 0 });
            }
        };
        let all = |on: bool| which(&|_, _| on);
        let has = |i: usize, kind: Kind| shape.sections[i].parts().any(|p| self.items[p.item].kind == kind);
        let flat = |i: usize| straps.iter().any(|k| k.section == i as u32 && k.alpha < FLAT);
        note(NoteCode::Flat, straps.iter().map(|k| k.alpha).fold(90.0, f64::min), which(&|i, _| flat(i)));
        let crush = which(&|_, s| s.bear.is_some_and(|b| b < s.count));
        note(NoteCode::Crush, crush.iter().map(|&i| infos[i as usize].bear.unwrap()).sum::<u32>() as f64, crush);
        note(NoteCode::Soft, 0.0, which(&|i, s| s.count > 0 && has(i, Kind::Carton)));
        if self.rules == RuleSet::En && self.legs.contains(&Leg::Road) {
            let slender = |i: usize| shape.sections[i].towers.iter().map(|t| t.d / t.by.max(1.0)).fold(0.0, f64::max);
            let at = |i: usize, c: f64| topple(slender(i), Acc { c, cz: 1.0 }) > EPS;
            note(NoteCode::NearTilt, 0.0, which(&|i, s| s.side.force <= 0.0 && !at(i, 0.5) && at(i, SIDE_TILT_SECOND)));
        }
        note(
            NoteCode::Assumed,
            self.rules.unknown_mu(self.v.body.mu),
            which(&|i, _| shape.sections[i].parts().any(|p| p.g.pos[2] == 0 && !self.mu[p.item].2)),
        );
        let hollow: i32 = shape.sections.iter().flat_map(|s| &s.rows).map(|r| r.hollow).sum();
        note(NoteCode::Hollow, hollow as f64, all(hollow > VOID));
        let pairs = self.pairs();
        note(NoteCode::Points, pairs as f64, all(straps.len() > pairs as usize));
        note(NoteCode::Tension, self.o.lc / 2.0, all(self.o.stf > self.o.lc / 2.0));
        let points = if self.frame { Points::Frame } else { Points::Every(shape.hold[0] as f64 / pairs as f64) };
        if straps.len() <= pairs as usize
            && let Some((sections, need, have)) = beside(&stretches(shape, infos), points)
        {
            out.push(Note { code: NoteCode::Beside, sections, value: have.min(pairs) as f64, need });
        }
        out
    }
}

/// How the lashing points lie along the sides.
#[derive(Clone, Copy)]
enum Points {
    /// A pair this many millimetres apart, as the rings of EN 12640.
    Every(f64),
    /// Holes everywhere, but no more than [`FRAME_PER_METRE`] of them used in a metre.
    Frame,
}

/// A row of the load and the part of its section's straps that goes over it: by weight, as
/// friction asks for them. A short heavy piece takes most of the straps of a section it shares
/// with a long light one, and the points beside the whole section are not all beside it.
struct Stretch {
    from: i32,
    to: i32,
    straps: f64,
    section: u32,
}

fn stretches(shape: &Shape, infos: &[SectionInfo]) -> Vec<Stretch> {
    let both = shape.sections.iter().zip(infos).enumerate();
    both.flat_map(|(i, (s, info))| {
        let per_kg = info.count as f64 / s.rows.iter().map(|r| r.kg).sum::<f64>().max(EPS);
        s.rows.iter().map(move |r| Stretch { from: r.from, to: r.to, straps: r.kg * per_kg, section: i as u32 })
    })
    .collect()
}

/// A strap over the top runs down to a point beside it. With rings it may lie at most half a
/// spacing before or behind: farther out it slants and walks along the goods when it is
/// tightened. One strap to a pair of points, so a run of rows `d` long has at most
/// `d / spacing + 2` pairs, whole ones, wherever the points happen to be. A side frame has a hole
/// wherever one is wanted, but takes only so many straps a metre. The sections of the run that
/// misses its number by most, the straps that go over it and that number; in one pass, as a load
/// of thin goods has many rows.
fn beside(rows: &[Stretch], points: Points) -> Option<(Vec<u32>, u32, u32)> {
    // A run is too full when `straps * spacing - length` is over `margin`, and, beside a frame,
    // only with more straps than a short piece takes.
    let (spacing, margin, few) = match points {
        Points::Every(s) => (s, 2.0 * s + EPS, 0.0),
        Points::Frame => (1_000.0 / FRAME_PER_METRE, EPS, FRAME_PER_METRE + 1e-6),
    };
    let mut before = Vec::with_capacity(rows.len() + 1);
    before.push(0.0);
    for r in rows {
        before.push(before[before.len() - 1] + r.straps);
    }
    let (mut low, mut start, mut next) = (f64::MAX, 0, 0);
    let (mut most, mut run) = (margin, None);
    for (j, r) in rows.iter().enumerate() {
        // Where a run may begin: far enough back for it to hold `few` straps.
        while next <= j && before[next] + few <= before[j + 1] {
            let at = before[next] * spacing - rows[next].from as f64;
            if at < low {
                (low, start) = (at, next);
            }
            next += 1;
        }
        if low == f64::MAX {
            continue;
        }
        let over = before[j + 1] * spacing - r.to as f64 - low;
        if over > most {
            (most, run) = (over, Some((start, j)));
        }
    }
    let (i, j) = run?;
    let length = (rows[j].to - rows[i].from) as f64;
    let have = match points {
        Points::Every(s) => (length / s).floor() as u32 + 2,
        Points::Frame => frame_straps(length),
    };
    let mut sections: Vec<u32> = rows[i..=j].iter().filter(|r| r.straps > 0.0).map(|r| r.section).collect();
    sections.dedup();
    Some((sections, (before[j + 1] - before[i] - 1e-6).ceil() as u32, have))
}

/// Part of a wall that lies above the height `z`.
fn above(height: i32, z: i32) -> f64 {
    if height > z { (height - z) as f64 / height as f64 } else { 0.0 }
}

/// Angle of straps spread over a section where they cross the height `z`: the mean of its
/// sine, which is what the equations use.
fn angle(s: &Section, z: i32) -> f64 {
    let (mut sum, mut len) = (0.0, 0.0);
    for k in s.spans.iter().filter(|k| k.top > z) {
        sum += k.len() as f64 * angle_at(&k.path, z).to_radians().sin();
        len += k.len() as f64;
    }
    if len > 0.0 { (sum / len).min(1.0).asin().to_degrees() } else { 90.0 }
}

/// Fewest straps for a set of checks: first what a section needs by itself, then what
/// sections need together, and at last the straps that turn out to be spare are taken away.
fn fewest(checks: &[&Check], sections: &[Section]) -> Vec<u32> {
    let mut plan = vec![0; sections.len()];
    let mut order = checks.to_vec();
    order.sort_by_key(|c| c.members.len());
    for c in order {
        if let [m] = c.members[..] {
            let i = m.section as usize;
            let room = MANY.saturating_sub(plan.iter().sum::<u32>()) + plan[i];
            let n = if m.grip > EPS { whole((m.need - c.wall - EPS) / m.grip) } else { 0 };
            plan[i] = plan[i].max(n.min(room));
            continue;
        }
        while c.short(&plan) && plan.iter().sum::<u32>() < MANY {
            // Where one more strap helps the most, and among equals where the weight is.
            let gain = |m: &Member| {
                let mut more = plan.clone();
                more[m.section as usize] += 1;
                -c.push(Some(&more), 1.0)
            };
            let tries: Vec<(usize, f64)> = c.members.iter().map(|m| (m.section as usize, gain(m))).collect();
            let best = tries.iter().map(|t| t.1).fold(f64::MIN, f64::max);
            if best <= -c.push(Some(&plan), 1.0) + EPS {
                break;
            }
            let load = |i: usize| sections[i].kg / (plan[i] + 1) as f64;
            let among = tries.iter().filter(|t| t.1 > best - EPS).map(|t| t.0);
            let i = among.max_by(|&a, &b| load(a).total_cmp(&load(b)).then(b.cmp(&a))).unwrap();
            plan[i] += 1;
        }
    }
    for i in 0..plan.len() {
        while plan[i] > 0 {
            plan[i] -= 1;
            if checks.iter().any(|c| c.short(&plan)) {
                plan[i] += 1;
                break;
            }
        }
    }
    plan
}

/// The leg of the journey that asks for the most, for every check.
fn worst(checks: Vec<Check>) -> Vec<Check> {
    let mut out: Vec<Check> = Vec::new();
    for c in checks {
        let same = |o: &Check| {
            (o.kind, o.dir, o.by == By::None) == (c.kind, c.dir, c.by == By::None)
                && o.members.iter().map(|m| m.section).eq(c.members.iter().map(|m| m.section))
        };
        match out.iter_mut().find(|o| same(o)) {
            Some(o) if (c.straps(), c.need) > (o.straps(), o.need) => *o = c,
            Some(_) => {}
            None => out.push(c),
        }
    }
    out
}

impl Check {
    /// Force that arrives at the wall, the farthest goods first. Goods with friction to
    /// spare hold back what pushes them.
    fn push(&self, plan: Option<&[u32]>, scale: f64) -> f64 {
        let held = |m: &Member| plan.map_or(0.0, |p| p[m.section as usize] as f64 * m.grip * scale);
        self.members.iter().rev().fold(0.0, |push: f64, m| (push + m.need - held(m)).max(0.0))
    }

    /// The planned straps are not enough for it.
    pub(super) fn short(&self, plan: &[u32]) -> bool {
        self.push(Some(plan), 1.0) > self.wall + EPS
    }

    fn reason(&self) -> Reason {
        match (self.kind == Kinds::Tilt, self.dir) {
            (false, Dir::Front) => Reason::Front,
            (false, Dir::Side) => Reason::Side,
            (false, Dir::Rear) => Reason::Rear,
            (true, Dir::Front) => Reason::TiltFront,
            (true, Dir::Side) => Reason::TiltSide,
            (true, Dir::Rear) => Reason::TiltRear,
        }
    }

    /// Straps this check asks for, not rounded; compares checks with each other.
    fn straps(&self) -> f64 {
        let grip = self.members.iter().map(|m| m.grip).fold(f64::MAX, f64::min);
        (self.push(None, 1.0) - self.wall).max(0.0) / grip.max(EPS)
    }
}
