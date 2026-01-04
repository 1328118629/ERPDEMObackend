import { DomainEvent } from '../types';

type EventHandler = (event: DomainEvent) => Promise<void>;

/**
 * 🚌 Event Bus (事件总线) - Hardened Version
 * 
 * 职责：
 * 1. 负责在不同有界上下文之间传递领域事件，实现解耦。
 * 2. 🛡️ 包含错误隔离机制，防止单个 Handler 崩溃导致事件链中断。
 */
class EventBus {
  private static instance: EventBus;
  private handlers: Map<string, EventHandler[]> = new Map();

  private constructor() {}

  public static getInstance(): EventBus {
    if (!EventBus.instance) {
      EventBus.instance = new EventBus();
    }
    return EventBus.instance;
  }

  public subscribe(eventName: string, handler: EventHandler): void {
    if (!this.handlers.has(eventName)) {
      this.handlers.set(eventName, []);
    }
    this.handlers.get(eventName)!.push(handler);
    console.log(`[EventBus] Subscribed to ${eventName}`);
  }

  /**
   * Publish an event safely.
   * If one handler fails, it logs the error but DOES NOT stop other handlers.
   */
  public async publish(event: DomainEvent): Promise<void> {
    console.groupCollapsed(`[EventBus] 📢 ${event.eventName}`);
    console.log('Payload:', event.payload);
    
    const handlers = this.handlers.get(event.eventName);
    if (handlers) {
      // 🛡️ Resilience: Execute all handlers, catch individual errors
      const results = await Promise.allSettled(handlers.map(h => h(event)));
      
      results.forEach((result, index) => {
          if (result.status === 'rejected') {
              console.error(`❌ Handler #${index + 1} failed for ${event.eventName}:`, result.reason);
              // TODO: Push to Dead Letter Queue (DLQ) for retry
          } else {
              console.log(`✅ Handler #${index + 1} succeeded.`);
          }
      });
    } else {
        console.warn(`⚠️ No subscribers for ${event.eventName}`);
    }
    console.groupEnd();
  }

  // Helper to publish all events from an aggregate
  public async publishAggregateEvents(aggregate: { domainEvents: DomainEvent[], clearDomainEvents: () => void }) {
    if (aggregate.domainEvents.length === 0) return;
    
    // Copy array to prevent mutation issues during async
    const events = [...aggregate.domainEvents];
    aggregate.clearDomainEvents();

    for (const event of events) {
      await this.publish(event);
    }
  }
}

export const eventBus = EventBus.getInstance();