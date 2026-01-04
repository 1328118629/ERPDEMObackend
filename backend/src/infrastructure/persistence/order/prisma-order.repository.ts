import { Injectable } from '@nestjs/common';
import { Order as PrismaOrder } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { Order } from '../../../domain/order/entities/order.entity';
import { OrderRepository } from '../../../domain/order/repositories/order.repository';
import { Money } from '../../../domain/order/value-objects/money';
import { OrderId } from '../../../domain/order/value-objects/order-id';
import { OrderStatus } from '../../../domain/order/value-objects/order-status';

function mapToDomain(prismaOrder: PrismaOrder): Order {
  const order = new Order(
    OrderId.of(prismaOrder.id),
    prismaOrder.orderNumber,
    OrderStatus.from(prismaOrder.status),
    Money.of(Number(prismaOrder.totalAmount)),
    prismaOrder.customerId ?? undefined,
    prismaOrder.createdAt,
    prismaOrder.updatedAt
  );

  return order;
}

@Injectable()
export class PrismaOrderRepository implements OrderRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: OrderId): Promise<Order | null> {
    const found = await this.prisma.order.findUnique({ where: { id: id.getValue() } });
    return found ? mapToDomain(found) : null;
  }

  async findAll(): Promise<Order[]> {
    const rows = await this.prisma.order.findMany({ orderBy: { createdAt: 'desc' } });
    return rows.map(mapToDomain);
  }

  async create(order: Order): Promise<Order> {
    const created = await this.prisma.order.create({
      data: {
        id: order.id.getValue(),
        orderNumber: order.orderNumber,
        status: order.status.getValue(),
        totalAmount: order.totalAmount.getAmount(),
        customerId: order.customerId ?? null,
      },
    });
    return mapToDomain(created);
  }

  async updateStatus(id: OrderId, status: OrderStatus): Promise<Order> {
    const updated = await this.prisma.order.update({
      where: { id: id.getValue() },
      data: { status: status.getValue() },
    });
    return mapToDomain(updated);
  }

  async delete(id: OrderId): Promise<void> {
    await this.prisma.order.delete({ where: { id: id.getValue() } });
  }
}


