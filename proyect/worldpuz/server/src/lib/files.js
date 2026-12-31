const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const { UPLOADS_DIR } = require('../paths');
const { badRequest } = require('./util');

// Qué es de verdad un archivo subido. Se decide por su contenido: el nombre lo elige quien lo envía.
function kindOf(data) {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (data.toString('latin1', 0, 5) === '%PDF-') return 'pdf';
  if (/^\uFEFF?\s*(<\?xml[\s\S]*?\?>\s*)?(<!--[\s\S]*?-->\s*|<!DOCTYPE svg[^>]*>\s*)*<svg[\s>]/i.test(data.toString('utf8', 0, 4096))) return 'svg';
  return null;
}

// Extensión que corresponde al contenido, o un error si no es de los tipos admitidos.
function checkedExt(file, kinds) {
  const kind = kindOf(file.buffer);
  if (!kinds.includes(kind)) throw badRequest(`Ese archivo no es válido. Usa: ${kinds.join(', ')}`, 'BAD_FILE');
  return `.${kind}`;
}

// Guarda en el disco con un nombre que no se puede adivinar. Devuelve ese nombre.
async function saveUpload(subdir, file, kinds) {
  const name = `${crypto.randomBytes(16).toString('hex')}${checkedExt(file, kinds)}`;
  const dir = path.join(UPLOADS_DIR, subdir);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, name), file.buffer);
  return name;
}

const IMAGES = ['jpg', 'png', 'webp'];
module.exports = { kindOf, checkedExt, saveUpload, IMAGES };
