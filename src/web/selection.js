// Axis-aligned extent of rotated frames, in slide units.
export function selectionBounds(items) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const item of items) {
    const angle = (item.rotation || 0) * Math.PI / 180;
    const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
    const dx = (item.w * c + item.h * s) / 2, dy = (item.w * s + item.h * c) / 2;
    const cx = item.x + item.w / 2, cy = item.y + item.h / 2;
    left = Math.min(left, cx - dx); right = Math.max(right, cx + dx);
    top = Math.min(top, cy - dy); bottom = Math.max(bottom, cy + dy);
  }
  return {x:left, y:top, w:right-left, h:bottom-top};
}

// Transform every frame from the same starting snapshot. A single correction
// keeps the group together at the slide edge and inside the saved-project limits.
export function transformSelection(items, before, page, pivot, {dx=0, dy=0, scale=1, degrees=0}) {
  const rad = degrees * Math.PI / 180, c = Math.cos(rad), s = Math.sin(rad);
  const minScale = Math.max(...before.map(v => Math.min(1, 24 / Math.min(v.w, v.h))));
  scale = Math.max(minScale, scale);
  const frames = before.map(v => {
    const x = (v.x + v.w/2 - pivot.x)*scale, y = (v.y + v.h/2 - pivot.y)*scale;
    const w = v.w*scale, h = v.h*scale;
    return {x:pivot.x+x*c-y*s-w/2+dx, y:pivot.y+x*s+y*c-h/2+dy, w, h,
      rotation:((((v.rotation || 0) + degrees + 180) % 360 + 360) % 360) - 180};
  });
  const minX = Math.min(...frames.map(f=>f.x)), maxX = Math.max(...frames.map(f=>f.x+f.w));
  const minY = Math.min(...frames.map(f=>f.y)), maxY = Math.max(...frames.map(f=>f.y+f.h));
  if (maxX-minX > page.w+.001 || maxY-minY > page.h+.001) return false;
  const shiftX = Math.max(-minX, Math.min(0,page.w-maxX)), shiftY = Math.max(-minY, Math.min(0,page.h-maxY));
  frames.forEach((f,i) => {
    f.x += shiftX; f.y += shiftY;
    Object.assign(items[i], f);
    const runs = before[i].runs;
    if (runs) items[i].runs = scale === 1 ? runs : runs.map(r => r.size ? {...r, size:r.size * scale} : r);
    if (items[i].type === 'text' && before[i].size) items[i].size = +(before[i].size * scale).toFixed(4);
  });
  return true;
}

export function attachGroupGestures({layer, available, keys, select, allBoxes, elements, materialize,
                                     pageSize, preview, refresh, commit, placing, onMode}) {
  const mat = layer.closest('.mat'), frame = document.getElementById('group-frame');
  const modeButton = document.getElementById('multi-select'), allButton = document.getElementById('select-objects');
  const marquee = document.createElement('div');
  marquee.className = 'selection-marquee'; marquee.hidden = true; mat.append(marquee);
  let mode = false, gesture = null, paintFrame = 0;
  function setMode(on) {
    mode = on;
    modeButton.setAttribute('aria-pressed', String(on));
    allButton.hidden = !on;
    mat.classList.toggle('selecting-objects',on);
  }
  function focus() { layer.focus({preventScroll:true}); }
  function selectAll() { select(allBoxes().map(b=>b.key)); focus(); }
  modeButton.onclick = () => {onMode(); setMode(!mode); focus();};
  allButton.onclick = selectAll;
  function toggle(key) {
    const current = keys();
    select(current.includes(key) ? current.filter(k=>k!==key) : [...current,key]);
    focus();
  }
  function point(e, start) {
    return {x:(e.clientX-start.rect.left)*start.page.w/start.rect.width,
            y:(e.clientY-start.rect.top)*start.page.h/start.rect.height};
  }
  function end(e, canceled) {
    const g = gesture;
    if (!g || g.id !== e.pointerId) return;
    if (!canceled && g.moved) move(e);
    gesture = null;
    cancelAnimationFrame(paintFrame); paintFrame=0;
    if (mat.hasPointerCapture(g.id)) mat.releasePointerCapture(g.id);
    marquee.hidden = true;
    if (g.kind === 'marquee') {
      if (!canceled) {
        const enclosed = g.moved ? allBoxes().filter(b => {
          const box = selectionBounds([b]), r = g.area;
          return box.x>=r.x && box.y>=r.y && box.x+box.w<=r.x+r.w && box.y+box.h<=r.y+r.h;
        }).map(b=>b.key) : [];
        select([...new Set([...(g.add ? g.prior : []),...enclosed])]);
      }
    } else if (g.moved) {
      if (canceled) g.items.forEach((v,i)=>Object.assign(v,g.before[i]));
      else if (g.changed) commit();
      refresh();
    } else if (!canceled && g.key !== undefined) select([g.key]);
    focus();
  }
  function move(e) {
    const g = gesture;
    if (!g || e.pointerId!==g.id) return;
    if (!g.moved && Math.hypot(e.clientX-g.clientX,e.clientY-g.clientY)<3) return;
    const p = point(e,g), dx=p.x-g.start.x, dy=p.y-g.start.y;
    if (g.kind === 'marquee') {
      const area = mat.getBoundingClientRect();
      Object.assign(marquee.style,{left:Math.min(g.clientX,e.clientX)-area.left+'px',
        top:Math.min(g.clientY,e.clientY)-area.top+'px', width:Math.abs(e.clientX-g.clientX)+'px',
        height:Math.abs(e.clientY-g.clientY)+'px'});
      marquee.hidden=false;
      g.area={x:Math.min(p.x,g.start.x),y:Math.min(p.y,g.start.y),w:Math.abs(dx),h:Math.abs(dy)};
    } else {
      if (!g.moved) {
        materialize();
        g.items=elements(); g.before=g.items.map(el=>({...el}));
        g.bounds=selectionBounds(g.before);
      }
      const b=g.bounds;
      let pivot={x:b.x+b.w/2,y:b.y+b.h/2}, changes={dx,dy};
      if (g.kind==='rotate') {
        changes={degrees:(Math.atan2(p.y-pivot.y,p.x-pivot.x)-Math.atan2(g.start.y-pivot.y,g.start.x-pivot.x))*180/Math.PI};
      } else if (g.kind!=='move') {
        const sx=g.kind.endsWith('e')?1:-1, sy=g.kind.startsWith('s')?1:-1;
        pivot={x:sx>0?b.x:b.x+b.w,y:sy>0?b.y:b.y+b.h};
        changes={scale:1+(dx*sx*b.w+dy*sy*b.h)/(b.w*b.w+b.h*b.h)};
      }
      if (transformSelection(g.items,g.before,g.page,pivot,changes)) g.changed=true;
      if (!paintFrame) paintFrame=requestAnimationFrame(()=>{paintFrame=0; preview();});
    }
    g.moved=true;
  }
  mat.addEventListener('pointerdown', e=>{
    if (!available() || placing() || !e.isPrimary || e.button!==0 || gesture) return;
    const hit=e.target.closest('.hit'), handle=e.target.closest('#group-frame [data-corner]');
    const modified=e.ctrlKey || e.metaKey || e.shiftKey;
    let key=hit && (/^\d+$/.test(hit.dataset.key)?Number(hit.dataset.key):hit.dataset.key);
    if (e.target.closest('#inline-frame')) {
      if (!mode) return;
      key=keys()[0];
    }
    const hasKey=key!=null;
    if (hasKey && (mode || modified) && !handle) {
      e.preventDefault(); e.stopPropagation(); toggle(key); return;
    }
    if (!handle && hasKey && !(keys().length>1 && keys().includes(key))) return;
    if (!handle && !hasKey && e.pointerType==='touch' && !mode && !modified) return;
    e.preventDefault(); e.stopPropagation(); focus();
    gesture={kind:handle?.dataset.corner || (hasKey?'move':'marquee'), key:hasKey?key:undefined,
      id:e.pointerId, page:pageSize(),rect:layer.getBoundingClientRect(),clientX:e.clientX,clientY:e.clientY,
      prior:keys(),add:modified,moved:false};
    gesture.start=point(e,gesture);
    mat.setPointerCapture(e.pointerId);
  },true);
  mat.addEventListener('pointermove',move);
  mat.addEventListener('pointerup',e=>end(e,false));
  mat.addEventListener('pointercancel',e=>end(e,true));
  mat.addEventListener('lostpointercapture',e=>end(e,true));
  layer.addEventListener('click',e=>{
    if (!available() || e.detail!==0 || !(mode||e.metaKey||e.ctrlKey||e.shiftKey)) return;
    const hit=e.target.closest('.hit');
    if (!hit) return;
    e.stopImmediatePropagation();
    toggle(/^\d+$/.test(hit.dataset.key)?Number(hit.dataset.key):hit.dataset.key);
  },true);
  document.addEventListener('keydown',e=>{
    if (!available() || e.defaultPrevented || e.isComposing || e.target.isContentEditable || e.target.closest?.('input,textarea,select')) return;
    if (!e.target.closest?.('.stage') && !(e.target===document.body && (mode || keys().length))) return;
    if ((e.ctrlKey||e.metaKey) && !e.altKey && e.key.toLowerCase()==='a') {e.preventDefault(); selectAll();}
    if (e.key==='Escape' && !gesture) {setMode(false); select([]); focus();}
  });
  return {reset() {
    cancelAnimationFrame(paintFrame); paintFrame=0;
    if (gesture) {
      const canceled=gesture;
      gesture=null; marquee.hidden=true;
      if (canceled.before) canceled.items.forEach((v,i)=>Object.assign(v,canceled.before[i]));
      if (mat.hasPointerCapture(canceled.id)) mat.releasePointerCapture(canceled.id);
    }
    setMode(false);
  }};
}
