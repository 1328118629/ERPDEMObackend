import { INestApplication, Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private isConnected = false;

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.isConnected = true;
      this.logger.log('Database connected successfully');
    } catch (error) {
      this.logger.warn('Failed to connect to database. Service will continue without database connection.');
      this.logger.warn(`Error: ${error.message}`);
      this.isConnected = false;
      // Don't throw - allow service to start without database
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.isConnected) {
      try {
        await this.$disconnect();
        this.logger.log('Database disconnected');
      } catch (error) {
        this.logger.warn('Error disconnecting from database:', error.message);
      }
    }
  }

  async enableShutdownHooks(app: INestApplication): Promise<void> {
    process.on('beforeExit', async () => {
      await app.close();
    });
  }

  get connected(): boolean {
    return this.isConnected;
  }
}




