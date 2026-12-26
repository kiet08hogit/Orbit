import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { PushTokenDto } from './push-token.dto';

describe('PushTokenDto', () => {
  it('accepts an Expo push token', async () => {
    const dto = plainToInstance(PushTokenDto, { token: 'ExponentPushToken[abc123]' });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('rejects a token that is not an Expo push token', async () => {
    const dto = plainToInstance(PushTokenDto, { token: 'not-a-token' });
    const errors = await validate(dto);
    expect(errors.some((error) => error.property === 'token')).toBe(true);
  });

  it('rejects the ExpoPushToken spelling', async () => {
    const dto = plainToInstance(PushTokenDto, { token: 'ExpoPushToken[abc123]' });
    const errors = await validate(dto);
    expect(errors.some((error) => error.property === 'token')).toBe(true);
  });
});
