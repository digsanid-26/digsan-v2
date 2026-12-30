import { Controller, Post, Body, Get, Query, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Post('register')
  @Throttle({ default: { ttl: 60000, limit: 3 } })
  @ApiOperation({ summary: 'Register new user' })
  async register(@Body() dto: RegisterDto, @Req() req: Request) {
    return this.authService.register(dto, {
      ipAddress: (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress || null,
      device: (req.headers['user-agent'] as string)?.slice(0, 255) || null,
    });
  }

  @Post('login')
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({ summary: 'Login with email/password' })
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.authService.login(dto, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get('verify-email')
  @ApiOperation({ summary: 'Verify email with token' })
  async verifyEmail(@Query('token') token: string) {
    return this.authService.verifyEmail(token);
  }

  @Post('verify-whatsapp')
  @ApiOperation({ summary: 'Verify WhatsApp with OTP' })
  async verifyWhatsapp(@Body() body: { userId: string; otp: string }) {
    return this.authService.verifyWhatsapp(body.userId, body.otp);
  }

  @Post('resend-verification')
  @Throttle({ default: { ttl: 60000, limit: 3 } })
  @ApiOperation({ summary: 'Resend email verification' })
  async resendVerification(@Body() body: { email: string }) {
    return this.authService.resendVerificationEmail(body.email);
  }

  @Post('resend-whatsapp-otp')
  @Throttle({ default: { ttl: 60000, limit: 3 } })
  @ApiOperation({ summary: 'Resend WhatsApp OTP' })
  async resendWhatsappOtp(@Body() body: { userId: string }) {
    return this.authService.resendWhatsappOtp(body.userId);
  }

  // ─── WHATSAPP LOGIN ────────────────────────────────────────

  @Post('whatsapp/send-otp')
  @Throttle({ default: { ttl: 60000, limit: 3 } })
  @ApiOperation({ summary: 'Send WhatsApp OTP for login' })
  async sendWhatsappOtp(@Body() body: { phone: string }, @Req() req: Request) {
    return this.authService.sendWhatsappLoginOTP(body.phone, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('whatsapp/verify')
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({ summary: 'Verify WhatsApp OTP and login' })
  async verifyWhatsappLogin(@Body() body: { phone: string; otp: string }, @Req() req: Request) {
    return this.authService.verifyWhatsappLogin(body.phone, body.otp, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('forgot-password')
  @Throttle({ default: { ttl: 60000, limit: 3 } })
  @ApiOperation({ summary: 'Request password reset email' })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email);
  }

  @Post('reset-password')
  @ApiOperation({ summary: 'Reset password with token' })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.token, dto.password);
  }

  @Post('refresh-token')
  @ApiOperation({ summary: 'Refresh access token (with rotation)' })
  async refreshToken(@Body() body: { refreshToken: string }) {
    return this.authService.refreshToken(body.refreshToken);
  }

  @Post('early-access/login-as')
  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  @ApiOperation({ summary: 'Super user signs in as an EARLY_ACCESS member of a family they manage' })
  async loginAsEarlyAccess(
    @Body() body: { nodeId: string; slug?: string },
    @Req() req: Request,
  ) {
    const superUserId = (req.user as { id: string }).id;
    return this.authService.loginAsEarlyAccessNode(superUserId, body.nodeId, body.slug, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('early-access/login-as-person')
  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  @ApiOperation({ summary: 'Super user signs in as an EARLY_ACCESS account linked to a graph person (F3-08)' })
  async loginAsEarlyAccessPerson(
    @Body() body: { personId: string },
    @Req() req: Request,
  ) {
    const superUserId = (req.user as { id: string }).id;
    return this.authService.loginAsEarlyAccessPerson(superUserId, body.personId, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('logout')
  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @ApiOperation({ summary: 'Logout and invalidate refresh token' })
  async logout(@Body() body: { refreshToken: string }) {
    return this.authService.logout(body.refreshToken);
  }

  // ─── GOOGLE OAUTH ─────────────────────────────────────────

  @Get('google')
  @UseGuards(AuthGuard('google'))
  @ApiOperation({ summary: 'Initiate Google OAuth login' })
  async googleAuth() {
    // Guard redirects to Google
  }

  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  @ApiOperation({ summary: 'Google OAuth callback' })
  async googleAuthCallback(@Req() req: Request, @Res() res: Response) {
    const result = await this.authService.googleLogin(req.user as any);
    const webUrl = this.configService.get<string>('WEB_URL', 'http://localhost:3000');
    const params = new URLSearchParams({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      user: JSON.stringify(result.user),
    });
    return res.redirect(`${webUrl}/google/callback?${params.toString()}`);
  }
}
