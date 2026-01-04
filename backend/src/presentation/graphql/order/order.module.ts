import { Module } from '@nestjs/common';
import { OrderApplicationService } from '../../../application/order/order.application-service';
import { PrismaOrderRepository } from '../../../infrastructure/persistence/order/prisma-order.repository';
import { OrderResolver } from './order.resolver';

@Module({
  providers: [
    OrderResolver,
    OrderApplicationService,
    // Provide repository via concrete Prisma implementation
    { provide: 'OrderRepository', useClass: PrismaOrderRepository },
    // PrismaOrderRepository depends on PrismaService (from PrismaModule global)
    PrismaOrderRepository,
    // Bridge interface token -> constructor injection type
    {
      provide: OrderApplicationService,
      useFactory: (repo: PrismaOrderRepository) => new OrderApplicationService(repo),
      inject: [PrismaOrderRepository],
    },
  ],
})
export class OrderModule {}































