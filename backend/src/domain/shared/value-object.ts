/**
 * Base class for value objects in DDD architecture
 * Value objects are immutable and compared by value
 */
export abstract class ValueObject {
  public equals(other: ValueObject): boolean {
    if (other === null || other === undefined) {
      return false;
    }
    if (this.constructor !== other.constructor) {
      return false;
    }
    return this.equalsCore(other);
  }

  protected abstract equalsCore(other: ValueObject): boolean;
}






























