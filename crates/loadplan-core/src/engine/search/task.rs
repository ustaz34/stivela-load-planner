//! The problem as the search sees it, and what can be done to a partial plan: find the
//! best blocks for a space, put one there, move on to the next unloading stop, fill up
//! the rest greedily.
//!
//! A [`Task`] stays the same during the whole search. Everything that changes is part of
//! a [`State`], and memory that is only borrowed for a moment is in [`Scratch`].

use super::score::{Best, Keep, NOTHING, Pick, Power, rank};
use super::stacks::{self, Stacks};
use crate::engine::blocks::{self, Block};
use crate::engine::contact::Around;
use crate::engine::index::{Ask, Cand, Index, Later, Terms, Usable};
use crate::engine::reach;
use crate::engine::slab::Slab;
use crate::engine::space::{self, Frame, Room};
use crate::engine::{EngineInput, Fixed, Growth, Params, Support, excess};
use crate::model::Group;

/// Marks a top that does not belong to a block of this plan.
pub const FIXED: u32 = u32::MAX;

/// What putting a block down changes.
pub struct Piece {
    pub dim: [i32; 3],
    value: f64,
    weight: f32,
    press: f32,
    top: f32,
    com_x: f32,
    /// Length and width of the level area at the low corner of its top.
    lid: [i32; 2],
    /// Area on top that nothing can stand on.
    uneven: f32,
    /// What [`Block`] says about the pallets in it and on its lid.
    on_pallets: bool,
    pallet_top: i32,
    lid_pallets: bool,
    /// Its boxes, as a range in the common list.
    need: (u32, u32),
}

/// The problem, prepared for the search. Blocks go by their rank in the candidate list.
///
/// When the stacks that fit a space are worked out on the spot, the list starts out empty
/// and every stack that is picked is added to it.
pub struct Task {
    pub(super) input: EngineInput,
    pub params: Params,
    pub blocks: Vec<Block>,
    /// Position in `blocks` for every rank.
    pub order: Vec<u32>,
    index: Index,
    pub pieces: Vec<Piece>,
    need: Vec<(u16, u16)>,
    pub(super) reach: [Vec<i32>; 3],
    pub(super) frame: Frame,
    pub(super) touch: [i32; 3],
    /// The score of the contact and of the room a block leaves usable.
    pub(super) contact: Power,
    pub(super) room: Power,
    /// Least fraction of its base a box must stand on.
    pub(super) share: f32,
    /// Largest difference in height within one surface.
    pub(super) level: i32,
    /// Highest top of a pallet that stands on another.
    pub(super) door: i32,
    /// There are pallets to load, so floors have to say whether pallets may stand on them.
    pallets: bool,
    last_stage: u8,
    /// Length of the hold with the spare length behind it, as far as that can be used.
    long: i32,
    pub(super) stacks: Option<Stacks>,
}

/// A partial plan.
#[derive(Default)]
pub struct State {
    pub room: Room,
    /// Everything that is in place, with what may still be put on top.
    pub tops: Vec<Slab>,
    /// The level part of the top of each, which is what others may stand on.
    pub floors: Vec<Slab>,
    /// Rank of the block that belongs to each top.
    pub ids: Vec<u32>,
    pub(super) left: Vec<u16>,
    usable: Usable,
    /// Value of the goods loaded inside the hold proper.
    pub(super) value: f64,
    /// Value of the goods that ended up in the spare length behind it.
    pub(super) beyond: f64,
    /// The spare length is open: everything that fits the hold proper is in.
    over: bool,
    /// How far the load reaches.
    pub(super) end: i32,
    pub weight: f64,
    /// Lengthwise moment of the load, sum of weight times position.
    pub(super) moment: f64,
    pub(super) stage: u8,
    /// Only blocks without voids are used.
    strict: bool,
    /// Parts of the hold that stay shut: the room between goods of earlier stages and the front
    /// wall, and the room right below goods that stick out, which must not be filled or what
    /// goes there would carry a load it was not chosen for.
    pub(super) walls: Vec<Slab>,
    /// How many of the tops belong to earlier stages.
    walled: usize,
}

impl Clone for State {
    fn clone(&self) -> Self {
        let mut s = State::default();
        s.clone_from(self);
        s
    }
    fn clone_from(&mut self, o: &Self) {
        self.room.clone_from(&o.room);
        self.tops.clone_from(&o.tops);
        self.floors.clone_from(&o.floors);
        self.ids.clone_from(&o.ids);
        self.left.clone_from(&o.left);
        self.usable.clone_from(&o.usable);
        self.value = o.value;
        self.beyond = o.beyond;
        self.over = o.over;
        self.end = o.end;
        self.weight = o.weight;
        self.moment = o.moment;
        self.stage = o.stage;
        self.strict = o.strict;
        self.walls.clone_from(&o.walls);
        self.walled = o.walled;
    }
}

/// Memory that is reused from one call to the next.
#[derive(Default)]
pub struct Scratch {
    space: space::Scratch,
    pub(super) around: Around,
    later: Vec<Later>,
    pub(super) stacks: stacks::Scratch,
}

impl Task {
    /// Prepares the problem and the plan to start from.
    pub fn new(input: EngineInput, params: Params) -> (Self, State) {
        let full = input.support != Support::None;
        let share = if let Support::Ratio(r) = input.support { r.clamp(0.5, 1.0) } else { 1.0 };

        let mut min = [i32::MAX; 3];
        let mut lens: [Vec<i32>; 3] = Default::default();
        for it in input.items.iter().filter(|i| i.count > 0) {
            for d in &it.orients {
                if (0..3).all(|a| d[a] <= input.size[a]) {
                    for a in 0..3 {
                        min[a] = min[a].min(d[a]);
                        lens[a].push(d[a]);
                    }
                }
            }
        }
        // Nothing is thinner than the tolerance, so a surface never has goods inside it.
        let level = if full { input.level.clamp(0, (min[2] - 1).clamp(0, 200)) } else { 0 };
        if share < 1.0 {
            // The room above a top may be narrower than what is put on it.
            for m in &mut min[..2] {
                *m = (*m as f32 * share).floor() as i32;
            }
        }

        // A real load has up to hundreds of boxes of a kind. Listing every grid they could form
        // takes longer than planning the load, and a thinned list lacks just the grids that fit
        // a given gap. Loads that grow from the front wall therefore work out the stacks that
        // fit a space when the search gets there. A lone kind without weight limits keeps the
        // list, which also holds it in more than one orientation side by side.
        let kinds = input.items.iter().filter(|i| i.count > 0).count();
        let spread = kinds > 1 || !input.limits.is_empty();
        let on_the_spot = full && ((input.growth == Growth::FrontWall && spread) || share < 1.0);
        let blocks = if on_the_spot { Vec::new() } else { blocks::generate(&input, &params) };
        // Lists of blocks are made for one length, stacks can also go on behind it.
        let long = input.size[0] + if on_the_spot { input.spare_length.max(0) } else { 0 };
        let reach = [0, 1, 2].map(|a| reach::table(if a == 0 { long } else { input.size[a] }, &lens[a]));
        let touch = [0, 1, 2].map(|a| (params.touch * input.size[a] as f32) as i32);
        let near = params.near.map(|w| (w * space::WEIGHT as f32).round() as i32);
        let grounded = full || input.items.iter().any(|i| i.floor_only);
        let front = input.growth == Growth::FrontWall;
        let frame = Frame { hold: input.size, min, near, full, grounded, front, level, hanging: share < 1.0 };
        let last_stage = input.items.iter().filter(|i| i.count > 0).map(|i| i.stage).max().unwrap_or(0);

        let mut root = State {
            room: Room::new([long, input.size[1], input.size[2]], &frame),
            left: input.items.iter().map(|i| i.count as u16).collect(),
            ..State::default()
        };
        let mut scratch = space::Scratch::default();
        let blocked = input.blocked.iter().filter_map(|b| input.inside(b, long)).map(|c| Slab::of(&c, 0.0));
        let pallets = input.has_pallets();
        let on = |f: &Fixed| input.inside(&f.c, long).map(|c| Slab::of(&c, f.cap).bar(pallets && !f.pallet));
        let fixed = input.fixed.iter().filter_map(on);
        for top in blocked.chain(fixed) {
            root.tops.push(top);
            root.floors.push(top);
            root.ids.push(FIXED);
            space::remove(&mut root.room, &root.tops, &root.floors, &[], &frame, &mut scratch);
        }
        for f in &input.fixed {
            root.weight += f.weight;
            root.moment += f.weight * (f.c.a[0] + f.c.b[0]) as f64 / 2.0;
        }

        let (order, base) = rank(&blocks, &params);
        let ranked: Vec<&Block> = order.iter().map(|&i| &blocks[i as usize]).collect();
        let index = Index::new(
            &ranked,
            &base,
            &Terms {
                hold: input.size,
                touch,
                counts: &root.left,
                payload: input.max_weight - root.weight,
                weight: input.items.iter().map(|i| i.weight as f64 * i.count as f64).sum(),
                fragile: blocks.iter().any(|b| b.top.is_finite()) || input.fixed.iter().any(|f| f.cap.is_finite()),
                last_stage,
            },
        );
        let mut need = Vec::new();
        let pieces = ranked.iter().map(|b| Piece::of(b, full, &mut need)).collect();
        let stacks = on_the_spot.then(|| Stacks::new(&input, &params, long));
        let contact = Power::new(params.alpha);
        let room = Power::new(params.beta);
        let door = input.stack_height();
        let task = Self {
            door,
            pallets,
            input,
            params,
            blocks,
            order,
            index,
            pieces,
            need,
            reach,
            frame,
            touch,
            contact,
            room,
            share,
            level,
            last_stage,
            long,
            stacks,
        };
        task.refresh(&mut root);
        (task, root)
    }

    /// Takes a block that was worked out on the spot into the list. Returns its rank.
    pub(super) fn add(&mut self, b: Block) -> u32 {
        let rank = self.pieces.len() as u32;
        self.pieces.push(Piece::of(&b, true, &mut self.need));
        self.order.push(self.blocks.len() as u32);
        self.blocks.push(b);
        rank
    }

    /// The same plan to start from, for rounds that use no block with a void in it.
    pub fn strict(&self, mut root: State) -> State {
        root.strict = true;
        self.refresh(&mut root);
        root
    }

    /// The candidates of a stage that is about to begin.
    fn refresh(&self, st: &mut State) {
        // Goods of a stage are untouched when it begins.
        st.usable.clone_from(self.index.start(st.stage));
        let limit = self.weight_left(st);
        self.index.lighten(&mut st.usable, limit);
        if st.strict {
            self.index.restrict(&mut st.usable);
        }
    }

    /// Length of the hold as far as it is open at the moment.
    #[inline]
    pub(super) fn length(&self, st: &State) -> i32 {
        if st.over { self.long } else { self.input.size[0] }
    }

    /// The heaviest block that may still be loaded.
    #[inline]
    pub(super) fn weight_left(&self, st: &State) -> f32 {
        (self.input.max_weight - st.weight) as f32 * 1.000_001
    }

    /// Where a block goes inside a space: into the corner closest to a corner of the hold.
    #[inline]
    pub fn corner(&self, space: &Slab, dim: &[i32; 3]) -> [i32; 3] {
        let flip = self.frame.flips(space);
        let mut pos = [space.lo[0], space.lo[1], space.lo[2]];
        for ax in 0..3 {
            if flip[ax] {
                pos[ax] = space.hi[ax] - dim[ax];
            }
        }
        pos
    }

    /// Finds the best blocks for a space.
    ///
    /// The score is the product of the basic score of the block, the share of the space
    /// that stays usable and the share of its surface in contact. Neither share exceeds
    /// one, so the basic score, and more tightly the contact a block could have at most, bound
    /// the score before the costly part is calculated.
    pub fn scan<K: Keep>(&mut self, st: &State, sp: usize, s: &mut Scratch, keep: &mut K) {
        if self.stacks.is_some() {
            return self.scan_stacks(st, sp, s, keep);
        }
        let space = st.room.get(sp);
        let size = space.dims();
        if self.index.hopeless(&st.usable, size) {
            return;
        }
        let Scratch { around, later, .. } = s;
        let (contact, room) = (&self.contact, &self.room);
        around.look(space, &st.tops, &self.frame.hold, &self.touch, &self.frame.flips(space));
        let [l, d, h] = size;
        let inv = 1.0 / (l as f32 * d as f32 * h as f32);
        let press = space.cap() * 1.000_01;
        let touch = self.touch;
        let reach = [0, 1, 2].map(|a| &self.reach[a][..=size[a] as usize]);
        let ask = Ask { size, press, on_floor: space.lo[2] == 0, one: contact.of(self.most_contact(size)), none: contact.of(0.5) };
        let door = self.door;
        self.index.walk(&st.usable, &ask, later, |r, c: &Cand| {
            let worst = keep.worst();
            let [x, y, z] = c.dim;
            let spare = [l - x, d - y, h - z];
            if (spare[0] | spare[1] | spare[2]) < 0 {
                return worst.score;
            }
            let above = reach[2][spare[2] as usize];
            let level = (x + reach[0][spare[0] as usize]) as f32 * (y + reach[1][spare[1] as usize]) as f32;
            // No factor exceeds one, so the basic score, more tightly the room the block leaves
            // and the contact it could have at most, bound the score before the costly part.
            let used = level * (z + above) as f32;
            let used = room.of(used * inv);
            let (ax, ay, az) = (y as i64 * z as i64, x as i64 * z as i64, x as i64 * y as i64);
            let total = (2 * (ax + ay + az)) as f32;
            let most = around.most([ax, ay, az], spare, &touch) as f32 / total;
            let rank = r as u32;
            let top = Pick { score: c.base * used * contact.of(most), rank };
            let piece = &self.pieces[r];
            if !top.beats(&worst) || c.base <= 0.0 || piece.press > press || !piece.stands_at(space, door) {
                return worst.score;
            }
            let used = if piece.uneven > 0.0 && above > 0 {
                room.of(((level - piece.uneven) * (z + above) as f32 + piece.uneven * z as f32) * inv)
            } else {
                used
            };
            let share = around.area(c.dim, spare, &touch) as f32 / total;
            let pick = Pick { score: c.base * used * contact.of(share), rank };
            if pick.beats(&worst) {
                keep.put(pick);
            }
            keep.worst().score
        });
    }

    /// The largest share of its surface that a block can have in contact when it reaches
    /// at most one far side of a space.
    #[inline]
    fn most_contact(&self, size: [i32; 3]) -> f32 {
        let side = |a: usize, b: usize, c: usize| {
            // Such a block is at least this long, which bounds the share of its end face.
            let long = (size[a] - self.touch[a]).max(0) as f32;
            1.0 / (1.0 + long / size[b] as f32 + long / size[c] as f32)
        };
        let share = side(0, 1, 2).max(side(1, 0, 2)).max(side(2, 0, 1));
        // The margin covers rounding.
        ((0.5 + 0.5 * share) * 1.000_01).min(1.0)
    }

    /// Puts a block into a space and brings everything that depends on it up to date.
    pub fn place(&self, st: &mut State, sp: usize, rank: u32, s: &mut Scratch) {
        let space = *st.room.get(sp);
        let b = &self.pieces[rank as usize];
        let mut pos = self.corner(&space, &b.dim);
        let mut cap = space.cap();
        let mut hollow = 0;
        if pos[2] > 0 && (self.level > 0 || self.share < 1.0) {
            let within = |a: usize| space.lo[a] <= pos[a] && pos[a] + b.dim[a] <= space.hi[a];
            let inside = within(0) && within(1);
            let share = if inside { 1.0 } else { self.share };
            hollow = if inside { 0 } else { self.level + 1 };
            cap = self.weakest(st, pos, &b.dim) * share;
            let low = [pos[0], pos[1], self.settled(st, pos, &b.dim)];
            if low[2] < pos[2] {
                // Lower down it may also touch tops that are not part of the surface.
                let other = self.weakest(st, low, &b.dim) * share;
                if b.press <= other {
                    (cap, pos) = (other, low);
                }
            }
        }
        for &(item, n) in &self.need[b.need.0 as usize..b.need.1 as usize] {
            let left = &mut st.left[item as usize];
            let had = *left;
            *left -= n;
            self.index.take(&mut st.usable, item as usize, had, *left);
        }
        if st.over {
            st.beyond += b.value;
        } else {
            st.value += b.value;
        }
        st.end = st.end.max(pos[0] + b.dim[0]);
        st.weight += b.weight as f64;
        st.moment += b.weight as f64 * (pos[0] as f64 + b.com_x as f64);
        let limit = self.weight_left(st);
        self.index.lighten(&mut st.usable, limit);
        let cap = if cap.is_finite() { b.top.min((cap - b.press).max(0.0)) } else { b.top };
        st.tops.push(Slab::at(pos, b.dim, cap));
        st.floors.push(Slab::at(pos, [b.lid[0], b.lid[1], b.dim[2]], cap).bar(self.pallets && !b.lid_pallets));
        st.ids.push(rank);
        space::remove(&mut st.room, &st.tops, &st.floors, &st.walls, &self.frame, &mut s.space);
        if hollow > 0 {
            let wall = Slab::at([pos[0], pos[1], (pos[2] - hollow).max(0)], [b.dim[0], b.dim[1], hollow.min(pos[2])], 0.0);
            st.walls.push(wall);
            space::block_off(&mut st.room, &wall, &self.frame, &mut s.space);
        }
    }

    /// The least pressure that one of the tops a block touches from above can still take.
    fn weakest(&self, st: &State, pos: [i32; 3], dim: &[i32; 3]) -> f32 {
        let touched = |t: &&Slab| t.hi[2] <= pos[2] && t.hi[2] >= pos[2] - self.level && t.under(pos, dim);
        st.floors.iter().filter(touched).fold(f32::INFINITY, |m, t| m.min(t.cap()))
    }

    /// The height at which a block comes to rest that is set down on a nearly level surface:
    /// on the highest top under it, but not so low that goods of an earlier stage are in its
    /// way to the doors.
    fn settled(&self, st: &State, pos: [i32; 3], dim: &[i32; 3]) -> i32 {
        let under = |t: &&Slab| t.hi[2] <= pos[2] && t.under(pos, dim);
        st.tops.iter().chain(&st.walls).filter(under).map(|t| t.hi[2]).max().unwrap_or(0)
    }

    /// Nothing fits into this space any more, at least not for now.
    #[inline]
    pub fn give_up(&self, st: &mut State, sp: usize) {
        if st.stage < self.last_stage || (!st.over && self.long > self.input.size[0]) {
            st.room.park(sp);
        } else {
            st.room.drop_space(sp);
        }
    }

    /// Moves on to the goods of the next stage, which are unloaded before those that are in
    /// place. These shut off the room between themselves and the front wall from here on.
    pub fn next_stage(&self, st: &mut State, s: &mut Scratch) -> bool {
        if st.stage >= self.last_stage {
            return false;
        }
        let beforehand = self.input.fixed.iter().filter(|f| f.stage == st.stage).map(|f| Slab::of(&f.c, f.cap));
        let loaded = st.tops.iter().zip(&st.ids).skip(st.walled).filter(|t| *t.1 != FIXED).map(|t| *t.0);
        let from = st.walls.len();
        // Where goods may stick out there is room under them, which the wall takes along.
        let down = self.frame.hanging || self.frame.level > 0;
        st.walls.extend(beforehand.chain(loaded).map(|mut wall| {
            wall.lo[0] = 0;
            if down {
                wall.lo[2] = 0;
            }
            wall
        }));
        st.walled = st.tops.len();
        st.stage += 1;
        st.room.wake(&self.frame);
        for wall in &st.walls[from..] {
            space::block_off(&mut st.room, wall, &self.frame, &mut s.space);
        }
        self.refresh(st);
        true
    }

    /// Fills up a partial plan, always taking the best block for the next space. What the
    /// hold proper has no room for goes into the spare length behind it.
    pub fn complete(&mut self, st: &mut State, s: &mut Scratch) {
        loop {
            self.fill_up(st, s);
            self.overflow(st, s);
            if !self.next_stage(st, s) {
                break;
            }
        }
    }

    fn fill_up(&mut self, st: &mut State, s: &mut Scratch) {
        while let Some(sp) = st.room.next() {
            let mut best = Best(NOTHING);
            self.scan(st, sp, s, &mut best);
            if best.0.rank == NOTHING.rank {
                self.give_up(st, sp);
            } else {
                self.place(st, sp, best.0.rank, s);
            }
        }
    }

    /// Loads what is left of the current stage into the spare length. Nothing is decided about
    /// these goods: they show how long a hold would take everything.
    pub fn overflow(&mut self, st: &mut State, s: &mut Scratch) {
        let left = |st: &State| st.left.iter().zip(&self.input.items).any(|(&n, it)| n > 0 && it.stage == st.stage);
        if self.long == self.input.size[0] || st.over || !left(st) {
            return;
        }
        st.over = true;
        st.room.wake(&self.frame);
        self.fill_up(st, s);
        st.over = false;
    }

    /// How far a plan is from a legal position, see [`excess`].
    pub fn excess(&self, weight: f64, moment: f64, end: i32) -> f64 {
        // Goods that were placed beforehand pin the load to its position.
        let room = if self.input.fixed.is_empty() { self.input.size[0] + self.input.spare_length - end } else { 0 };
        excess(&self.input.limits, weight, moment, room as f64)
    }

    /// Plans that no lengthwise shift can make legal for the axles are marked down in
    /// proportion to how far they miss. `end` is where the last piece ends.
    pub fn legal_worth(&self, value: f64, weight: f64, moment: f64, end: i32) -> f64 {
        if self.input.limits.is_empty() {
            return value;
        }
        value * (1.0 - (2.0 * self.excess(weight, moment, end)).min(0.9))
    }

    /// Value of a finished plan.
    pub fn worth(&self, st: &State) -> f64 {
        self.legal_worth(st.value, st.weight, st.moment, st.end)
    }

    /// Writes out the plan as stacks of equal boxes, those of blocks that end at `length` or
    /// before it and do not stand on any that goes further.
    pub fn write_out(&self, st: &State, length: i32, out: &mut Vec<Group>) {
        out.clear();
        let mut beyond: Vec<Slab> = Vec::new();
        for (t, &id) in st.tops.iter().zip(&st.ids) {
            if id == FIXED {
                continue;
            }
            let pos = [t.lo[0], t.lo[1], t.lo[2]];
            let carried = |b: &Slab| b.hi[2] <= pos[2] && b.hi[2] >= pos[2] - self.level && b.under(pos, &t.dims());
            if t.hi[0] > length || beyond.iter().any(carried) {
                beyond.push(*t);
            } else {
                blocks::grids_of(&self.blocks, self.order[id as usize] as usize, pos, out);
            }
        }
    }
}

impl Piece {
    fn of(b: &Block, full: bool, need: &mut Vec<(u16, u16)>) -> Self {
        let from = need.len() as u32;
        need.extend_from_slice(&b.need);
        let area = |d: [i32; 2]| d[0] as f32 * d[1] as f32;
        Piece {
            dim: b.dim,
            value: b.value,
            weight: b.weight,
            press: b.press,
            top: b.top,
            com_x: b.com_x,
            lid: b.lid,
            uneven: if full { area([b.dim[0], b.dim[1]]) - area(b.lid) } else { 0.0 },
            on_pallets: b.on_pallets,
            pallet_top: b.pallet_top,
            lid_pallets: b.lid_pallets,
            need: (from, need.len() as u32),
        }
    }

    /// Whether the pallets in the block may be where they end up when it is put into `space`.
    #[inline]
    pub(super) fn stands_at(&self, space: &Slab, door: i32) -> bool {
        let floor = space.lo[2];
        floor == 0 || self.pallet_top == 0 || (floor + self.pallet_top <= door && !(self.on_pallets && space.barred()))
    }
}

#[cfg(test)]
mod tests {
    use super::super::score::Several;
    use super::*;
    use crate::engine::testing::{Rng, odd_load};

    /// Area of a block at `pos` that touches walls or placed goods, by the plain definition.
    ///
    /// Goods count when they are within `touch` of the space on the near side. On the far side
    /// the room left beside the block counts towards the gap.
    fn contact(task: &Task, st: &State, space: &Slab, pos: [i32; 3], dim: [i32; 3]) -> i64 {
        let near_is_low = [0, 1, 2].map(|a| pos[a] == space.lo[a]);
        let mut sum = 0;
        for a in 0..3 {
            let (u, v) = ((a + 1) % 3, (a + 2) % 3);
            let face = dim[u] as i64 * dim[v] as i64;
            for low in [true, false] {
                let slack = if low == near_is_low[a] { task.touch[a] } else { task.touch[a] - (space.size(a) - dim[a]) };
                if slack < 0 {
                    continue;
                }
                let wall = if low { space.lo[a] == 0 } else { space.hi[a] == task.input.size[a] };
                if wall {
                    sum += face;
                    continue;
                }
                let shared = |p: &Slab, k: usize| (p.hi[k].min(pos[k] + dim[k]) - p.lo[k].max(pos[k])).max(0) as i64;
                let close = |p: &&Slab| {
                    let gap = if low { space.lo[a] - p.hi[a] } else { p.lo[a] - space.hi[a] };
                    (0..=slack).contains(&gap)
                };
                let area: i64 = st.tops.iter().filter(close).map(|p| shared(p, u) * shared(p, v)).sum();
                sum += area.min(face);
            }
        }
        sum
    }

    /// What [`Task::scan`] has to find, by judging every block in full.
    fn plain_scan(task: &Task, st: &State, sp: usize, most: usize) -> Vec<(u32, u32)> {
        let space = st.room.get(sp);
        let size = space.dims();
        let limit = task.weight_left(st);
        let (_, base) = rank(&task.blocks, &task.params);
        let (contact_power, room_power) = (Power::new(task.params.alpha), Power::new(task.params.beta));
        let mut picks = Vec::new();
        for (r, &i) in task.order.iter().enumerate() {
            let b = &task.blocks[i as usize];
            let usable = b.stage == st.stage && b.weight <= limit && b.need.iter().all(|&(i, n)| n <= st.left[i as usize]);
            let fits = (0..3).all(|a| b.dim[a] <= size[a]) && b.press <= space.cap() * 1.000_01 && !(b.floor_only && space.lo[2] > 0);
            let raised = space.lo[2] > 0 && b.pallet_top > 0;
            let fits = fits && !(raised && (space.lo[2] + b.pallet_top > task.door || (b.on_pallets && space.barred())));
            if !usable || !fits || base[r] <= 0.0 {
                continue;
            }
            let rest = [0, 1, 2].map(|a| task.reach[a][(size[a] - b.dim[a]) as usize]);
            let [x, y] = [0, 1].map(|a| (b.dim[a] + rest[a]) as f32);
            let uneven = task.pieces[r].uneven;
            let used = (x * y - uneven) * (b.dim[2] + rest[2]) as f32 + uneven * b.dim[2] as f32;
            let used = used * (1.0 / (size[0] as f32 * size[1] as f32 * size[2] as f32));
            let [l, w, h] = b.dim.map(|d| d as i64);
            let surface = (2 * (l * w + l * h + w * h)) as f32;
            let touching = contact(task, st, space, task.corner(space, &b.dim), b.dim) as f32 / surface;
            picks.push(Pick { score: base[r] * room_power.of(used) * contact_power.of(touching), rank: r as u32 });
        }
        picks.sort_by(|a, b| b.score.total_cmp(&a.score).then(a.rank.cmp(&b.rank)));
        picks.iter().take(most).map(|p| (p.score.to_bits(), p.rank)).collect()
    }

    #[test]
    fn the_quick_scan_finds_what_judging_every_block_finds() {
        let mut found = 0;
        for seed in 0..300 {
            let (mut task, mut st) = Task::new(odd_load(seed), Params { max_blocks: 800, ..Params::default() });
            // Stacks worked out on the spot have no list to compare with.
            if task.stacks.is_some() {
                continue;
            }
            let mut r = Rng(seed);
            let mut s = Scratch::default();
            let mut picks = Vec::new();
            loop {
                let Some(sp) = st.room.next() else {
                    if !task.next_stage(&mut st, &mut s) {
                        break;
                    }
                    continue;
                };
                let most = r.pick(&[1, 2, 5, 30]);
                picks.clear();
                task.scan(&st, sp, &mut s, &mut Several { most, picks: &mut picks });
                let expected = plain_scan(&task, &st, sp, most);
                assert_eq!(picks.iter().map(|p| (p.score.to_bits(), p.rank)).collect::<Vec<_>>(), expected, "seed {seed}, best {most}");
                let mut best = Best(NOTHING);
                task.scan(&st, sp, &mut s, &mut best);
                assert_eq!(expected.first().map_or(u32::MAX, |p| p.1), best.0.rank, "seed {seed}");
                found += picks.len();
                // Not always the best one, so that unusual plans come up as well.
                match picks.get(r.range(0, most as i32 - 1) as usize).or(picks.first()) {
                    Some(p) => task.place(&mut st, sp, p.rank, &mut s),
                    None => task.give_up(&mut st, sp),
                }
            }
        }
        assert!(found > 4_000, "only {found} picks, the test looks at nothing");
    }
}
