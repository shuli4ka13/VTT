import { Body, Controller, Delete, Get, Headers, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import { api } from '@vtt/schema';
import type { ModuleAssetRequest, ModuleDraftRequest } from '@vtt/schema';
import { AuthService } from '../auth/auth.service.ts';
import { bearer } from '../auth/auth.controller.ts';
import { ZodValidationPipe } from '../common/zod.pipe.ts';
import { ModulesService } from './modules.service.ts';

const idOf = (author: string, name: string): string => `${author}/${name}`;

@Controller()
export class ModulesController {
  constructor(
    @Inject(ModulesService) private readonly modules: ModulesService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  private async viewer(header?: string): Promise<string | undefined> {
    try {
      return (await this.auth.whoIs(bearer(header))).userId;
    } catch {
      return undefined;
    }
  }

  @Get('modules')
  catalog(@Query('point') point?: string, @Query('system') system?: string, @Query('systemN') systemN?: string) {
    const n = Number(systemN);
    return this.modules.catalog(point || undefined, system || undefined, systemN && Number.isInteger(n) && n >= 0 ? n : undefined);
  }

  @Get('modules/mine')
  async mine(@Headers('authorization') header?: string) {
    const { userId } = await this.auth.whoIs(bearer(header));
    return this.modules.mine(userId);
  }

  @Put('modules')
  async save(@Body(new ZodValidationPipe(api.moduleDraftRequest)) body: ModuleDraftRequest, @Headers('authorization') header?: string) {
    const { userId } = await this.auth.whoIs(bearer(header));
    return this.modules.saveDraft(userId, body.manifest);
  }

  @Get('modules/:author/:name')
  async page(@Param('author') author: string, @Param('name') name: string, @Headers('authorization') header?: string) {
    return this.modules.page(idOf(author, name), await this.viewer(header));
  }

  @Post('modules/:author/:name/assets')
  async asset(
    @Param('author') author: string, @Param('name') name: string,
    @Body(new ZodValidationPipe(api.moduleAssetRequest)) body: ModuleAssetRequest,
    @Headers('authorization') header?: string,
  ) {
    const { userId } = await this.auth.whoIs(bearer(header));
    return this.modules.putAsset(userId, idOf(author, name), body);
  }

  @Post('modules/:author/:name/publish')
  async publish(@Param('author') author: string, @Param('name') name: string, @Headers('authorization') header?: string) {
    const { userId } = await this.auth.whoIs(bearer(header));
    return this.modules.publish(userId, idOf(author, name));
  }

  @Get('modules/:author/:name/:version')
  manifest(@Param('author') author: string, @Param('name') name: string, @Param('version') version: string) {
    return this.modules.manifest(idOf(author, name), version);
  }

  @Delete('modules/:author/:name/:version')
  async withdraw(@Param('author') author: string, @Param('name') name: string, @Param('version') version: string, @Headers('authorization') header?: string) {
    const { userId } = await this.auth.whoIs(bearer(header));
    this.modules.withdraw(userId, idOf(author, name), version);
    return { ok: true };
  }

  @Get('m/:hash')
  file(@Param('hash') hash: string, @Res() res: { set(headers: Record<string, string>): void; send(body: Buffer): void }) {
    const found = this.modules.asset(hash);
    const type = found.type === 'lottie' ? 'application/json' : found.type;
    res.set({
      'Content-Type': type,
      'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    res.send(Buffer.from(found.bytes));
  }
}
