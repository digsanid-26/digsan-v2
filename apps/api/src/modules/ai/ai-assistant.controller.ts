import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AiAssistantService } from './ai-assistant.service';

/** Asisten Digsan (AI-23) — anggota 18+, kredit dipotong per pesan lewat gateway. */
@ApiTags('AI Assistant')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('ai/assistant')
export class AiAssistantController {
  constructor(private readonly assistant: AiAssistantService) {}

  @Get('eligibility')
  @ApiOperation({ summary: 'Apakah anggota boleh memakai asisten (18+)' })
  async eligibility(@CurrentUser('id') userId: string) {
    try { await this.assistant.assertEligible(userId); return { eligible: true }; } catch (e) {
      return { eligible: false, message: (e as Error).message };
    }
  }

  @Post('chat')
  @ApiOperation({ summary: 'Kirim pesan — bantuan aplikasi (RAG) atau teman silsilah (alat baca-saja)' })
  chat(@CurrentUser('id') userId: string, @Body() body: { threadId?: string; message?: string }) {
    return this.assistant.chat(userId, body);
  }

  @Get('threads')
  threads(@CurrentUser('id') userId: string) { return this.assistant.threads(userId); }

  @Get('threads/:id')
  messages(@CurrentUser('id') userId: string, @Param('id') id: string) { return this.assistant.messages(userId, id); }

  @Delete('threads/:id')
  @ApiOperation({ summary: 'Hapus satu percakapan' })
  deleteThread(@CurrentUser('id') userId: string, @Param('id') id: string) { return this.assistant.deleteThread(userId, id); }

  @Delete('threads')
  @ApiOperation({ summary: 'Hapus seluruh riwayat percakapan' })
  deleteAll(@CurrentUser('id') userId: string) { return this.assistant.deleteAll(userId); }
}
