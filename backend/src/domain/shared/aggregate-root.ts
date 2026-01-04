/**
 * Base class for aggregate roots in DDD architecture
 * All aggregate roots should extend this class
 */
export abstract class AggregateRoot<T> {
  protected readonly _id: T;
  private _domainEvents: DomainEvent[] = [];

  constructor(id: T) {
    this._id = id;
  }

  get id(): T {
    return this._id;
  }

  protected registerEvent(event: DomainEvent): void {
    this._domainEvents.push(event);
  }

  public getDomainEvents(): DomainEvent[] {
    return [...this._domainEvents];
  }

  public clearDomainEvents(): void {
    this._domainEvents = [];
  }
}

export interface DomainEvent {
  occurredOn: Date;
  getAggregateId(): string;
}






























