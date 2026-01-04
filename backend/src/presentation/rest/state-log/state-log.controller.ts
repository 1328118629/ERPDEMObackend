import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CreateStateLogDto, StateLogQueryDto } from './state-log.dto';
import { StateLogService } from './state-log.service';

@Controller('api/state-logs')
export class StateLogController {
  constructor(private readonly service: StateLogService) {}

  @Get()
  async list(@Query() q: StateLogQueryDto) {
    return await this.service.list(q);
  }

  @Get('recent-traces')
  async recentTraces(@Query('limit') limit?: string) {
    return await this.service.recentTraces(limit ? Number(limit) : 20);
  }

  @Post()
  async create(@Body() dto: CreateStateLogDto) {
    return await this.service.create(dto);
  }
}


























