import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { CreateStateLogDto, StateLogQueryDto } from './state-log.dto';
import { Prisma } from '@prisma/client';

function safeDate(iso: string): Date {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) throw new Error('occurredOn must be a valid ISO date string.');
  return d;
}

function safeLimit(n: unknown): number {
  const x = Number(n);
  if (!Number.isFinite(x)) return 200;
  return Math.max(1, Math.min(2000, Math.floor(x)));
}

@Injectable()
export class StateLogService {
  constructor(private readonly prisma: PrismaService) {}

  // In-memory fallback for environments without a reachable database.
  // Why: the demo UI should keep working even if Postgres isn't installed yet.
  private memory: Array<{
    id: string;
    eventType: string;
    domainId: string;
    traceToken: string;
    subjectId: string;
    causalParent: string | null;
    triggerEventId: string | null;
    gateTraceId: string | null;
    decisionOutput: Prisma.InputJsonValue;
    confidence: number;
    occurredOn: Date;
    status: string;
    policyVersion: string | null;
  }> = [];

  async create(dto: CreateStateLogDto) {
    const occurredOn = safeDate(dto.occurredOn);
    const confidence = Math.max(0, Math.min(1, Number(dto.confidence)));

    const row = {
      id: dto.id,
      eventType: dto.eventType,
      domainId: dto.domainId,
      traceToken: dto.traceToken,
      subjectId: dto.subjectId,
      causalParent: dto.causalParent || null,
      triggerEventId: dto.triggerEventId || null,
      gateTraceId: dto.gateTraceId || null,
      decisionOutput: dto.decisionOutput as Prisma.InputJsonValue,
      confidence,
      occurredOn,
      status: dto.status || 'PENDING',
      policyVersion: dto.policyVersion || null,
    };

    if (!this.prisma.connected) {
      // Idempotency: overwrite by id.
      const idx = this.memory.findIndex((x) => x.id === row.id);
      if (idx >= 0) this.memory[idx] = row;
      else this.memory.push(row);
      return row;
    }

    try {
      return await this.prisma.stateLog.create({ data: row });
    } catch {
      const idx = this.memory.findIndex((x) => x.id === row.id);
      if (idx >= 0) this.memory[idx] = row;
      else this.memory.push(row);
      return row;
    }
  }

  async list(query: StateLogQueryDto) {
    const limit = safeLimit(query.limit);
    const cursorBefore = query.cursorBefore ? safeDate(query.cursorBefore) : null;

    if (!this.prisma.connected) {
      const out = this.memory
        .filter((r) => (query.traceToken ? r.traceToken === query.traceToken : true))
        .filter((r) => (query.subjectId ? r.subjectId === query.subjectId : true))
        .filter((r) => (query.eventType ? r.eventType === query.eventType : true))
        .filter((r) => (query.domainId ? r.domainId === query.domainId : true))
        .filter((r) => (cursorBefore ? r.occurredOn.getTime() < cursorBefore.getTime() : true))
        .sort((a, b) => b.occurredOn.getTime() - a.occurredOn.getTime())
        .slice(0, limit);
      return out;
    }

    try {
      return await this.prisma.stateLog.findMany({
        where: {
          traceToken: query.traceToken ? String(query.traceToken) : undefined,
          subjectId: query.subjectId ? String(query.subjectId) : undefined,
          eventType: query.eventType ? String(query.eventType) : undefined,
          domainId: query.domainId ? String(query.domainId) : undefined,
          occurredOn: cursorBefore ? { lt: cursorBefore } : undefined,
        },
        orderBy: { occurredOn: 'desc' },
        take: limit,
      });
    } catch {
      const out = this.memory
        .filter((r) => (query.traceToken ? r.traceToken === query.traceToken : true))
        .filter((r) => (query.subjectId ? r.subjectId === query.subjectId : true))
        .filter((r) => (query.eventType ? r.eventType === query.eventType : true))
        .filter((r) => (query.domainId ? r.domainId === query.domainId : true))
        .filter((r) => (cursorBefore ? r.occurredOn.getTime() < cursorBefore.getTime() : true))
        .sort((a, b) => b.occurredOn.getTime() - a.occurredOn.getTime())
        .slice(0, limit);
      return out;
    }
  }

  async recentTraces(limit = 20) {
    const take = safeLimit(limit);
    const rows = !this.prisma.connected
      ? this.memory
          .slice()
          .sort((a, b) => b.occurredOn.getTime() - a.occurredOn.getTime())
          .slice(0, take)
          .map((r) => ({ traceToken: r.traceToken, occurredOn: r.occurredOn }))
      : await this.prisma.stateLog.findMany({
          select: { traceToken: true, occurredOn: true },
          orderBy: { occurredOn: 'desc' },
          take,
        });
    const uniq: string[] = [];
    for (const r of rows) {
      const tt = String(r.traceToken || '').trim();
      if (!tt) continue;
      if (!uniq.includes(tt)) uniq.push(tt);
    }
    return uniq.slice(0, Math.max(1, Math.min(50, limit)));
  }
}


