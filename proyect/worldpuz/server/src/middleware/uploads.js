const multer = require('multer');
const path = require('path');
const cfg = require('../config');

// Los archivos pasan por memoria: solo se guardan los que de verdad son lo que dicen (lib/files.js).

function makeUpload(exts) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: cfg.uploadMaxBytes, files: 1, fields: 20, fieldSize: 20 * 1024 },
    fileFilter: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (exts.includes(ext)) return cb(null, true);
      cb(Object.assign(new Error(`Formato no permitido. Usa: ${exts.join(', ')}`), { status: 400 }));
    }
  });
}

module.exports = {
  photoUpload: makeUpload(['.png', '.jpg', '.jpeg', '.webp']),
  puzzleUpload: makeUpload(['.svg', '.png', '.jpg', '.jpeg', '.webp']),
  proofUpload: makeUpload(['.png', '.jpg', '.jpeg', '.webp', '.pdf']),
  supportUpload: makeUpload(['.png', '.jpg', '.jpeg', '.webp'])
};
