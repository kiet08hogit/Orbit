import { IsIn, IsOptional } from 'class-validator';

export class CreateConnectAccountDto {
    @IsOptional()
    @IsIn(['ios'])
    client?: 'ios';
}
