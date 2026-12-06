const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { AppError } = require('./error.middleware');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  // Random name: never trust or reuse the client-supplied filename on disk.
  filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomUUID()}.pdf`),
});

function fileFilter(req, file, cb) {
  // The declared type is only a first filter; resume.service verifies the %PDF- signature.
  const isPdfMime = ['application/pdf', 'application/x-pdf'].includes(file.mimetype);
  const isPdfExt = path.extname(file.originalname || '').toLowerCase() === '.pdf';
  if (!isPdfMime || !isPdfExt) {
    return cb(new AppError('Only PDF resumes are accepted.', 415, 'INVALID_FILE_TYPE'));
  }
  cb(null, true);
}

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
    fields: 10,
    fieldSize: 30 * 1024, // largest text field (LinkedIn text) ~30 KB
  },
});

module.exports = { uploadResume: upload.single('resume'), UPLOAD_DIR, MAX_FILE_SIZE };
