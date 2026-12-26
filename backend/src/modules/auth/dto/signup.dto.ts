import { IsEmail, IsString, Matches, MinLength } from 'class-validator';

export class SignupEmailDto {
    @IsEmail()
    email: string;
}

export class SignupVerifyDto {
    @IsEmail()
    email: string;

    @IsString()
    @MinLength(8)
    password: string;

    @IsString()
    @Matches(/^\d{6}$/)
    code: string;
}
