#!/usr/bin/env python3
"""Writes web/src/data/vehicles.ts and pallets.ts from research/araclar.json.

The figures come from the research file, which names a source for each of them; the
names, the order and the kind of walls are chosen here.   python3 web/tools/vehicles.py
"""
import json, pathlib

root = pathlib.Path(__file__).resolve().parents[2]
data = json.loads((root / 'research/araclar.json').read_text())
by_id = {v['id']: v for v in data['vehicles']}

# Strength of the walls as a share of the payload; the standards are in research/kaynaklar.md.
TILT_L = dict(front=0.4, side=0.0, rear=0.25, mu=0.3)     # EN 12642 code L, curtains hold nothing
BOX_L = dict(front=0.4, side=0.3, rear=0.25, mu=0.3)      # EN 12642 code L, box
CONTAINER = dict(front=0.4, side=0.6, rear=0.4, mu=0.3)   # ISO 1496 as quoted by the CTU Code
SWAP = dict(front=0.4, side=0.3, rear=0.4, mu=0.3)        # EN 283
VAN = dict(front=0.0, side=0.0, rear=0.0, mu=0.3)         # no standard below 3.5 t

L = [  # id, tr, en, de, look, body
    ('semi-tente-136', 'Tenteli TIR 13,6 m', 'Curtainsider 13.6 m', 'Planenauflieger 13,6 m', 'tilt', TILT_L),
    ('semi-mega-136', 'Mega tenteli TIR 13,6 m', 'Mega curtainsider 13.6 m', 'Megatrailer 13,6 m', 'tilt', TILT_L),
    ('semi-frigo-1331', 'Frigorifik TIR 13,3 m', 'Refrigerated trailer 13.3 m', 'Kühlauflieger 13,3 m', 'reefer', BOX_L),
    ('semi-kutu-1362', 'Kapalı kasa TIR 13,6 m', 'Box trailer 13.6 m', 'Kofferauflieger 13,6 m', 'box', BOX_L),
    ('cnt-20dc', '20’ konteyner', '20’ container', '20’-Container', None, CONTAINER),
    ('cnt-40dc', '40’ konteyner', '40’ container', '40’-Container', None, CONTAINER),
    ('cnt-40hc', '40’ yüksek konteyner (HC)', '40’ high cube container', '40’-High-Cube-Container', None, CONTAINER),
    ('cnt-45hc', '45’ yüksek konteyner (HC)', '45’ high cube container', '45’-High-Cube-Container', None, CONTAINER),
    ('cnt-45hcpw', '45’ palet genişliğinde konteyner (PW)', '45’ pallet wide container', '45’-Pallet-Wide-Container', None, CONTAINER),
    ('cnt-20rf', '20’ soğutmalı konteyner', '20’ reefer container', '20’-Kühlcontainer', None, CONTAINER),
    ('cnt-40hcrf', '40’ yüksek soğutmalı konteyner', '40’ high cube reefer', '40’-High-Cube-Kühlcontainer', None, CONTAINER),
    ('swap-c745-box', 'Değiştirilebilir kasa C745', 'Swap body C745', 'Wechselbrücke C745', None, SWAP),
    ('rigid-2ax-8t5', 'Kamyon 8,5 t, 6,1 m kasa', 'Truck 8.5 t, 6.1 m body', 'Lkw 8,5 t, 6,1 m Aufbau', 'tilt', TILT_L),
    ('rigid-2ax-12t', 'Kamyon 12 t, 7,3 m kasa', 'Truck 12 t, 7.3 m body', 'Lkw 12 t, 7,3 m Aufbau', 'tilt', TILT_L),
    ('rigid-2ax-16t', 'Kamyon 16 t, 7,3 m kasa', 'Truck 16 t, 7.3 m body', 'Lkw 16 t, 7,3 m Aufbau', 'tilt', TILT_L),
    ('rigid-2ax-18t', 'Kamyon 18 t, 7,3 m kasa', 'Truck 18 t, 7.3 m body', 'Lkw 18 t, 7,3 m Aufbau', 'tilt', TILT_L),
    ('rigid-3ax-26t', 'On teker 26 t, 7,3 m kasa', 'Three-axle truck 26 t, 7.3 m', 'Dreiachser 26 t, 7,3 m', 'tilt', TILT_L),
    ('rigid-3ax-26t-uzun', 'On teker uzun 26 t, 9,5 m kasa', 'Three-axle truck 26 t, 9.5 m', 'Dreiachser 26 t, 9,5 m', 'tilt', TILT_L),
    ('rigid-4ax-32t-daf', 'Kırkayak 32 t, 8,4 m kasa', 'Four-axle truck 32 t, 8.4 m', 'Vierachser 32 t, 8,4 m', 'tilt', TILT_L),
    ('van-transit-uzun-ot-fwd', 'Ford Transit uzun, orta tavan', 'Ford Transit L3H2', 'Ford Transit L3H2', None, VAN),
    ('van-transit-jumbo-yt-rwd', 'Ford Transit Jumbo, yüksek tavan', 'Ford Transit L4H3 Jumbo', 'Ford Transit L4H3 Jumbo', None, VAN),
    ('van-ducato-l3h2', 'Fiat Ducato L3H2 (13 m³)', 'Fiat Ducato L3H2 (13 m³)', 'Fiat Ducato L3H2 (13 m³)', None, VAN),
    ('van-ducato-l4h3', 'Fiat Ducato L4H3 (17 m³)', 'Fiat Ducato L4H3 (17 m³)', 'Fiat Ducato L4H3 (17 m³)', None, VAN),
    ('van-master-l3h2', 'Renault Master L3H2 (13 m³)', 'Renault Master L3H2 (13 m³)', 'Renault Master L3H2 (13 m³)', None, VAN),
    ('van-crafter-uzun-yt-fwd', 'VW Crafter uzun, yüksek tavan', 'VW Crafter L4H3', 'VW Crafter L4H3', None, VAN),
    ('van-sprinter-uzun-rwd', 'Mercedes Sprinter uzun, yüksek tavan', 'Mercedes Sprinter long, high roof', 'Mercedes Sprinter lang, Hochdach', None, VAN),
    ('van-sprinter-ekstra-uzun-41t', 'Mercedes Sprinter ekstra uzun 4,1 t', 'Mercedes Sprinter extra long 4.1 t', 'Mercedes Sprinter extralang 4,1 t', None, VAN),
]


def js(v):
    if isinstance(v, dict):
        return '{ ' + ', '.join(f'{k}: {js(x)}' for k, x in v.items()) + ' }'
    if isinstance(v, list):
        return '[' + ', '.join(js(x) for x in v) + ']'
    if isinstance(v, str):
        return "'" + v.replace('\\', '\\\\').replace("'", "\\'") + "'"
    return 'null' if v is None else 'true' if v is True else 'false' if v is False else repr(v)


rows = []
for vid, tr, en, de, look, body in L:
    r = by_id[vid]
    p = r.get('engine_preset')
    if p is None:  # containers and swap bodies without a chassis of their own
        i, d = r['inner_mm'], r['door_mm']
        inner = [i['l'], i['w'], i['h']]
        door = [min(d['w'] or i['w'], i['w']), min(d['h'] or i['h'], i['h'])]
        p = dict(kind='container', inner=inner, door=door, payload=r['payload_kg'], tare=r['tare_kg'], blocked=[], axles={'type': 'none'})
    axles = dict(p['axles'])
    if p.get('tare_on_kingpin_kg') is not None:
        axles['tareKingpin'] = p['tare_on_kingpin_kg']
    v = dict(id=vid, kind=p['kind'])
    if look:
        v['look'] = look
    v |= dict(inner=p['inner'], door=p['door'], payload=p['payload'], tare=p['tare'], blocked=p['blocked'], axles=axles, body=body)
    # The body length of these trucks is typical, not taken from one vehicle's papers.
    assumed = p.get('confidence') == 'low' and p['kind'] == 'rigid'
    rows.append(f"  {{ names: {js(dict(tr=tr, en=en, de=de))}, {'assumed: true, ' if assumed else ''}vehicle: {js(v)} }},")

out = f"""// Made by web/tools/vehicles.py from research/araclar.json, which names the source of every
// figure. Do not edit here.
import type {{ Lang }} from '../i18n'
import type {{ Vehicle }} from '../model'

export interface LibraryEntry {{
  names: Record<Lang, string>
  /** Size of the body is a typical one, not from the papers of one vehicle. */
  assumed?: true
  vehicle: Omit<Vehicle, 'name'>
}}

export const LIBRARY: LibraryEntry[] = [
{chr(10).join(rows)}
]

export const fromLibrary = (e: LibraryEntry, lang: Lang): Vehicle => ({{ ...e.vehicle, name: e.names[lang] }})
"""
(root / 'web/src/data/vehicles.ts').write_text(out)
print(len(rows), 'vehicles')
