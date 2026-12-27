// Prints for the cartons: name, size, weight and handling marks, drawn once per kind of
// goods into a shared texture. The red channel holds the ink.
import * as THREE from 'three'
import type { Item } from '../model'

const W = 512
const H = 256

/** 1 when white ink reads better on this colour, 0 for dark ink. */
export function inkFor(color: string) {
  const c = new THREE.Color(color)
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 0.16 ? 1 : 0
}

export class Atlas {
  readonly canvas = document.createElement('canvas')
  readonly texture: THREE.CanvasTexture
  private key = ''

  constructor() {
    this.canvas.width = W * 4
    this.canvas.height = H * 8
    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.flipY = false
    this.texture.colorSpace = THREE.NoColorSpace
    this.texture.anisotropy = 8
    this.texture.generateMipmaps = true
    this.texture.minFilter = THREE.LinearMipmapLinearFilter
  }

  draw(items: Item[]) {
    const key = JSON.stringify(items.slice(0, 32).map(i => [i.name, i.size, i.weight, i.turn, i.topLoad]))
    if (key === this.key) return
    this.key = key
    const c = this.canvas.getContext('2d')!
    c.fillStyle = '#000'
    c.fillRect(0, 0, this.canvas.width, this.canvas.height)
    items.slice(0, 32).forEach((it, i) => this.cell(c, it, (i % 4) * W, Math.floor(i / 4) * H))
    this.texture.needsUpdate = true
  }

  private cell(c: CanvasRenderingContext2D, it: Item, x: number, y: number) {
    c.save()
    c.translate(x, y)
    c.beginPath()
    c.rect(4, 4, W - 8, H - 8)
    c.clip()
    c.fillStyle = '#fff'
    c.strokeStyle = '#fff'
    c.textBaseline = 'alphabetic'
    let px = 74
    const family = '"Sofia Sans Condensed", "Arial Narrow", sans-serif'
    c.font = `800 ${px}px ${family}`
    while (c.measureText(it.name).width > W - 40 && px > 26) c.font = `800 ${(px -= 3)}px ${family}`
    c.fillText(it.name, 18, 78)
    c.fillRect(18, 98, W - 36, 5)
    c.font = `700 42px ${family}`
    c.fillText(`${it.size.map(v => Math.round(v / 10)).join(' × ')} cm`, 18, 152)
    c.fillText(`${it.weight.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} kg`, 18, 204)
    let mx = W - 86
    if (it.turn !== 'any') { arrows(c, mx, 118); mx -= 84 }
    umbrella(c, mx, 118); mx -= 84
    if (it.topLoad === 0) glass(c, mx, 118)
    c.restore()
  }

  dispose() { this.texture.dispose() }
}

function arrows(c: CanvasRenderingContext2D, x: number, y: number) {
  for (const dx of [6, 40]) {
    c.beginPath()
    c.moveTo(x + dx + 13, y)
    c.lineTo(x + dx + 28, y + 24)
    c.lineTo(x + dx + 18, y + 24)
    c.lineTo(x + dx + 18, y + 76)
    c.lineTo(x + dx + 8, y + 76)
    c.lineTo(x + dx + 8, y + 24)
    c.lineTo(x + dx - 2, y + 24)
    c.closePath()
    c.fill()
  }
  c.fillRect(x + 2, y + 82, 68, 7)
}

function umbrella(c: CanvasRenderingContext2D, x: number, y: number) {
  c.beginPath()
  c.arc(x + 36, y + 38, 34, Math.PI, 0)
  c.closePath()
  c.fill()
  c.fillRect(x + 34, y + 36, 5, 44)
  c.lineWidth = 5
  c.beginPath()
  c.arc(x + 28, y + 78, 8.5, 0, Math.PI)
  c.stroke()
  for (const [dx, dy] of [[4, 2], [36, -8], [66, 2]]) c.fillRect(x + dx, y + dy - 6, 4, 9)
}

function glass(c: CanvasRenderingContext2D, x: number, y: number) {
  c.beginPath()
  c.moveTo(x + 12, y)
  c.lineTo(x + 60, y)
  c.quadraticCurveTo(x + 60, y + 42, x + 39, y + 48)
  c.lineTo(x + 39, y + 78)
  c.lineTo(x + 56, y + 88)
  c.lineTo(x + 16, y + 88)
  c.lineTo(x + 33, y + 78)
  c.lineTo(x + 33, y + 48)
  c.quadraticCurveTo(x + 12, y + 42, x + 12, y)
  c.fill()
}
