import { StorageService } from './storage.service';

const send = jest.fn();

jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({ send })),
  PutObjectCommand: jest.fn().mockImplementation((input) => input),
  DeleteObjectCommand: jest.fn().mockImplementation((input) => input),
  GetObjectCommand: jest.fn().mockImplementation((input) => input),
}));

describe('StorageService', () => {
  const config = {
    get: (key: string) =>
      ({
        AWS_REGION: 'us-east-1',
        AWS_ACCESS_KEY_ID: 'key',
        AWS_SECRET_ACCESS_KEY: 'secret',
        AWS_S3_BUCKET_NAME: 'bucket',
      })[key],
  };

  beforeEach(() => send.mockReset());

  it('deletes an object stored at the regional S3 URL the app writes', async () => {
    const service = new StorageService(config as any);
    send.mockResolvedValueOnce({});

    await service.deleteFile('https://bucket.s3.us-east-1.amazonaws.com/photo.png');

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toEqual({ Bucket: 'bucket', Key: 'photo.png' });
  });

  it('leaves non-S3 URLs alone', async () => {
    const service = new StorageService(config as any);

    await service.deleteFile('/uploads/photo.png');

    expect(send).not.toHaveBeenCalled();
  });
});
