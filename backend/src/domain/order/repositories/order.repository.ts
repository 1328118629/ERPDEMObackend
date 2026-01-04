import { Order } from '../entities/order.entity';
import { OrderId } from '../value-objects/order-id';
import { OrderStatus } from '../value-objects/order-status';

/**
 * Repository contract for Order aggregate.
 * Domain layer depends only on this interface (DIP).
 */
export interface OrderRepository {
  findById(id: OrderId): Promise<Order | null>;
  findAll(): Promise<Order[]>;
  create(order: Order): Promise<Order>;
  updateStatus(id: OrderId, status: OrderStatus): Promise<Order>;
  delete(id: OrderId): Promise<void>;
}































