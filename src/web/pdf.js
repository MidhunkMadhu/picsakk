// The PDF uses the editor's renderer so its fonts, crops and effects travel with the file.
import {paint, prepare} from './render.js';

export async function makePdf(project, progress) {
  const parts = [], offsets = [0];
  let length = 0;
  function append(part) {
    parts.push(part);
    // All PDF syntax here is ASCII. Image streams are already encoded blobs.
    length += typeof part === 'string' ? part.length : part.size;
  }
  function object(id, ...body) {
    offsets[id] = length;
    append(id + ' 0 obj\n');
    for (const part of body) append(part);
    append('\nendobj\n');
  }
  append('%PDF-1.4\n');
  const pages = project.slides;
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Count ' + pages.length + ' /Kids [' +
      pages.map((_, i) => (3 + 3*i) + ' 0 R').join(' ') + '] >>');
  const canvas = document.createElement('canvas');
  try {
    for (const [i, slide] of pages.entries()) {
      progress(i + 1, pages.length);
      canvas.width = slide.width;
      canvas.height = slide.height;
      paint(canvas, slide, i, pages.length, await prepare(slide));
      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
      const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .98));
      if (image?.type !== 'image/jpeg') throw Error('Could not encode the PDF page.');
      const w = slide.width * .75, h = slide.height * .75, id = 3 + i * 3;
      object(id, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + w + ' ' + h +
          '] /Resources << /XObject << /Slide ' + (id+1) + ' 0 R >> >> /Contents ' + (id+2) + ' 0 R >>');
      object(id+1, '<< /Type /XObject /Subtype /Image /Width ' + canvas.width + ' /Height ' + canvas.height +
          ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + image.size + ' >>\nstream\n',
          image, '\nendstream');
      const draw = 'q\n' + w + ' 0 0 ' + h + ' 0 0 cm\n/Slide Do\nQ\n';
      object(id+2, '<< /Length ' + draw.length + ' >>\nstream\n' + draw + 'endstream');
    }
    const xref = length;
    append('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n');
    for (const offset of offsets.slice(1)) append(String(offset).padStart(10, '0') + ' 00000 n \n');
    append('trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    return new Blob(parts, {type:'application/pdf'});
  } finally {
    canvas.width = canvas.height = 1;
  }
}
