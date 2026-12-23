import { IsIn, IsOptional } from 'class-validator';
import { CreateListingDto } from './create-listing.dto';

export class UpdateListingDto extends CreateListingDto {
  @IsOptional()
  @IsIn(['ACTIVE', 'RESERVED', 'SOLD', 'PENDING_PAYMENT', 'REMOVED'])
  status?: 'ACTIVE' | 'RESERVED' | 'SOLD' | 'PENDING_PAYMENT' | 'REMOVED';
}
