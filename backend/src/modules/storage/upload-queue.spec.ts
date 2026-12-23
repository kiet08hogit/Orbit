import { Queue, Worker } from 'bullmq';

const QUEUE_NAME = `orbit-backend-fixes-upload-${process.pid}`;
const connection = {
  host: process.env.REDIS_HOST?.trim() || '127.0.0.1',
  port: Number(process.env.REDIS_PORT) || 6379,
};

describe('upload queue', () => {
  let queue: Queue;
  let worker: Worker | undefined;

  beforeEach(() => {
    queue = new Queue(QUEUE_NAME, { connection });
  });

  afterEach(async () => {
    if (worker) {
      await worker.close();
      worker = undefined;
    }
    await queue.obliterate({ force: true });
    await queue.close();
  });

  it('accepts an upload job and delivers it to a worker', async () => {
    const received = new Promise<{ messageId: string; filesData: unknown[] }>((resolve, reject) => {
      worker = new Worker(
        QUEUE_NAME,
        async (job) => {
          resolve(job.data);
          return job.data;
        },
        { connection },
      );
      worker.on('failed', (_job, error) => reject(error));
    });

    await queue.add('upload', {
      messageId: 'message-1',
      filesData: [{ originalname: 'photo.png', mimetype: 'image/png', base64: 'abc' }],
    });

    await expect(received).resolves.toEqual({
      messageId: 'message-1',
      filesData: [{ originalname: 'photo.png', mimetype: 'image/png', base64: 'abc' }],
    });
  }, 15000);
});
