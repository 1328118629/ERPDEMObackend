import { ValueObject } from '../../shared/value-object';

export class Money extends ValueObject {
  private readonly _amount: number;
  private readonly _currency: string;

  private constructor(amount: number, currency: string = 'USD') {
    super();
    if (amount < 0) {
      throw new Error('Money amount cannot be negative');
    }
    this._amount = Math.round(amount * 100) / 100; // Round to 2 decimal places
    this._currency = currency;
  }

  public static of(amount: number, currency?: string): Money {
    return new Money(amount, currency);
  }

  public static zero(currency?: string): Money {
    return new Money(0, currency);
  }

  public getAmount(): number {
    return this._amount;
  }

  public getCurrency(): string {
    return this._currency;
  }

  public add(other: Money): Money {
    if (this._currency !== other._currency) {
      throw new Error('Cannot add money with different currencies');
    }
    return new Money(this._amount + other._amount, this._currency);
  }

  public subtract(other: Money): Money {
    if (this._currency !== other._currency) {
      throw new Error('Cannot subtract money with different currencies');
    }
    return new Money(this._amount - other._amount, this._currency);
  }

  public multiply(factor: number): Money {
    return new Money(this._amount * factor, this._currency);
  }

  public isGreaterThan(other: Money): boolean {
    if (this._currency !== other._currency) {
      throw new Error('Cannot compare money with different currencies');
    }
    return this._amount > other._amount;
  }

  protected equalsCore(other: ValueObject): boolean {
    const otherMoney = other as Money;
    return this._amount === otherMoney._amount && this._currency === otherMoney._currency;
  }

  public toString(): string {
    return `${this._currency} ${this._amount.toFixed(2)}`;
  }
}






























