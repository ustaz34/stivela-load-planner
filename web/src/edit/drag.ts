// Dragging a block on the stage. The block follows the pointer at the height at which it
// was taken, lines up with walls and neighbours, and is let down when it is released.
import * as THREE from 'three'
import type { Group, Vec3 } from '../model'
import { extent } from '../model'
import { Frame } from '../scene/frame'
import type { Stage } from '../scene/stage'
import { boxOf, settle, type Place, type Room } from './blocks'

export interface DragHost {
  /** Blocks in the vehicle and the room around them, or null while nothing may be moved. */
  blocks(): { groups: Group[]; room: Room } | null
  /** Block that a finger may drag; a mouse takes any block at once. */
  held(): number | null
  /** The block is on its way: what would happen if it were let go now. */
  over(group: number, place: Place | null): void
  drop(group: number, place: Place): void
  /** The block was only touched. */
  tap(group: number): void
}

interface Drag {
  group: number
  id: number
  from: { x: number; y: number }
  /** Where the block was taken, and the plane on which the pointer moves. */
  at: THREE.Vector3
  plane: THREE.Plane
  /** Directions the pointer can move the block in. */
  free: [boolean, boolean]
  others: ReturnType<typeof boxOf>[]
  start: Vec3
  size: Vec3
  room: Room
  place: Place | null
}

const MM = 0.001

export function dragOn(stage: Stage, host: DragHost): () => void {
  const frame = new Frame()
  stage.extras.add(frame.object)
  let drag: Drag | null = null
  // Listening above the canvas gets the first word, before the camera controls.
  const area = stage.canvas.parentElement!

  const end = (put: boolean) => {
    if (!drag) return
    const d = drag
    drag = null
    stage.controls.enabled = true
    frame.hide()
    area.style.cursor = ''
    if (put && d.place) host.drop(d.group, d.place)
    else {
      stage.cargo.shift(d.group, null)
      host.over(d.group, null)
      if (put) host.tap(d.group)
    }
    stage.touch()
  }

  const down = (e: PointerEvent) => {
    if (e.button !== 0 || e.target !== stage.canvas || drag) return
    const now = host.blocks()
    if (!now) return
    const ray = stage.ray(e.clientX, e.clientY)
    const piece = stage.cargo.pieces[stage.cargo.pick(ray)]
    if (!piece || (e.pointerType !== 'mouse' && host.held() !== piece.group)) return
    const g = now.groups[piece.group]
    if (!g) return
    const box = new THREE.Box3(new THREE.Vector3(...piece.c.map((v, k) => v - piece.d[k] / 2) as Vec3), new THREE.Vector3(...piece.c.map((v, k) => v + piece.d[k] / 2) as Vec3))
    const at = ray.intersectBox(box, new THREE.Vector3()) ?? new THREE.Vector3(...piece.c)
    // Seen from above the pointer moves over the floor; seen flat from the side or from
    // behind it can only move along the picture.
    const dir = ray.direction
    const flat = Math.abs(dir.z) < 0.17
    const alongY = Math.abs(dir.y) > Math.abs(dir.x)
    const normal = !flat ? new THREE.Vector3(0, 0, 1) : alongY ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)
    drag = {
      group: piece.group, id: e.pointerId, from: { x: e.clientX, y: e.clientY }, at,
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(normal, at), free: flat ? [alongY, !alongY] : [true, true],
      others: now.groups.filter((_, i) => i !== piece.group).map(boxOf), start: [...g.pos], size: extent(g), room: now.room, place: null,
    }
    stage.controls.enabled = false
    area.setPointerCapture(e.pointerId)
  }

  const move = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return
    if (!drag.place && Math.hypot(e.clientX - drag.from.x, e.clientY - drag.from.y) < 5) return
    const hit = stage.ray(e.clientX, e.clientY).intersectPlane(drag.plane, new THREE.Vector3())
    if (!hit) return
    const want = [0, 1].map(k => drag!.start[k] + (drag!.free[k] ? (hit.getComponent(k) - drag!.at.getComponent(k)) / MM : 0))
    // Alt switches the lining up off.
    const p = settle(drag.size, want[0], want[1], drag.others, drag.room, e.altKey ? 0 : 150)
    drag.place = p
    area.style.cursor = 'grabbing'
    stage.cargo.shift(drag.group, p.pos.map((v, k) => (v - drag!.start[k]) * MM) as Vec3)
    frame.show(p.pos.map(v => v * MM) as Vec3, drag.size.map(v => v * MM) as Vec3, !p.fault)
    host.over(drag.group, p)
    stage.touch()
  }

  const up = (e: PointerEvent) => { if (drag && e.pointerId === drag.id) end(true) }
  const lost = (e: PointerEvent) => { if (drag && e.pointerId === drag.id) end(false) }
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && drag) { e.stopPropagation(); end(false) } }
  area.addEventListener('pointerdown', down, true)
  area.addEventListener('pointermove', move)
  area.addEventListener('pointerup', up)
  area.addEventListener('pointercancel', lost)
  document.addEventListener('keydown', key, true)
  return () => {
    end(false)
    area.removeEventListener('pointerdown', down, true)
    area.removeEventListener('pointermove', move)
    area.removeEventListener('pointerup', up)
    area.removeEventListener('pointercancel', lost)
    document.removeEventListener('keydown', key, true)
    stage.extras.remove(frame.object)
    frame.dispose()
    stage.invalidate()
  }
}
