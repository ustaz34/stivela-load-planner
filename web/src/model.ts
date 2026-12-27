// The same documents the Rust engine reads and writes (crates/loadplan-core/src/model.rs).
// Millimetres and kilograms. x: front wall to doors, y: left to right, z: up.

export type Vec3 = [number, number, number]
export type Turn = 'any' | 'upright' | 'fixed'
export type Kind = 'carton' | 'pallet' | 'crate' | 'drum'

export interface Item {
  id: string
  name: string
  size: Vec3
  weight: number
  qty: number
  turn: Turn
  /** Heaviest load one piece can carry on top, kg. null: no limit known. */
  topLoad: number | null
  floorOnly: boolean
  /** Index into Load.stops. */
  stop: number
  kind: Kind
  /** What stands on a pallet that the program built. Only pictures and papers look at it;
   *  for the engine a pallet is one piece. */
  built?: Built
}

/** A finished pallet, seen from inside. */
export interface Built {
  /** The empty pallet. */
  pallet: { name: string; size: Vec3; weight: number }
  /** Corner of the pallet itself inside the outer size of the finished one. */
  deck: [number, number]
  /** The goods as they stood in the list, with the pieces on one pallet as quantity. */
  goods: (Item & { color: number })[]
  /** Blocks from the bottom up. `item` is an index into `goods`; positions are measured
   *  inside the outer size, so the first layer starts at the height of the deck. */
  groups: Group[]
}

export interface Stop { name: string }

export type VehicleKind = 'semi' | 'container' | 'rigid' | 'van'

export type Axles =
  | { type: 'none' }
  | {
      type: 'semi'
      kingpin: number
      group: number
      wheelbase: number
      fifth: number
      tareSteer: number
      tareDrive: number
      tareGroup: number
      maxSteer: number
      maxDrive: number
      maxGroup: number
      /** Empty trailer's share on the kingpin; only counts towards maxKingpin. */
      tareKingpin?: number
      maxKingpin?: number | null
      maxGross: number
      groupAxles?: number
      driveAxles?: number
      /** Smallest distance between neighbouring axles of the trailer; decides the legal limit. */
      groupSpacing?: number
      driveSpacing?: number
      /** Driven axles with twin tyres and air suspension, or with twin tyres and no axle above
       *  9.5 t; on four axles also two that steer. Some legal limits are higher then. */
      eased?: boolean
      /** Road leg of a container that goes on by rail or sea, as 96/53/EC article 2 defines it. */
      intermodal?: boolean
      /** Least share of the total weight on the driven axles. Set by data/legal.ts. */
      leastDrive?: number
    }
  | {
      type: 'rigid'
      front: number
      rear: number
      tareFront: number
      tareRear: number
      maxFront: number
      maxRear: number
      maxGross: number
      frontAxles?: number
      rearAxles?: number
      frontSpacing?: number
      rearSpacing?: number
      eased?: boolean
      leastDrive?: number
    }

export interface Body { front: number; side: number; rear: number; mu: number }

export interface Vehicle {
  id: string
  name: string
  kind: VehicleKind
  /** Kind of walls, for the pictures only. */
  look?: 'tilt' | 'box' | 'reefer'
  inner: Vec3
  door: [number, number] | null
  payload: number
  tare: number
  blocked: [number, number, number, number, number, number][]
  axles: Axles
  body: Body
}

export interface FleetEntry { vehicle: Vehicle; count: number | null; cost: number }

export interface Rules {
  gap: number
  keepOrder: boolean
  useAxles: boolean
  /** Least fraction of a base that must rest on something. */
  support?: number
  /** Height difference in mm that still counts as level. */
  level?: number
}

export interface Load {
  name: string
  items: Item[]
  stops: Stop[]
  fleet: FleetEntry[]
  rules: Rules
  /** Vehicles that are loaded by hand, completely or in part: the first ones of the plan. */
  loaded?: Loaded[]
}

export interface Group { item: number; pos: Vec3; unit: Vec3; n: Vec3 }

/** Blocks that stay where they are; the planner puts the other goods around them. */
export interface Loaded { fleet: number; groups: Group[] }

export type AxleGroup = 'steer' | 'drive' | 'trailer' | 'kingpin' | 'front' | 'rear' | 'gross'

export interface AxleLoad { group: AxleGroup; x: number; axles: number; empty: number; load: number; max: number }

export type Severity = 'note' | 'warning' | 'error'

export type IssueCode =
  | 'outside' | 'overlap' | 'blocked' | 'tooMany' | 'orientation' | 'door' | 'support' | 'crushed'
  | 'floor' | 'palletBase' | 'stackDoor' | 'stopOrder' | 'loadOrder' | 'weight' | 'axle' | 'axleLight' | 'sideBalance' | 'lengthBalance'

export interface Issue {
  code: IssueCode
  severity: Severity
  groups: number[]
  value: number
  limit: number
  axle?: AxleGroup
}

export interface Stats {
  pieces: number
  volume: number
  fill: number
  weight: number
  weightFill: number
  length: number
  cog: Vec3
  axles: AxleLoad[]
  issues: Issue[]
}

export interface VehiclePlan { fleet: number; groups: Group[]; stats: Stats }
export interface Leftover { item: number; qty: number; reason: 'tooBig' | 'tooHeavy' | 'noRoom' }
export interface Plan { vehicles: VehiclePlan[]; left: Leftover[] }

export const count = (g: Group) => g.n[0] * g.n[1] * g.n[2]
export const extent = (g: Group): Vec3 => [g.unit[0] * g.n[0], g.unit[1] * g.n[1], g.unit[2] * g.n[2]]

/** Visits the single pieces of a group, row by row, each row from the floor up. */
export function eachPiece(g: Group, visit: (x: number, y: number, z: number, i: number) => void) {
  let i = 0
  for (let x = 0; x < g.n[0]; x++)
    for (let z = 0; z < g.n[2]; z++)
      for (let y = 0; y < g.n[1]; y++)
        visit(g.pos[0] + x * g.unit[0], g.pos[1] + y * g.unit[1], g.pos[2] + z * g.unit[2], i++)
}
