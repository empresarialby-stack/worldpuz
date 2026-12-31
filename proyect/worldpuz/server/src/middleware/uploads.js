const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const cfg = require('../config');
const { UPLOADS_DIR } = require('../paths');

const ROOT = UPLOADS_DIR;

function makeStorage(subdir) {
  const dir = path.join(ROOT, subdir);
  fs.mkdirSync(dir, { recursive: true });
  return multer.diskStorage({
    destination: (req, file, cb) => cb(null, dir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase().slice(0, 6);
      cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext || ''}`);
    }
  });
}

function makeUpload(subdir, exts) {
  return multer({
    storage: subdir ? makeStorage(subdir) : multer.memoryStorage(),
    limits: { fileSize: cfg.uploadMaxBytes },
    fileFilter: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (exts.includes(ext)) return cb(null, true);
      cb(Object.assign(new Error(`Formato no permitido. Usa: ${exts.join(', ')}`), { status: 400 }));
    }
  });
}

module.exports = {
  photoUpload: makeUpload(null, ['.png', '.jpg', '.jpeg', '.webp']),
  puzzleUpload: makeUpload('puzzles', ['.svg', '.png', '.jpg', '.jpeg', '.webp']),
  proofUpload: makeUpload(null, ['.png', '.jpg', '.jpeg', '.webp', '.pdf']),
  supportUpload: makeUpload('support', ['.png', '.jpg', '.jpeg', '.webp'])
};
