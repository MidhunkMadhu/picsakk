import {pageSize} from './dimensions.js';
import {languages} from './font-catalog.js';
import {makeTextEditable, paint, prepare} from './render.js';
import {textSegments} from './text-runs.js';

const pptxMime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

function addText(page, box, unitsPerInch) {
  const points = 72 / unitsPerInch;
  const color = value => value.replace('#', '');
  const runs = textSegments(box).map(({start, end, style}) => {
    const run = {...box, ...style};
    return {text:box.text.slice(start, end), options:{
      fontFace:run.family, fontSize:Math.max(1, run.size * points), color:color(run.color),
      bold:!!run.bold, italic:!!run.italic, underline:!!run.underline,
      superscript:run.baseline === 'super', subscript:run.baseline === 'sub',
      transparency:100 - (box.opacity ?? 100), lang:box.lang
    }};
  });
  const options = {
    x:box.x / unitsPerInch, y:box.y / unitsPerInch,
    w:box.w / unitsPerInch, h:box.h / unitsPerInch,
    margin:((box.padding || 0) + (box.borderWidth || 0)/2) * points,
    fontFace:box.family, fontSize:Math.max(1, box.size * points),
    align:box.align.toLowerCase(), valign:'top', rotate:((box.rotation || 0) + 360) % 360,
    lineSpacingMultiple:box.lineHeight || 1.16, paraSpaceAfter:0, paraSpaceBefore:0,
    rtlMode:languages.find(lang => lang.id === box.lang)?.dir === 'rtl',
    objectName:box.brandName || 'Text'
  };
  if (box.fill) options.fill = {color:color(box.fill),
    transparency:100 - (box.fillOpacity ?? 100) * (box.opacity ?? 100) / 100};
  if (box.borderWidth) options.line = {color:color(box.borderColor || box.color),
    width:box.borderWidth * points, transparency:100 - (box.opacity ?? 100)};
  page.addText(runs.length ? runs : '', options);
}

export async function makePowerPoint(project, progress, editable = true) {
  const deck = new window.PptxGenJS();
  const size = pageSize(project.slides[0]);
  const unitsPerInch = Math.max(108, Math.max(size.w, size.h) / 56);
  const w = size.w / unitsPerInch, h = size.h / unitsPerInch;
  deck.defineLayout({name:'Picsakk', width:Math.max(1,w), height:Math.max(1,h)});
  deck.layout = 'Picsakk';
  deck.title = project.name;
  deck.author = 'Picsakk';
  const canvas = document.createElement('canvas');
  try {
    for (const [i, slide] of project.slides.entries()) {
      progress(i + 1, project.slides.length);
      const assets = await prepare(slide), page = deck.addSlide();
      canvas.width = slide.width;
      canvas.height = slide.height;
      const addPicture = name => page.addImage({data:canvas.toDataURL('image/png'), x:0, y:0, w, h, objectName:name});
      if (!editable) {
        paint(canvas, slide, i, project.slides.length, assets);
        addPicture('Carousel slide');
        continue;
      }
      // Preserve the flow geometry for photos, decorations and page numbers.
      paint(canvas, {...slide, elements:[]}, i, project.slides.length, assets, null, true);
      addPicture('Slide background');
      const flow = {...slide, style:{...slide.style}, elements:[]};
      makeTextEditable(flow, 'text');
      for (const box of flow.elements) if (box.type === 'text') addText(page, box, unitsPerInch);

      // Keep graphics above/below the same text boxes as in the original stack.
      const transparent = {...slide, title:'', text:'', image:'',
        style:{...slide.style, art:'', numbers:false, signature:'', backgroundOpacity:0}};
      for (let at = 0; at < slide.elements.length;) {
        const box = slide.elements[at];
        if (box.type === 'text') {
          addText(page, box, unitsPerInch);
          at++;
        } else {
          const start = at++;
          while (at < slide.elements.length && slide.elements[at].type !== 'text') at++;
          paint(canvas, {...transparent, elements:slide.elements.slice(start,at)}, i, project.slides.length,
              {extra:assets.extra.slice(start,at)});
          addPicture('Artwork');
        }
      }
    }
    const data = await deck.write({outputType:'blob', compression:true});
    return data.slice(0, data.size, pptxMime);
  } finally {
    canvas.width = canvas.height = 1;
  }
}
