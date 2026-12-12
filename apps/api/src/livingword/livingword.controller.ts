import { Body, Controller, Delete, Get, Header, Headers, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';
import { LivingWordService } from './livingword.service';
class TeachingDto {
  @IsString() @MaxLength(200) title!: string;
  @IsOptional() @IsString() @MaxLength(10000) description?: string;
  @IsOptional() @IsIn(['direct', 'youtube']) provider?: string;
  @IsString() @MaxLength(2048) mediaUrl!: string;
  @IsIn(['en', 'fr']) locale!: string;
  @IsIn(['audio', 'video']) kind!: string;
  @IsString() @MaxLength(200) speaker!: string;
  @IsString() @MaxLength(1000) attribution!: string;
  @IsOptional() @IsString() @MaxLength(100000) transcript?: string;
  @IsString() @MaxLength(1000) rightsReference!: string;
  @IsBoolean() publish!: boolean;
}
class ProgressDto {
  @IsNumber() positionSeconds!: number;
  @IsOptional() @IsNumber() durationSeconds?: number;
  @IsOptional() @IsBoolean() completed?: boolean;
}
@ApiTags('livingword') @Controller('livingword')
export class LivingWordController {
  constructor(private readonly library: LivingWordService) {}
  @Get() list(@Query('locale') locale?: string, @Query('q') q?: string, @Query('page') page?: string) { return this.library.list(locale, q, page); }
  @Get('editor') @ApiBearerAuth() @Header('Cache-Control', 'no-store') drafts(@Headers('authorization') auth?: string) { return this.library.drafts(auth); }
  @Post('editor') @ApiBearerAuth() create(@Headers('authorization') auth: string | undefined, @Body() dto: TeachingDto) { return this.library.save(auth, undefined, dto); }
  @Post('editor/recheck-youtube') @ApiBearerAuth() recheckAll(@Headers('authorization') auth: string | undefined) { return this.library.recheck(auth); }
  @Put('editor/:id') @ApiBearerAuth() update(@Headers('authorization') auth: string | undefined, @Param('id') id: string, @Body() dto: TeachingDto) { return this.library.save(auth, id, dto); }
  @Post('editor/:id/unpublish') @ApiBearerAuth() unpublish(@Headers('authorization') auth: string | undefined, @Param('id') id: string) { return this.library.unpublish(auth, id); }
  @Post('editor/:id/recheck') @ApiBearerAuth() recheck(@Headers('authorization') auth: string | undefined, @Param('id') id: string) { return this.library.recheck(auth, id); }
  @Get('me/history') @ApiBearerAuth() @Header('Cache-Control', 'no-store') history(@Headers('authorization') auth?: string) { return this.library.history(auth); }
  @Get(':id/progress') @ApiBearerAuth() @Header('Cache-Control', 'no-store') progress(@Headers('authorization') auth: string | undefined, @Param('id') id: string) { return this.library.progress(auth, id); }
  @Put(':id/progress') @ApiBearerAuth() @Header('Cache-Control', 'no-store') saveProgress(@Headers('authorization') auth: string | undefined, @Param('id') id: string, @Body() dto: ProgressDto) { return this.library.saveProgress(auth, id, dto); }
  @Delete(':id/progress') @ApiBearerAuth() @Header('Cache-Control', 'no-store') clearProgress(@Headers('authorization') auth: string | undefined, @Param('id') id: string) { return this.library.clearProgress(auth, id); }
  @Get(':id') details(@Param('id') id: string) { return this.library.details(id); }
}
