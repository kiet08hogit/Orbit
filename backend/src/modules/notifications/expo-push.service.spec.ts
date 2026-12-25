import { ExpoPushService } from './expo-push.service';

describe('ExpoPushService', () => {
  const tokens = {
    list: jest.fn(),
    removeToken: jest.fn(),
  };
  const service = new ExpoPushService(tokens as any);
  const fetchMock = jest.fn();

  beforeEach(() => {
    tokens.list.mockReset();
    tokens.removeToken.mockReset();
    fetchMock.mockReset();
    global.fetch = fetchMock as any;
  });

  it('posts Expo push messages for each stored device token', async () => {
    tokens.list.mockResolvedValue(['ExponentPushToken[abc]']);
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ data: [{ status: 'ok' }] }),
    });

    await service.sendToUser('user-2', {
      title: 'New offer',
      body: 'Ada offered $20',
      badge: 2,
      data: { linkUrl: '/offers' },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://exp.host/--/api/v2/push/send',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify([{
          to: 'ExponentPushToken[abc]',
          sound: 'default',
          title: 'New offer',
          body: 'Ada offered $20',
          badge: 2,
          data: { linkUrl: '/offers' },
        }]),
      }),
    );
  });

  it('drops a token Expo reports as unregistered', async () => {
    tokens.list.mockResolvedValue(['ExponentPushToken[dead]']);
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }] }),
    });

    await service.sendToUser('user-2', {
      title: 'Meetup started',
      badge: 1,
      data: { linkUrl: '/purchase-history' },
    });

    expect(tokens.removeToken).toHaveBeenCalledWith('ExponentPushToken[dead]');
  });

  it('does not throw when Redis token lookup fails', async () => {
    tokens.list.mockRejectedValue(new Error('redis down'));

    await expect(service.sendToUser('user-2', {
      title: 'New message from Ada',
      body: 'Hello',
      badge: 1,
      data: { linkUrl: '/chat/convo-1' },
    })).resolves.toBeUndefined();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
