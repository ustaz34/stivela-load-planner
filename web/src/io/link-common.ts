// What both ends of a link know beforehand. FROZEN: links that are out there and codes
// printed on papers point into these lists by position. Never edit, reorder or extend them;
// a new version of the link format gets lists of its own. Whatever is missing here still
// travels, it only takes more room.

export const WORDS = 'semi container rigid van tilt box reefer carton pallet crate drum any upright fixed none TR EU TR+EU tr en de tooBig tooHeavy noRoom'.split(' ')

/** Field names, one line per kind of object. */
export const SHAPES = [
  '',
  'fleet name items stops trips left rules papers legal lang',
  'name',
  'vehicle count',
  'id name kind look inner door payload tare blocked axles body',
  'type kingpin group wheelbase fifth tareSteer tareDrive tareGroup tareKingpin maxSteer maxDrive maxGroup maxKingpin maxGross groupAxles driveAxles',
  'type front rear tareFront tareRear maxFront maxRear maxGross frontAxles rearAxles',
  'front side rear mu',
  'name size weight qty turn topLoad floorOnly stop kind color',
  'gap keepOrder useAxles support level',
  'no order date sender receiver loadingPlace deliveryPlace carrier driver plate trailerPlate seal preparedBy note',
  'fleet no blocks',
  'item qty reason',
].map(s => s.split(' ').filter(Boolean))

/** Words of many shipments. The deflater refers to them instead of spelling them out. */
export const TEXT = 'Curtainsider 13.6 m Planenauflieger 13,6 m 40’ high cube container 40’-High-Cube-Container Karton Kolisi Palet Tekstil Mobilya Gıda Makine Otomotiv Lojistik Nakliyat Dış Ticaret Ltd. Şti. San. ve Tic. A.Ş. GmbH & Co. KG İstanbul Bursa Ankara İzmir Denizli Gaziantep Mersin Rotterdam Sofya Wien München Hamburg Köln '

/** Common vehicles, the most common one last. Not a library: only the bytes matter. */
export const VEHICLES = [
  { id: 'cnt-20dc', name: '20’ konteyner', kind: 'container', inner: [5898, 2348, 2385], door: [2340, 2275], payload: 28280, tare: 2200, blocked: [], axles: { type: 'semi', kingpin: -2866, group: 5216, wheelbase: 3800, fifth: 770, tareSteer: 5369, tareDrive: 3682, tareGroup: 5788, tareKingpin: 2012, maxSteer: 8000, maxDrive: 11500, maxGroup: 24000, maxKingpin: 14000, maxGross: 40000, groupAxles: 3, driveAxles: 1 }, body: { front: 0.4, side: 0.6, rear: 0.4, mu: 0.3 } },
  { id: 'cnt-40dc', name: '40’ konteyner', kind: 'container', inner: [12025, 2348, 2385], door: [2340, 2275], payload: 26840, tare: 3640, blocked: [], axles: { type: 'semi', kingpin: 866, group: 8948, wheelbase: 3800, fifth: 770, tareSteer: 5464, tareDrive: 4058, tareGroup: 6057, tareKingpin: 2483, maxSteer: 8000, maxDrive: 11500, maxGroup: 24000, maxKingpin: 16000, maxGross: 40000, groupAxles: 3, driveAxles: 1 }, body: { front: 0.4, side: 0.6, rear: 0.4, mu: 0.3 } },
  { id: 'cnt-45hcpw', name: '45’ geniş konteyner (pallet wide)', kind: 'container', inner: [13556, 2420, 2694], door: [2416, 2585], payload: 29250, tare: 4750, blocked: [], axles: { type: 'semi', kingpin: 1110, group: 9192, wheelbase: 3800, fifth: 770, tareSteer: 5531, tareDrive: 4322, tareGroup: 7536, tareKingpin: 2814, maxSteer: 8000, maxDrive: 11500, maxGroup: 24000, maxKingpin: 14000, maxGross: 40000, groupAxles: 3, driveAxles: 1 }, body: { front: 0.4, side: 0.6, rear: 0.4, mu: 0.3 } },
  { id: 'semi-kutu-1362', name: 'Kapalı kasa TIR 13,6 m', kind: 'semi', look: 'box', inner: [13620, 2480, 2715], door: [2480, 2650], payload: 23500, tare: 7890, blocked: [], axles: { type: 'semi', kingpin: 1668, group: 9298, wheelbase: 3800, fifth: 770, tareSteer: 5393, tareDrive: 3776, tareGroup: 5760, tareKingpin: 2130, maxSteer: 8000, maxDrive: 11500, maxGroup: 24000, maxKingpin: 12000, maxGross: 40000, groupAxles: 3, driveAxles: 1 }, body: { front: 0.4, side: 0.3, rear: 0.25, mu: 0.3 } },
  { id: 'semi-frigo-1331', name: 'Frigorifik TIR 13,3 m', kind: 'semi', look: 'reefer', inner: [13310, 2460, 2630], door: null, payload: 23500, tare: 7800, blocked: [], axles: { type: 'semi', kingpin: 1595, group: 9055, wheelbase: 3800, fifth: 770, tareSteer: 5389, tareDrive: 3760, tareGroup: 5690, tareKingpin: 2110, maxSteer: 8000, maxDrive: 11500, maxGroup: 24000, maxKingpin: 12000, maxGross: 40000, groupAxles: 3, driveAxles: 1 }, body: { front: 0.4, side: 0.3, rear: 0.25, mu: 0.3 } },
  { id: 'semi-mega-136', name: 'Mega tenteli TIR 13,6 m', kind: 'semi', look: 'tilt', inner: [13610, 2480, 2950], door: null, payload: 24750, tare: 6500, blocked: [], axles: { type: 'semi', kingpin: 1668, group: 9298, wheelbase: 3800, fifth: 770, tareSteer: 5264, tareDrive: 3743, tareGroup: 4740, tareKingpin: 1760, maxSteer: 7500, maxDrive: 11500, maxGroup: 24000, maxKingpin: 12000, maxGross: 40000, groupAxles: 3, driveAxles: 1 }, body: { front: 0.4, side: 0, rear: 0.25, mu: 0.3 } },
  { id: 'cnt-40hc', name: '40’ yüksek konteyner (HC)', kind: 'container', inner: [12025, 2348, 2690], door: [2340, 2578], payload: 28610, tare: 3890, blocked: [], axles: { type: 'semi', kingpin: 866, group: 8948, wheelbase: 3800, fifth: 770, tareSteer: 5483, tareDrive: 4130, tareGroup: 6216, tareKingpin: 2574, maxSteer: 8000, maxDrive: 11500, maxGroup: 24000, maxKingpin: 16000, maxGross: 40000, groupAxles: 3, driveAxles: 1 }, body: { front: 0.4, side: 0.6, rear: 0.4, mu: 0.3 } },
  { id: 'semi-tente-136', name: 'Tenteli TIR 13,6 m', kind: 'semi', look: 'tilt', inner: [13610, 2480, 2600], door: null, payload: 24750, tare: 6610, blocked: [], axles: { type: 'semi', kingpin: 1668, group: 9298, wheelbase: 3800, fifth: 770, tareSteer: 5322, tareDrive: 3497, tareGroup: 4830, tareKingpin: 1780, maxSteer: 8000, maxDrive: 11500, maxGroup: 24000, maxKingpin: 12000, maxGross: 40000, groupAxles: 3, driveAxles: 1 }, body: { front: 0.4, side: 0, rear: 0.25, mu: 0.3 } },
]
