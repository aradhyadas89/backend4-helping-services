import path from 'path';
import multer from 'multer';
import { BadRequestException } from './errorHandler';

const storage = multer.memoryStorage();

const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
];

const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.pdf'];

export const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
    files: 1, // Single file upload
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();

    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      return cb(new BadRequestException(`Unsupported file MIME type: ${file.mimetype}`));
    }

    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return cb(new BadRequestException(`Unsupported file extension: ${ext || 'none'}`));
    }

    cb(null, true);
  },
});
