// Floor plan data: the sample plan, input clean-up, and the prompt that turns a plan image into this format.
// Coordinates are metres, origin at the plan's top-left corner, x to the right, y downward.

export const ROOM_TYPES = ['living', 'kitchen', 'dining', 'bedroom', 'bath', 'entrance', 'hall', 'balcony', 'storage', 'office', 'other'];
export const OPENING_TYPES = ['door', 'window', 'open', 'entrance'];

export const SAMPLE_PLAN = {
  name: '예시 평면 (방 2개, 약 100㎡)',
  wallHeight: 2.7,
  rooms: [
    { name: '주방', type: 'kitchen', x: 0, y: 0, w: 4.2, d: 3.6 },
    { name: '현관', type: 'entrance', x: 4.2, y: 0, w: 1.8, d: 1.8 },
    { name: '복도', type: 'hall', x: 4.2, y: 1.8, w: 1.8, d: 1.8 },
    { name: '복도', type: 'hall', x: 6.0, y: 2.2, w: 2.2, d: 1.4 },
    { name: '욕실', type: 'bath', x: 6.0, y: 0, w: 2.2, d: 2.2 },
    { name: '침실2', type: 'bedroom', x: 8.2, y: 0, w: 3.2, d: 3.6 },
    { name: '거실', type: 'living', x: 0, y: 3.6, w: 6.0, d: 4.8 },
    { name: '안방', type: 'bedroom', x: 6.0, y: 3.6, w: 5.4, d: 4.8 },
    { name: '발코니', type: 'balcony', x: 0, y: 8.4, w: 6.0, d: 1.4 },
  ],
  openings: [
    { type: 'entrance', x1: 4.6, y1: 0, x2: 5.6, y2: 0 },
    { type: 'open', x1: 4.3, y1: 1.8, x2: 5.9, y2: 1.8 },
    { type: 'open', x1: 0.6, y1: 3.6, x2: 3.6, y2: 3.6 },
    { type: 'open', x1: 4.3, y1: 3.6, x2: 5.9, y2: 3.6 },
    { type: 'door', x1: 6.6, y1: 2.2, x2: 7.4, y2: 2.2 },
    { type: 'door', x1: 8.2, y1: 2.45, x2: 8.2, y2: 3.35 },
    { type: 'door', x1: 6.3, y1: 3.6, x2: 7.2, y2: 3.6 },
    { type: 'door', x1: 1.2, y1: 8.4, x2: 4.8, y2: 8.4, head: 2.3 },
    { type: 'window', x1: 1.0, y1: 0, x2: 3.0, y2: 0, sill: 1.1 },
    { type: 'window', x1: 6.7, y1: 0, x2: 7.5, y2: 0, sill: 1.5, head: 2.1 },
    { type: 'window', x1: 9.0, y1: 0, x2: 10.8, y2: 0 },
    { type: 'window', x1: 7.4, y1: 8.4, x2: 10.2, y2: 8.4, sill: 0.6 },
    { type: 'window', x1: 0, y1: 5.0, x2: 0, y2: 7.0 },
    { type: 'window', x1: 0.5, y1: 9.8, x2: 5.5, y2: 9.8, sill: 1.0 },
  ],
};

const TYPE_WORDS = [
  ['living', /거실|living|lounge|phòng khách|khach/i],
  ['kitchen', /주방|부엌|kitchen|bếp|bep/i],
  ['dining', /식당|다이닝|dining|phòng ăn/i],
  ['bath', /욕실|화장실|샤워|bath|toilet|wc|restroom|vệ sinh|tắm/i],
  ['entrance', /현관|entrance|entry|foyer|sảnh/i],
  ['hall', /복도|홀|hall|corridor|hành lang/i],
  ['balcony', /발코니|베란다|테라스|balcony|terrace|veranda|ban công|logia/i],
  ['storage', /창고|다용도|드레스|팬트리|storage|closet|pantry|utility|kho/i],
  ['office', /서재|사무|office|study|làm việc/i],
  ['bedroom', /침실|안방|방|bed|room|phòng ngủ|ngủ/i],
];

export function guessType(name) {
  for (const [type, re] of TYPE_WORDS) if (re.test(name)) return type;
  return 'other';
}

const snap = v => Math.round(Number(v) * 20) / 20;
const r2 = v => Math.round(v * 100) / 100;
const num = (v, fallback) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : fallback);

/** Turns loose input (hand-written or from Claude) into the exact shape the builder needs. Throws with a Korean message. */
export function normalizePlan(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('평면 데이터가 비어 있습니다.');
  if (!Array.isArray(raw.rooms) || !raw.rooms.length) throw new Error('rooms 배열에 방이 하나 이상 있어야 합니다.');

  let rooms = raw.rooms.slice(0, 40).map(r => {
    const name = String(r?.name ?? '방').trim().slice(0, 30) || '방';
    return {
      name,
      type: ROOM_TYPES.includes(r?.type) ? r.type : guessType(name),
      x: snap(r?.x), y: snap(r?.y), w: snap(r?.w), d: snap(r?.d),
    };
  }).filter(r => [r.x, r.y, r.w, r.d].every(Number.isFinite) && r.w >= 0.4 && r.d >= 0.4 && r.w <= 60 && r.d <= 60);
  if (!rooms.length) throw new Error('크기를 읽을 수 있는 방이 없습니다. 각 방에 x, y, w, d(미터)를 넣어 주세요.');

  const minX = Math.min(...rooms.map(r => r.x)), minY = Math.min(...rooms.map(r => r.y));
  rooms = rooms.map(r => {
    const x = r2(r.x - minX), y = r2(r.y - minY);
    return { ...r, x, y, x2: r2(x + r.w), y2: r2(y + r.d) };
  });

  const wallHeight = Math.min(4.5, Math.max(2.2, num(raw.wallHeight, 2.7)));
  const openings = (Array.isArray(raw.openings) ? raw.openings : []).slice(0, 120).map(o => {
    const type = OPENING_TYPES.includes(o?.type) ? o.type : 'door';
    const x1 = snap(o?.x1) - minX, y1 = snap(o?.y1) - minY, x2 = snap(o?.x2) - minX, y2 = snap(o?.y2) - minY;
    if (![x1, y1, x2, y2].every(Number.isFinite)) return null;
    const horizontal = Math.abs(x2 - x1) >= Math.abs(y2 - y1);
    const a = r2(horizontal ? Math.min(x1, x2) : Math.min(y1, y2));
    const b = r2(horizontal ? Math.max(x1, x2) : Math.max(y1, y2));
    if (b - a < 0.3) return null;
    const c = r2(horizontal ? (y1 + y2) / 2 : (x1 + x2) / 2);
    const head = Math.min(wallHeight - 0.15, Math.max(1.8, num(o.head, 2.1)));
    const sill = type === 'window' ? Math.min(head - 0.3, Math.max(0, num(o.sill, 0.9))) : 0;
    return { type, o: horizontal ? 'h' : 'v', c, a, b, sill, head: type === 'open' ? wallHeight : head };
  }).filter(Boolean);

  return {
    name: String(raw.name ?? '이름 없는 평면').slice(0, 60),
    wallHeight, rooms, openings,
    width: Math.max(...rooms.map(r => r.x2)),
    depth: Math.max(...rooms.map(r => r.y2)),
  };
}

/** Compact, readable JSON: one room or opening per line. */
export function formatPlan(raw) {
  const line = o => '    ' + JSON.stringify(o).replace(/,"/g, ', "').replace(/":/g, '": ');
  return [
    '{',
    `  "name": ${JSON.stringify(raw.name ?? '')},`,
    `  "wallHeight": ${num(raw.wallHeight, 2.7)},`,
    '  "rooms": [',
    (raw.rooms ?? []).map(line).join(',\n'),
    '  ],',
    '  "openings": [',
    (raw.openings ?? []).map(line).join(',\n'),
    '  ]',
    '}',
  ].join('\n');
}

export const PLAN_PROMPT = `You are reading one architectural floor plan image. Convert it into JSON for a 3D walkthrough viewer.

Coordinate system: metres. Origin is the top-left corner of the plan's bounding box. x grows to the right, y grows downward, exactly as in the image.

Scale: use the dimension text printed on the drawing if there is any (mm values such as 3600 mean 3.6 m). If there is none, assume an interior door is 0.9 m wide and scale everything from that.

Output shape:
{
  "name": "short title of the plan",
  "wallHeight": 2.7,
  "rooms": [ {"name": "거실", "type": "living", "x": 0, "y": 3.6, "w": 6.0, "d": 4.8} ],
  "openings": [ {"type": "door", "x1": 6.3, "y1": 3.6, "x2": 7.2, "y2": 3.6} ]
}

Rules for rooms:
- Every room is an axis-aligned rectangle: x, y is its top-left corner, w its width along x, d its depth along y.
- Measure to wall centre lines, so neighbouring rooms share the exact same edge coordinate. Leave no gap for wall thickness and never overlap rooms.
- An L-shaped or irregular room becomes two or more rectangles that carry the identical name; they are joined without a wall.
- type is one of: living, kitchen, dining, bedroom, bath, entrance, hall, balcony, storage, office, other.
- Keep the room names as written on the plan. If a room has no label, name it in Korean by its apparent use.
- Round every number to 0.05.

Rules for openings:
- Each opening is a straight segment lying exactly on a room edge: x1,y1 to x2,y2, either horizontal (y1 = y2) or vertical (x1 = x2).
- type "door": a normal door. type "entrance": the main entry door on an outside wall, exactly one. type "window": a window, optional "sill" and "head" heights in metres. type "open": a wide passage with no door, such as between living room and kitchen.
- Every room must be reachable through at least one door or open passage.

Reply with only the JSON object.`;
