import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../infrastructure/prisma/prisma.module';
import { StateLogController } from './state-log.controller';
import { StateLogService } from './state-log.service';

@Module({
  imports: [PrismaModule],
  controllers: [StateLogController],
  providers: [StateLogService],
})
export class StateLogModule {}


























