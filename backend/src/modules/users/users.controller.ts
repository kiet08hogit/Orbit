import { Controller, Get, Patch, UseGuards, Param, Body, NotFoundException, ConflictException, Query, Post, Delete, Req, UnauthorizedException, UseInterceptors, UploadedFile, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { UsersService } from './users.service';
import { ClerkAuthGuard } from '../../common/guards/clerk-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '../../common/types/auth-user.type';
import { UpdateUserDto } from './dto/update-user.dto';
import { deleteSupabaseUser } from '../../common/auth/supabase-admin';
import { verifySupabaseAccessToken } from '../../common/auth/supabase-jwt';
import { StorageService } from '../storage/storage.service';
import { imageUploadOptions } from '../../common/config/image-upload';

@Controller('users')
export class UsersController {
    constructor(
        private readonly usersService: UsersService,
        private readonly storageService: StorageService,
    ) { }

    @Get('me')
    @UseGuards(ClerkAuthGuard)
    async getMe(@CurrentUser() clerkUser: AuthUser) {
        const dbUser = await this.usersService.syncUser(
            clerkUser.clerkUserId,
            clerkUser.email,
        );
        return dbUser;
    }

    @Delete('me')
    async deleteMe(@Req() req: Request) {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            throw new UnauthorizedException('Missing token');
        }

        let verified;
        try {
            verified = await verifySupabaseAccessToken(authHeader.split(' ')[1]);
        } catch {
            throw new UnauthorizedException('Invalid or expired token');
        }

        await deleteSupabaseUser(verified.sub);
        try {
            await this.usersService.deleteUserByClerkId(verified.sub);
        } catch (error: any) {
            if (error.code !== 'P2025') {
                throw error;
            }
        }
        return { success: true };
    }

    @Post('me/avatar')
    @UseGuards(ClerkAuthGuard)
    @UseInterceptors(FileInterceptor('image', imageUploadOptions))
    async uploadAvatar(@UploadedFile() file: any) {
        if (!file) {
            throw new BadRequestException('Image required');
        }
        const publicUrl = await this.storageService.saveFile(file);
        return { publicUrl };
    }

    @Patch('me')
    @UseGuards(ClerkAuthGuard)
    async updateProfile(@CurrentUser() clerkUser: AuthUser, @Body() updateData: UpdateUserDto) {
        try {
            return await this.usersService.updateUser(clerkUser.clerkUserId, updateData);
        } catch (error: any) {
            if (error.code === 'P2002') {
                throw new ConflictException('Username is already taken.');
            }
            throw error;
        }
    }

    @Get('search')
    @UseGuards(ClerkAuthGuard)
    async searchUsers(@Query('q') query: string) {
        if (!query) return [];
        return this.usersService.searchUsers(query);
    }

    @Get(':id')
    @UseGuards(ClerkAuthGuard)
    async getUser(@Param('id') id: string, @CurrentUser() clerkUser: AuthUser) {
        const user = await this.usersService.getUserById(id, clerkUser?.clerkUserId);
        if (!user) {
            throw new NotFoundException("User not found");
        }
        return user;
    }

    @Get(':id/followers')
    @UseGuards(ClerkAuthGuard)
    async getFollowers(@Param('id') id: string) {
        return this.usersService.getFollowers(id);
    }

    @Get(':id/following')
    @UseGuards(ClerkAuthGuard)
    async getFollowing(@Param('id') id: string) {
        return this.usersService.getFollowing(id);
    }

    @Post(':id/follow')
    @UseGuards(ClerkAuthGuard)
    async toggleFollow(@Param('id') id: string, @CurrentUser() clerkUser: AuthUser) {
        const result = await this.usersService.toggleFollow(id, clerkUser.clerkUserId);
        if (!result) throw new NotFoundException("User not found or cannot follow yourself");
        return result;
    }

    @Delete(':id/follower')
    @UseGuards(ClerkAuthGuard)
    async removeFollower(@Param('id') id: string, @CurrentUser() clerkUser: AuthUser) {
        const result = await this.usersService.removeFollower(id, clerkUser.clerkUserId);
        if (!result) throw new NotFoundException("Follower not found");
        return result;
    }

    @Post('verify-edu/send')
    @Throttle({ default: { ttl: 60000, limit: 3 } }) // Each call sends an email
    @UseGuards(ClerkAuthGuard)
    async sendEduVerification(@CurrentUser() clerkUser: AuthUser) {
        return this.usersService.sendEduVerification(clerkUser.clerkUserId);
    }

    @Post('verify-edu/verify')
    @Throttle({ default: { ttl: 60000, limit: 5 } }) // Six-digit codes: keep guessing slow
    @UseGuards(ClerkAuthGuard)
    async verifyEduCode(@CurrentUser() clerkUser: AuthUser, @Body('code') code: string) {
        return this.usersService.verifyEduCode(clerkUser.clerkUserId, code);
    }
}
