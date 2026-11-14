import fs from 'fs';
import path from 'path';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { env } from './env';
import { logger } from './logger';

let s3Client: S3Client | null = null;

if (
  env.CLOUDFLARE_R2_ACCESS_KEY_ID &&
  env.CLOUDFLARE_R2_SECRET_ACCESS_KEY &&
  env.CLOUDFLARE_R2_ENDPOINT
) {
  try {
    s3Client = new S3Client({
      region: env.STORAGE_REGION || 'auto',
      endpoint: env.CLOUDFLARE_R2_ENDPOINT,
      credentials: {
        accessKeyId: env.CLOUDFLARE_R2_ACCESS_KEY_ID,
        secretAccessKey: env.CLOUDFLARE_R2_SECRET_ACCESS_KEY,
      },
      forcePathStyle: true,
    });
    logger.info('Initialized S3/Cloudflare R2 Object Storage client.');
  } catch (err: any) {
    logger.warn('Failed to initialize S3 client, will fallback to local storage:', err.message);
  }
}

export const storageService = {
  get isConfigured(): boolean {
    return Boolean(s3Client && env.CLOUDFLARE_R2_BUCKET_NAME);
  },

  get provider(): string {
    return s3Client ? 'Cloudflare R2 (S3 API)' : 'Local File Storage';
  },

  async uploadFile(
    fileBuffer: Buffer,
    fileName: string,
    mimeType: string
  ): Promise<{ fileUrl: string; key: string }> {
    const key = `products/${Date.now()}-${fileName.replace(/\s+/g, '_')}`;

    if (s3Client && env.CLOUDFLARE_R2_BUCKET_NAME) {
      try {
        await s3Client.send(
          new PutObjectCommand({
            Bucket: env.CLOUDFLARE_R2_BUCKET_NAME,
            Key: key,
            Body: fileBuffer,
            ContentType: mimeType,
          })
        );

        const fileUrl = env.CLOUDFLARE_R2_PUBLIC_URL
          ? `${env.CLOUDFLARE_R2_PUBLIC_URL.replace(/\/$/, '')}/${key}`
          : `${env.CLOUDFLARE_R2_ENDPOINT}/${env.CLOUDFLARE_R2_BUCKET_NAME}/${key}`;

        return { fileUrl, key };
      } catch (err: any) {
        logger.warn('S3 upload failed, falling back to local storage:', err.message);
      }
    }

    // Local Disk Fallback
    const uploadDir = path.resolve(process.cwd(), env.LOCAL_UPLOADS_DIR);
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const localFileName = `${Date.now()}-${fileName.replace(/\s+/g, '_')}`;
    const localFilePath = path.join(uploadDir, localFileName);
    fs.writeFileSync(localFilePath, fileBuffer);

    const fileUrl = `/uploads/${localFileName}`;
    return { fileUrl, key: localFileName };
  },

  async getFileStream(key: string): Promise<any> {
    if (s3Client && env.CLOUDFLARE_R2_BUCKET_NAME) {
      try {
        const response = await s3Client.send(
          new GetObjectCommand({
            Bucket: env.CLOUDFLARE_R2_BUCKET_NAME,
            Key: key,
          })
        );
        return response.Body;
      } catch (e: any) {
        logger.warn('Failed to retrieve file from S3:', e.message);
      }
    }

    const localFilePath = path.resolve(process.cwd(), env.LOCAL_UPLOADS_DIR, key.replace('products/', ''));
    if (fs.existsSync(localFilePath)) {
      return fs.createReadStream(localFilePath);
    }

    return null;
  },
};
