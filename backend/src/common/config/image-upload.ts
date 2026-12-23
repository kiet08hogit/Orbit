import { BadRequestException } from '@nestjs/common';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const imageUploadOptions = {
  limits: { fileSize: MAX_IMAGE_BYTES },
  fileFilter: (_req: unknown, file: { mimetype?: string }, done: (error: Error | null, accept: boolean) => void) => {
    if (!file.mimetype?.startsWith('image/') || file.mimetype === 'image/svg+xml') {
      done(new BadRequestException('Only image uploads are allowed'), false);
      return;
    }
    done(null, true);
  },
};
