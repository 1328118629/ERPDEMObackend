import { ValueObject } from '../../shared/value-object';
import { randomUUID } from 'crypto';

export class OrderId extends ValueObject {
  private readonly _value: string;

  private constructor(value: string) {
    super();
    this._value = value;
    this.validate();
  }

  public static of(value: string): OrderId {
    return new OrderId(value);
  }

  public static generate(): OrderId {
    return new OrderId(randomUUID());
  }

  public getValue(): string {
    return this._value;
  }

  private validate(): void {
    if (!this._value || this._value.trim().length === 0) {
      throw new Error('OrderId cannot be empty');
    }
  }

  protected equalsCore(other: ValueObject): boolean {
    return this._value === (other as OrderId)._value;
  }

  public toString(): string {
    return this._value;
  }
}

