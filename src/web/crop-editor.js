import {photoRect} from './collage.js';
import {loadImage} from './render.js';

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const grips = {nw:'Top left', n:'Top', ne:'Top right', e:'Right', se:'Bottom right', s:'Bottom', sw:'Bottom left', w:'Left'};

// Keep the original file and store a rectangle in its unrotated source coordinates.
export async function cropPhoto({dialog, src, frame, crop, cover, fixed = false, minSide = 0, apply}) {
  dialog('Crop image', '<div id="picture-crop"><div class="crop-stage"><div class="crop-original"><div class="crop-window" tabindex="0" role="group" aria-label="Reposition photo"></div></div></div><p role="status">Loading photo…</p><div class="crop-actions"><button data-reset disabled>Reset</button><button data-cancel>Cancel</button><button data-apply class="primary" disabled>Apply crop</button></div></div>');
  const root = document.getElementById('picture-crop'), modal = root.closest('dialog');
  const stage = root.querySelector('.crop-stage'), original = root.querySelector('.crop-original');
  const box = root.querySelector('.crop-window'), message = root.querySelector('[role=status]');
  const reset = root.querySelector('[data-reset]'), done = root.querySelector('[data-apply]');
  const board = document.getElementById('board');
  function place() {
    const b = board.getBoundingClientRect();
    const width = Math.min(innerWidth-16, Math.max(300, b.width+32), 760);
    modal.style.setProperty('--crop-width', width+'px');
    modal.style.setProperty('--crop-left', clamp(b.left+(b.width-width)/2, 8, innerWidth-width-8)+'px');
    modal.style.setProperty('--crop-top', clamp(b.top-32, 8, innerHeight-modal.offsetHeight-8)+'px');
  }
  window.addEventListener('resize',place);
  modal.addEventListener('close',()=>window.removeEventListener('resize',place),{once:true});
  root.querySelector('[data-cancel]').onclick = () => modal.close();
  place();
  let img;
  try {img = await loadImage(src);}
  catch (error) {if (root.isConnected) message.textContent = error.message; return;}
  if (!modal.open || !root.isConnected) return;
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const full = {x:0,y:0,w:1,h:1}, c = crop.cropRect || full;
  const projected = photoRect({x:0,y:0,w:frame.w,h:frame.h}, img, crop, cover);
  const x = Math.max(c.x, -projected.x/projected.w), y = Math.max(c.y, -projected.y/projected.h);
  const initial = {x,y,w:Math.min(c.x+c.w,(frame.w-projected.x)/projected.w)-x,
    h:Math.min(c.y+c.h,(frame.h-projected.y)/projected.h)-y};
  const ratio = frame.w/frame.h * ih/iw;
  let rect = {...initial}, offset = {x:0,y:0}, drag = null, dirty = false;
  const photo = document.createElement('img');
  photo.alt = ''; photo.draggable = false; photo.src = img.src; original.prepend(photo);
  for (const [direction,label] of Object.entries(grips)) {
    const grip = document.createElement('button');
    grip.type = 'button'; grip.dataset.grip = direction; grip.setAttribute('aria-label', 'Crop '+label.toLowerCase());
    box.append(grip);
  }
  function paint() {
    const scale = Math.min((stage.clientWidth-34)/iw,(stage.clientHeight-34)/ih);
    const w = iw*scale, h = ih*scale;
    Object.assign(original.style,{width:w+'px',height:h+'px',left:((stage.clientWidth-w)/2+offset.x*w)+'px',
      top:((stage.clientHeight-h)/2+offset.y*h)+'px'});
    Object.assign(box.style,{left:rect.x*100+'%',top:rect.y*100+'%',width:rect.w*100+'%',height:rect.h*100+'%'});
  }
  function move(before, shift, grip, dx, dy) {
    if (!grip) {
      rect.x = clamp(before.x-dx,0,1-before.w); rect.y = clamp(before.y-dy,0,1-before.h);
      offset = {x:shift.x+before.x-rect.x, y:shift.y+before.y-rect.y};
    } else {
      const left = grip.includes('w'), right = grip.includes('e'), top = grip.includes('n'), bottom = grip.includes('s');
      const ax = left ? before.x+before.w : right ? before.x : before.x+before.w/2;
      const ay = top ? before.y+before.h : bottom ? before.y : before.y+before.h/2;
      const maxW = left ? ax : right ? 1-ax : 2*Math.min(ax,1-ax);
      const maxH = top ? ay : bottom ? 1-ay : 2*Math.min(ay,1-ay);
      const minW = Math.min(before.w,Math.max(1/iw,minSide/projected.w,32/original.clientWidth));
      const minH = Math.min(before.h,Math.max(1/ih,minSide/projected.h,32/original.clientHeight));
      let w = before.w + (left ? -dx : right ? dx : 0), h = before.h + (top ? -dy : bottom ? dy : 0);
      if (fixed) {
        if (!(left || right) || ((top || bottom) && Math.abs(dy/before.h)>Math.abs(dx/before.w))) w=h*ratio;
        w=clamp(w,Math.max(minW,minH*ratio),Math.min(maxW,maxH*ratio)); h=w/ratio;
      } else {
        w=clamp(w,minW,maxW); h=clamp(h,minH,maxH);
      }
      rect={x:ax-(left?w:right?0:w/2),y:ay-(top?h:bottom?0:h/2),w,h};
    }
    dirty=true; paint();
  }
  box.onpointerdown = e => {
    if (!e.isPrimary || e.button!==0 || drag) return;
    e.preventDefault(); box.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,rect:{...rect},shift:{...offset},grip:e.target.dataset.grip,dirty,moved:false};
  };
  function update(e) {
    if (drag?.id!==e.pointerId) return;
    const b=original.getBoundingClientRect();
    drag.moved ||= e.clientX!==drag.x || e.clientY!==drag.y;
    if (drag.moved) move(drag.rect,drag.shift,drag.grip,(e.clientX-drag.x)/b.width,(e.clientY-drag.y)/b.height);
  }
  box.onpointermove=update;
  box.onpointerup=e=>{if (drag?.id===e.pointerId) {update(e); drag=null;}};
  box.onpointercancel=box.onlostpointercapture=e=>{
    if (drag?.id===e.pointerId) {rect=drag.rect; offset=drag.shift; dirty=drag.dirty; drag=null; paint();}
  };
  box.onkeydown=e=>{
    const step = e.shiftKey ? 10 : 1;
    const delta = {ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[e.key];
    if (delta) {e.preventDefault(); move({...rect},{...offset},e.target.dataset.grip,delta[0]/iw,delta[1]/ih);}
  };
  reset.onclick=()=>{
    const w=fixed ? Math.min(1,ratio) : 1, h=fixed ? w/ratio : 1;
    rect={x:(1-w)/2,y:(1-h)/2,w,h}; offset={x:0,y:0}; dirty=true; paint();
  };
  done.onclick=()=>{
    if (dirty) apply({x:clamp(rect.x,0,1-rect.w), y:clamp(rect.y,0,1-rect.h), w:rect.w, h:rect.h}, {x:projected.x+(rect.x+offset.x)*projected.w,
      y:projected.y+(rect.y+offset.y)*projected.h,w:rect.w*projected.w,h:rect.h*projected.h});
    modal.close();
  };
  message.textContent='Drag an edge or corner to crop. Drag inside to move the photo.';
  reset.disabled=done.disabled=false;
  const resize=new ResizeObserver(paint); resize.observe(stage);
  modal.addEventListener('close',()=>resize.disconnect(),{once:true});
  place(); paint();
}
