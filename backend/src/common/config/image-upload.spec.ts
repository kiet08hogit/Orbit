import { BadRequestException } from '@nestjs/common';
import { imageUploadOptions } from './image-upload';

describe('imageUploadOptions', () => {
  it('caps each file at 5 MB', () => {
    expect(imageUploadOptions.limits.fileSize).toBe(5 * 1024 * 1024);
  });

  it('accepts image uploads', () => {
    const done = jest.fn();
    imageUploadOptions.fileFilter({}, { mimetype: 'image/png' }, done);
    expect(done).toHaveBeenCalledWith(null, true);
  });

  it('rejects non-image uploads', () => {
    const done = jest.fn();
    imageUploadOptions.fileFilter({}, { mimetype: 'application/pdf' }, done);
    expect(done.mock.calls[0][0]).toBeInstanceOf(BadRequestException);
    expect(done.mock.calls[0][1]).toBe(false);
  });
});
