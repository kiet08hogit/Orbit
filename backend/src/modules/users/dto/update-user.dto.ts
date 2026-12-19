import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateUserDto {
    @IsOptional()
    @IsString()
    @MaxLength(80)
    name?: string;

    @IsOptional()
    @IsString()
    @MaxLength(40)
    username?: string;

    @IsOptional()
    @IsString()
    @MaxLength(500)
    bio?: string;

    @IsOptional()
    @IsString()
    avatarUrl?: string;

    @IsOptional()
    @IsString()
    @MaxLength(80)
    major?: string;

    @IsOptional()
    @IsString()
    @MaxLength(40)
    classYear?: string;

    @IsOptional()
    @IsString()
    @MaxLength(120)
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
