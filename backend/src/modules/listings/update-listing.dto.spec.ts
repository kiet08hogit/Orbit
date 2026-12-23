import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateListingDto } from './update-listing.dto';

describe('UpdateListingDto', () => {
  const base = {
    title: 'Desk lamp',
    description: 'Works',
    price: 12,
    category: 'DORM',
  };

  it('accepts the statuses the edit page sends', async () => {
    for (const status of ['ACTIVE', 'RESERVED', 'SOLD', 'PENDING_PAYMENT', 'REMOVED']) {
      const errors = await validate(plainToInstance(UpdateListingDto, { ...base, status }));
      expect(errors).toHaveLength(0);
    }
  });

  it('rejects a status the edit page cannot set', async () => {
    const errors = await validate(plainToInstance(UpdateListingDto, { ...base, status: 'DELETED' }));
    expect(errors.some((error) => error.property === 'status')).toBe(true);
  });
});
