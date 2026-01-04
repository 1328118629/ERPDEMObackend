import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Order } from '../../domain/order/entities/order.entity';
import { OrderRepository } from '../../domain/order/repositories/order.repository';
import { Money } from '../../domain/order/value-objects/money';
import { OrderId } from '../../domain/order/value-objects/order-id';
import { OrderStatus } from '../../domain/order/value-objects/order-status';

export interface CreateOrderCommand {
  orderNumber: string;
  totalAmount: number;
  customerId?: string;
}

@Injectable()
export class OrderApplicationService {
  constructor(private readonly orderRepository: OrderRepository) {}

  async listOrders(): Promise<Order[]> {
    return await this.orderRepository.findAll();
  }

  async createOrder(command: CreateOrderCommand): Promise<Order> {
    if (!command.orderNumber || command.orderNumber.trim().length === 0) {
      throw new BadRequestException('orderNumber is required');
    }
    if (Number.isNaN(command.totalAmount) || command.totalAmount < 0) {
      throw new BadRequestException('totalAmount must be a non-negative number');
    }

    const order = new Order(
      OrderId.generate(),
      command.orderNumber.trim(),
      OrderStatus.pending(),
      Money.of(command.totalAmount),
      command.customerId?.trim() || undefined
    );

    return await this.orderRepository.create(order);
  }

  async confirmOrder(id: string): Promise<Order> {
    const orderId = OrderId.of(id);
    const order = await this.orderRepository.findById(orderId);
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    order.confirm();
    return await this.orderRepository.updateStatus(orderId, order.status);
  }

  async cancelOrder(id: string): Promise<Order> {
    const orderId = OrderId.of(id);
    const order = await this.orderRepository.findById(orderId);
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    order.cancel();
    return await this.orderRepository.updateStatus(orderId, order.status);
  }

  async deleteOrder(id: string): Promise<void> {
    const orderId = OrderId.of(id);
    const existing = await this.orderRepository.findById(orderId);
    if (!existing) {
      throw new NotFoundException('Order not found');
    }
    await this.orderRepository.delete(orderId);
  }
}































