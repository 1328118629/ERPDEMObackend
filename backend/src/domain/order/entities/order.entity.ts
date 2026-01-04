import { AggregateRoot } from '../../shared/aggregate-root';
import { OrderId } from '../value-objects/order-id';
import { Money } from '../value-objects/money';
import { OrderStatus } from '../value-objects/order-status';

export class Order extends AggregateRoot<OrderId> {
  private _orderNumber: string;
  private _status: OrderStatus;
  private _totalAmount: Money;
  private _customerId?: string;
  private _createdAt: Date;
  private _updatedAt: Date;

  constructor(
    id: OrderId,
    orderNumber: string,
    status: OrderStatus,
    totalAmount: Money,
    customerId?: string,
    createdAt?: Date,
    updatedAt?: Date
  ) {
    super(id);
    this._orderNumber = orderNumber;
    this._status = status;
    this._totalAmount = totalAmount;
    this._customerId = customerId;
    this._createdAt = createdAt ?? new Date();
    this._updatedAt = updatedAt ?? new Date();
  }

  get orderNumber(): string {
    return this._orderNumber;
  }

  get status(): OrderStatus {
    return this._status;
  }

  get totalAmount(): Money {
    return this._totalAmount;
  }

  get customerId(): string | undefined {
    return this._customerId;
  }

  get createdAt(): Date {
    return this._createdAt;
  }

  get updatedAt(): Date {
    return this._updatedAt;
  }

  public confirm(): void {
    if (!this._status.canBeConfirmed()) {
      throw new Error('Order cannot be confirmed in current status');
    }
    this._status = OrderStatus.confirmed();
    this._updatedAt = new Date();
  }

  public cancel(): void {
    if (!this._status.canBeCancelled()) {
      throw new Error('Order cannot be cancelled in current status');
    }
    this._status = OrderStatus.cancelled();
    this._updatedAt = new Date();
  }
}

