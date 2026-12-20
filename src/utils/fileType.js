const path = require('path');
const { ALLOWED_IMAGE_EXT, ALLOWED_VIDEO_EXT } = require('../config');

function classify(originalName) {
  const ext = path.extname(originalName).toLowerCase();
  if (ALLOWED_IMAGE_EXT.includes(ext)) return { type: 'image', ext };
  if (ALLOWED_VIDEO_EXT.includes(ext)) return { type: 'video', ext };
  return null;
}

// Prueft die ersten Bytes: MP4/MOV (ISO-BMFF/QuickTime) haben an Stelle 4 einen Atom-Namen.
const VIDEO_ATOME = new Set(['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot']);
async function istVideoDatei(dateiPfad) {
  const fs = require('fs/promises');
  let fh;
  try {
    fh = await fs.open(dateiPfad, 'r');
    const buf = Buffer.alloc(12);
    const { bytesRead } = await fh.read(buf, 0, 12, 0);
    return bytesRead >= 8 && VIDEO_ATOME.has(buf.toString('latin1', 4, 8));
  } catch {
    return false;
  } finally {
    if (fh) await fh.close();
  }
}

module.exports = { classify, istVideoDatei };
