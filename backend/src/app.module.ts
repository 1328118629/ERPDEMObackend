import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { join } from 'path';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { OrderModule } from './presentation/graphql/order/order.module';
import { InventoryModule } from './presentation/graphql/inventory/inventory.module';
import { FinanceModule } from './presentation/graphql/finance/finance.module';
import { HealthModule } from './presentation/rest/health/health.module';
import { StateLogModule } from './presentation/rest/state-log/state-log.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: join(process.cwd(), 'src/schema.gql'),
      sortSchema: true,
      playground: true,
    }),
    PrismaModule,
    HealthModule,
    StateLogModule,
    OrderModule,
    InventoryModule,
    FinanceModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}

