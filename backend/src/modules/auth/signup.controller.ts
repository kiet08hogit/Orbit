import { Body, Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { SignupEmailDto, SignupVerifyDto } from './dto/signup.dto';
import { SignupService } from './signup.service';

@Controller('auth/signup')
export class SignupController {
    constructor(private readonly signupService: SignupService) {}

    @Post('send')
    @Throttle({ default: { ttl: 60000, limit: 3 } })
    sendCode(@Body() body: SignupEmailDto) {
        return this.signupService.sendCode(body.email);
    }

    @Post('verify')
    @Throttle({ default: { ttl: 60000, limit: 5 } })
    verify(@Body() body: SignupVerifyDto) {
        return this.signupService.verifyAndCreate(body.email, body.password, body.code);
    }
}
