import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { OrderApplicationService } from '../../../application/order/order.application-service';
import { OrderModel } from './order.model';
import { CreateOrderInput } from './order.inputs';

function mapToModel(order: {
  id: { getValue(): string };
  orderNumber: string;
  status: { getValue(): string };
  totalAmount: { getAmount(): number };
  customerId?: string;
  createdAt: Date;
  updatedAt: Date;
}): OrderModel {
  return {
    id: order.id.getValue(),
    orderNumber: order.orderNumber,
    status: order.status.getValue(),
    totalAmount: order.totalAmount.getAmount(),
    customerId: order.customerId,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

@Resolver(() => OrderModel)
export class OrderResolver {
  constructor(private readonly orderService: OrderApplicationService) {}

  @Query(() => [OrderModel])
  async orders(): Promise<OrderModel[]> {
    const orders = await this.orderService.listOrders();
    return orders.map(mapToModel);
  }

  @Mutation(() => OrderModel)
  async createOrder(@Args('input') input: CreateOrderInput): Promise<OrderModel> {
    const created = await this.orderService.createOrder(input);
    return mapToModel(created);
  }

  @Mutation(() => OrderModel)
  async confirmOrder(@Args('id', { type: () => ID }) id: string): Promise<OrderModel> {
    const updated = await this.orderService.confirmOrder(id);
    return mapToModel(updated);
  }

  @Mutation(() => OrderModel)
  async cancelOrder(@Args('id', { type: () => ID }) id: string): Promise<OrderModel> {
    const updated = await this.orderService.cancelOrder(id);
    return mapToModel(updated);
  }

  @Mutation(() => Boolean)
  async deleteOrder(@Args('id', { type: () => ID }) id: string): Promise<boolean> {
    await this.orderService.deleteOrder(id);
    return true;
  }
}































