import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import type { AuthUser } from './interfaces/auth-user.interface';
import { AuthService } from './auth.service';
import { AuthRateLimitGuard } from './guards/auth-rate-limit.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @UseGuards(AuthRateLimitGuard)
  @Post('login')
  login(@Body() dto: LoginDto): Promise<{ accessToken: string; user: AuthUser; expiresIn: string }> {
    return this.authService.login(dto);
  }

  @Public()
  @HttpCode(200)
  @UseGuards(AuthRateLimitGuard)
  @Post('change-password')
  changePassword(@Body() dto: ChangePasswordDto): Promise<{ message: string }> {
    return this.authService.changePassword(dto);
  }

  @Get('me')
  me(@CurrentUser() authUser: AuthUser): Promise<AuthUser> {
    return this.authService.me(authUser);
  }
}
