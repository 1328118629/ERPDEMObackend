import { ValueObject } from '../../shared/value-object';

export class OrderStatus extends ValueObject {
  private readonly _value: string;

  private constructor(value: string) {
    super();
    this._value = value;
  }

  public static from(value: string): OrderStatus {
    switch (value) {
      case 'PENDING':
        return OrderStatus.pending();
      case 'CONFIRMED':
        return OrderStatus.confirmed();
      case 'PROCESSING':
        return OrderStatus.processing();
      case 'SHIPPED':
        return OrderStatus.shipped();
      case 'DELIVERED':
        return OrderStatus.delivered();
      case 'CANCELLED':
        return OrderStatus.cancelled();
      default:
        throw new Error(`Invalid OrderStatus: ${value}`);
    }
  }

  public static pending(): OrderStatus {
    return new OrderStatus('PENDING');
  }

  public static confirmed(): OrderStatus {
    return new OrderStatus('CONFIRMED');
  }

  public static processing(): OrderStatus {
    return new OrderStatus('PROCESSING');
  }

  public static shipped(): OrderStatus {
    return new OrderStatus('SHIPPED');
  }

  public static delivered(): OrderStatus {
    return new OrderStatus('DELIVERED');
  }

  public static cancelled(): OrderStatus {
    return new OrderStatus('CANCELLED');
  }

  public getValue(): string {
    return this._value;
  }

  public canBeConfirmed(): boolean {
    return this._value === 'PENDING';
  }

  public canBeCancelled(): boolean {
    return this._value === 'PENDING' || this._value === 'CONFIRMED';
  }

  public canBeShipped(): boolean {
    return this._value === 'CONFIRMED' || this._value === 'PROCESSING';
  }

  protected equalsCore(other: ValueObject): boolean {
    return this._value === (other as OrderStatus)._value;
  }

  public toString(): string {
    return this._value;
  }
}

