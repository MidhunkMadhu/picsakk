// Offsets use UTF-16, the same units as DOM ranges and JavaScript string slices.
// Only deviations from the box style are stored in the project.
export const characterFields = ['family', 'size', 'color', 'bold', 'italic', 'underline', 'baseline'];

export function hasStyledText(el) {
  return !!el.runs?.length || el.baseline === 'sub' || el.baseline === 'super';
}

function append(runs, start, end, style) {
  if (end <= start || !Object.keys(style).length) return;
  const last = runs[runs.length - 1];
  if (last && last.end === start && characterFields.every(k => last[k] === style[k])) last.end = end;
  else runs.push({start, end, ...style});
}

export function textSegments(el, start = 0, end = el.text.length) {
  const segments = [];
  let at = start;
  for (const {start: a, end: b, ...style} of el.runs || []) {
    if (b <= start) continue;
    if (a >= end) break;
    if (a > at) segments.push({start: at, end: a, style: {}});
    at = Math.min(end, b);
    segments.push({start: Math.max(start, a), end: at, style});
  }
  if (end > at) segments.push({start: at, end, style: {}});
  return segments;
}

export function setCharacterStyle(el, start, end, key, value) {
  const whole = start === 0 && end === el.text.length;
  if (whole) {
    el[key] = value;
    if (key === 'family') el.autoTypography = false;
  }
  const runs = [];
  for (const segment of textSegments(el)) {
    const {start:a, end:b, style} = segment;
    if (b <= start || a >= end) {append(runs, a, b, style); continue;}
    append(runs, a, Math.min(b, start), style);
    const changed = {...style, [key]:value};
    if (value === (key === 'baseline' ? el.baseline ?? 'baseline' : el[key]) && !(key === 'family' && el.autoTypography)) delete changed[key];
    append(runs, Math.max(a, start), Math.min(b, end), changed);
    append(runs, Math.max(a, end), b, style);
  }
  if (runs.length) el.runs = runs;
  else delete el.runs;
}

export function normalizeRuns(text, raw, knownFont) {
  const runs = [];
  if (!Array.isArray(raw)) return runs;
  for (const run of raw) {
    if (!run || !Number.isInteger(run.start) || !Number.isInteger(run.end)) continue;
    const style = {};
    if (['baseline','sub','super'].includes(run.baseline)) style.baseline = run.baseline;
    if (knownFont(run.family)) style.family = run.family;
    if (Number.isFinite(run.size) && run.size > 0) style.size = run.size;
    if (/^#[0-9a-f]{6}$/i.test(run.color)) style.color = run.color;
    for (const k of ['bold','italic','underline']) if (typeof run[k] === 'boolean') style[k] = run[k];
    append(runs, Math.max(runs.at(-1)?.end || 0, run.start), Math.min(text.length, run.end), style);
  }
  return runs;
}

// Preserve runs across typing, IME composition, cut and paste. The pre-edit
// selection disambiguates replacements inside repeated text.
export function updateText(el, next, selection) {
  const old = el.text;
  if (old === next) return;
  if (el.runs?.length) {
    let a = 0, b = old.length, c = next.length;
    const cap = selection ? selection.start : Math.min(b,c);
    while (a < cap && a < b && a < c && old[a] === next[a]) a++;
    const limit = Math.max(a, selection?.end ?? a);
    while (b > limit && c > a && old[b-1] === next[c-1]) {b--; c--;}
    const runs = [];
    const inherit = el.runs.find(r => (b>a ? r.start<=a : r.start<a || a===0 && r.start===0) && (b>a ? a<r.end : a<=r.end));
    for (const {start,end,...style} of el.runs) append(runs, start, Math.min(a,end), style);
    if (inherit) {
      const {start,end,...style} = inherit;
      append(runs,a,c,style);
    }
    for (const {start,end,...style} of el.runs) append(runs,Math.max(b,start)+c-b,end+c-b,style);
    if (runs.length) el.runs = runs;
    else delete el.runs;
  }
  el.text = next;
}

// Browsers use text nodes, BRs, and block elements for plaintext editing.
export function editorContent(root, range) {
  let text = '', start, end;
  function point(node, offset) {
    if (node === range?.startContainer && offset === range.startOffset) start = text.length;
    if (node === range?.endContainer && offset === range.endOffset) end = text.length;
  }
  function visit(node) {
    if (node.nodeType === 3) {
      if (node === range?.startContainer) start = text.length + range.startOffset;
      if (node === range?.endContainer) end = text.length + range.endOffset;
      text += node.data;
      return;
    }
    let previousBlock = false;
    const children = [...node.childNodes];
    children.forEach((child, i) => {
      const block = child.nodeName === 'DIV' || child.nodeName === 'P';
      if (i && (block || previousBlock)) text += '\n';
      point(node,i);
      if (child.nodeName === 'BR') {
        if (i < children.length - 1) text += '\n';
      } else visit(child);
      previousBlock = block;
    });
    point(node,children.length);
  }
  visit(root);
  return {text, start:start ?? 0, end:end ?? text.length};
}

export function restoreOffsets(editor, start, end) {
  const nodes = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  range.selectNodeContents(editor);
  let at = 0, found = false;
  while (nodes.nextNode()) {
    const node = nodes.currentNode, next = at + node.length;
    if (!found && start <= next) {range.setStart(node,start-at); found = true;}
    if (end <= next) {range.setEnd(node,end-at); break;}
    at = next;
  }
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}
