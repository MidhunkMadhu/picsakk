// The same logical square is used for swatches, thumbnails, the editor and exports.
const side = 1080;
export const backgrounds = [
  {id: 'white', name: 'White', group: 'Plain', color: '#ffffff'},
  {id: 'cream', name: 'Warm cream', group: 'Plain', color: '#fbf2da'},
  {id: 'sand', name: 'Sand', group: 'Plain', color: '#e8d9bc'},
  {id: 'blush', name: 'Blush', group: 'Plain', color: '#f5d6d3'},
  {id: 'marigold', name: 'Marigold', group: 'Plain', color: '#f5c357'},
  {id: 'sage', name: 'Sage', group: 'Plain', color: '#d3e2cf'},
  {id: 'sky', name: 'Sky', group: 'Plain', color: '#dcebf7'},
  {id: 'lavender', name: 'Lavender', group: 'Plain', color: '#e6def6'},
  {id: 'indigo', name: 'Indigo', group: 'Plain', color: '#26356c'},
  {id: 'charcoal', name: 'Charcoal', group: 'Plain', color: '#26292e'},
  {id: 'linen', name: 'Woven linen', group: 'Texture', color: '#e9dfcc'},
  {id: 'cotton', name: 'Cotton paper', group: 'Texture', color: '#f1efe6'},
  {id: 'dot-paper', name: 'Dot paper', group: 'Texture', color: '#eeeaf4'},
  {id: 'graph-paper', name: 'Graph paper', group: 'Texture', color: '#e7f2ef'},
  {id: 'blueprint', name: 'Blueprint', group: 'Texture', color: '#24466b'},
  {id: 'terrazzo', name: 'Fine terrazzo', group: 'Texture', color: '#eaded7'},
  {id: 'silver', name: 'Brushed silver', group: 'Shiny', color: '#aeb8c3'},
  {id: 'gold', name: 'Satin gold', group: 'Shiny', color: '#cda962'},
  {id: 'pearl', name: 'Rose pearl', group: 'Shiny', color: '#dfc7cf'},
  {id: 'opal', name: 'Iridescent opal', group: 'Shiny', color: '#cdd2e8'},
  {id: 'midnight', name: 'Midnight gloss', group: 'Shiny', color: '#293547'},
  {id: 'parchment', name: 'Aged parchment', group: 'Vintage', color: '#e1c89d'},
  {id: 'postcard', name: 'Faded postcard', group: 'Vintage', color: '#e5d7ba'},
  {id: 'newsprint', name: 'Newsprint', group: 'Vintage', color: '#ded9c8'},
  {id: 'cyanotype', name: 'Sun print', group: 'Vintage', color: '#59778b'}
];
const catalog = new Map(backgrounds.map(item => [item.id, item]));
export function findBackground(id) {
  return catalog.get(id);
}

function fill(ctx, paint) {
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, side, side);
}

// Small, transparent, seed-stable tiles keep paper grain independent of the
// output resolution. Reuse the tile across colors and canvas contexts.
const tiles = new Map();
function tileFor(name) {
  if (tiles.has(name)) return tiles.get(name);
  const tile = document.createElement('canvas');
  const size = name === 'dot-paper' ? 32 : 192;
  tile.width = tile.height = size;
  const ctx = tile.getContext('2d');
  let state = 38873;
  function noise() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }

  if (name === 'dot-paper') {
    ctx.fillStyle = 'rgba(42,40,68,.22)';
    ctx.beginPath();
    ctx.arc(16, 16, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (name === 'graph-paper' || name === 'blueprint') {
    const light = name === 'blueprint';
    ctx.lineWidth = 1.15;
    for (let n = 0; n < 6; n++) {
      const alpha = n === 0 ? 0.26 : 0.11;
      ctx.strokeStyle = light ? 'rgba(223,248,255,' + alpha + ')' : 'rgba(44,100,103,' + alpha + ')';
      const k = n * 32 + 0.5;
      ctx.beginPath();
      ctx.moveTo(k, 0); ctx.lineTo(k, size);
      ctx.moveTo(0, k); ctx.lineTo(size, k);
      ctx.stroke();
    }
  } else if (name === 'linen') {
    for (let i = 0; i < size; i += 4) {
      ctx.fillStyle = 'rgba(91,70,43,' + (0.055 + noise() * 0.06) + ')';
      ctx.fillRect(i, 0, 1.25, size);
      ctx.fillStyle = 'rgba(255,255,255,' + (0.14 + noise() * 0.1) + ')';
      ctx.fillRect(0, i, size, 1.6);
      for (let k = 0; k < size; k += 8) {
        ctx.fillStyle = 'rgba(45,34,27,' + (noise() * 0.12) + ')';
        ctx.fillRect(i + 1, k + ((i / 4) % 2) * 4, 2, 2);
      }
    }
  } else if (name === 'terrazzo') {
    const colors = ['rgba(119,78,56,.19)', 'rgba(255,255,245,.56)', 'rgba(74,114,106,.22)', 'rgba(70,67,86,.18)'];
    for (let n = 0; n < 95; n++) {
      const x = noise() * size, y = noise() * size, w = 1.4 + noise() * 5, h = 2 + noise() * 5;
      ctx.fillStyle = colors[n % colors.length];
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x + w * 0.75, y - h * 0.35);
      ctx.lineTo(x + w, y + h * 0.7); ctx.lineTo(x + w * 0.2, y + h); ctx.fill();
    }
  } else if (name === 'brushed') {
    for (let n = 0; n < 520; n++) {
      const x = noise() * size, y = noise() * size, length = 6 + noise() * 64;
      ctx.fillStyle = n % 2 ? 'rgba(255,255,255,.15)' : 'rgba(28,38,44,.075)';
      ctx.fillRect(x, y, length, 0.8);
      if (x + length > size) ctx.fillRect(x - size, y, length, 0.8);
    }
  } else if (name === 'screen') {
    ctx.fillStyle = 'rgba(50,45,33,.12)';
    for (let row = 0; row < size; row += 6)
      for (let col = 0; col < size; col += 6) ctx.fillRect(col + (row % 12 ? 3 : 0), row, 1.7, 1.7);
  } else {
    for (let n = 0; n < 1900; n++) {
      ctx.fillStyle = n % 3 ? 'rgba(70,58,40,.09)' : 'rgba(255,255,247,.35)';
      ctx.fillRect(noise() * size, noise() * size, 0.7 + noise() * 2, 0.7 + noise() * 1.4);
    }
    for (let n = 0; n < 52; n++) {
      const x = noise() * size, y = noise() * size;
      ctx.strokeStyle = 'rgba(110,95,71,.1)';
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 2, y - 1.2, x + 3 + noise() * 6, y + noise() * 3);
      ctx.stroke();
    }
  }
  tiles.set(name, tile);
  return tile;
}

function texture(ctx, name) {
  const pattern = ctx.createPattern(tileFor(name), 'repeat');
  if (pattern) fill(ctx, pattern);
}
function gradient(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [pos, color] of stops) g.addColorStop(pos, color);
  fill(ctx, g);
}
function pool(ctx, x, y, radius, rgb, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, 'rgba(' + rgb + ',' + alpha + ')');
  g.addColorStop(1, 'rgba(' + rgb + ',0)');
  fill(ctx, g);
}

function shiny(ctx, id) {
  if (id === 'pearl' || id === 'opal') {
    const opal = id === 'opal';
    pool(ctx, 70, 40, 945, opal ? '151,235,216' : '253,232,181', 0.7);
    pool(ctx, 1080, 340, 790, opal ? '196,171,234' : '211,158,181', 0.68);
    pool(ctx, 870, 1040, 870, opal ? '255,202,162' : '234,224,255', 0.56);
    gradient(ctx, 0, 0, 720, 1080, [
      [0, 'rgba(255,255,255,0)'], [0.33, 'rgba(255,255,255,.09)'],
      [0.47, 'rgba(255,255,255,.46)'], [0.56, 'rgba(255,255,255,.12)'],
      [1, 'rgba(255,255,255,0)']
    ]);
    return;
  }
  if (id === 'midnight') {
    gradient(ctx, 0, 0, 950, 1080, [
      [0, 'rgba(0,0,0,.4)'], [0.23, 'rgba(130,167,201,.18)'],
      [0.32, 'rgba(168,195,220,.32)'], [0.44, 'rgba(0,0,0,.14)'],
      [0.78, 'rgba(0,0,0,.32)'], [1, 'rgba(145,164,188,.12)']
    ]);
    return;
  }
  const warm = id === 'gold';
  const shadow = warm ? '100,53,4' : '43,54,67';
  const gleam = warm ? '255,246,199' : '250,253,255';
  gradient(ctx, 0, 0, warm ? 800 : 540, 1080, [
    [0, 'rgba(' + shadow + ',.34)'], [0.2, 'rgba(' + gleam + ',.48)'],
    [0.32, 'rgba(' + shadow + ',.16)'], [0.51, 'rgba(' + gleam + ',.58)'],
    [0.64, 'rgba(' + gleam + ',.14)'], [0.85, 'rgba(' + shadow + ',.27)'],
    [1, 'rgba(' + gleam + ',.32)']
  ]);
  texture(ctx, 'brushed');
}

function vintage(ctx, id) {
  if (id === 'cyanotype') {
    pool(ctx, 1050, 10, 880, '246,227,180', 0.45);
    pool(ctx, 120, 940, 700, '16,47,75', 0.37);
  } else {
    pool(ctx, 400, 390, 700, '255,249,221', id === 'parchment' ? 0.42 : 0.25);
    pool(ctx, -60, 1040, 560, '141,88,41', id === 'parchment' ? 0.20 : 0.11);
  }
  const edge = ctx.createRadialGradient(530, 490, 340, 530, 490, 800);
  edge.addColorStop(0, 'rgba(77,59,39,0)');
  edge.addColorStop(1, 'rgba(77,59,39,.2)');
  fill(ctx, edge);
  texture(ctx, 'paper');
  if (id === 'newsprint') texture(ctx, 'screen');
  if (id === 'postcard') {
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(116,93,66,.32)';
    ctx.strokeRect(26, 26, 1028, 1028);
    ctx.strokeRect(32, 32, 1016, 1016);
    // Faint cancellation marks in the margin of a vintage postal card.
    ctx.strokeStyle = 'rgba(137,90,68,.13)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const y = 55 + i * 7;
      ctx.beginPath(); ctx.moveTo(908, y);
      ctx.bezierCurveTo(938, y - 9, 952, y + 9, 981, y);
      ctx.bezierCurveTo(1007, y - 9, 1020, y + 9, 1043, y); ctx.stroke();
    }
  }
}

export function drawBackground(ctx, id, baseColor) {
  const preset = findBackground(id);
  ctx.save();
  try {
    ctx.beginPath(); ctx.rect(0, 0, side, side); ctx.clip();
    fill(ctx, baseColor || preset?.color || '#ffffff');
    if (preset?.group === 'Texture') texture(ctx, id === 'cotton' ? 'paper' : id);
    if (preset?.group === 'Shiny') shiny(ctx, id);
    if (preset?.group === 'Vintage') vintage(ctx, id);
  } finally {
    ctx.restore();
  }
}
