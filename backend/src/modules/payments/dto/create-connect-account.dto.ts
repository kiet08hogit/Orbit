import { IsIn, IsOptional } from 'class-validator';

export class CreateConnectAccountDto {
    @IsOptional()
    @IsIn(['web', 'ios'])
    client?: 'web' | 'ios';
}
