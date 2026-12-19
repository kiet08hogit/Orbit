import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';

export class UpdateUserDto {
    @IsOptional()
    @IsString()
    name?: string;

    @IsOptional()
    @IsString()
    username?: string;

    @IsOptional()
    @IsString()
    bio?: string;

    @IsOptional()
    @IsString()
    avatarUrl?: string;

    @IsOptional()
    @IsString()
    major?: string;

    @IsOptional()
    @IsString()
    classYear?: string;

    @IsOptional()
    @IsString()
    university?: string;

    @IsOptional()
    @IsBoolean()
    onboardingComplete?: boolean;

    @IsOptional()
    @IsBoolean()
    emailNotifications?: boolean;

    @IsOptional()
    @IsIn(['daily', 'weekly', 'never'])
    emailFrequency?: string;

    @IsOptional()
    @IsString()
    digestTime?: string;

    @IsOptional()
    @IsBoolean()
    notifyMessages?: boolean;

    @IsOptional()
    @IsBoolean()
    notifyComments?: boolean;

    @IsOptional()
    @IsBoolean()
    notifyWishlists?: boolean;

    @IsOptional()
    @IsBoolean()
    notifyMeetups?: boolean;

    @IsOptional()
    @IsBoolean()
    notifyReminders?: boolean;

    @IsOptional()
    @IsBoolean()
    profanityFilter?: boolean;
}
