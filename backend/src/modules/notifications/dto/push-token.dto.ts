import { IsString, Matches } from 'class-validator';

export class PushTokenDto {
    @IsString()
    @Matches(/^ExponentPushToken\[[A-Za-z0-9_-]+\]$/, {
        message: 'token must be an Expo push token',
    })
    token: string;
}
