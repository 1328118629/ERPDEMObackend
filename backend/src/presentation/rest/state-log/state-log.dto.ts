import { IsIn, IsNotEmpty, IsObject, IsOptional, IsString, ValidateNested, IsNumber } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateStateLogDto {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsString()
  @IsNotEmpty()
  eventType!: string;

  @IsString()
  @IsNotEmpty()
  domainId!: string;

  @IsString()
  @IsNotEmpty()
  traceToken!: string;

  @IsString()
  @IsNotEmpty()
  subjectId!: string;

  @IsOptional()
  @IsString()
  causalParent?: string;

  @IsOptional()
  @IsString()
  triggerEventId?: string;

  @IsOptional()
  @IsString()
  gateTraceId?: string;

  @IsObject()
  decisionOutput!: Record<string, unknown>;

  @IsNumber()
  confidence!: number;

  @IsString()
  @IsNotEmpty()
  occurredOn!: string; // ISO string

  @IsOptional()
  @IsIn(['SUGGESTED', 'PENDING', 'COMMITTED', 'REJECTED', 'EXCEPTION'])
  status?: 'SUGGESTED' | 'PENDING' | 'COMMITTED' | 'REJECTED' | 'EXCEPTION';

  @IsOptional()
  @IsString()
  policyVersion?: string;
}

export class StateLogQueryDto {
  @IsOptional()
  @IsString()
  traceToken?: string;

  @IsOptional()
  @IsString()
  subjectId?: string;

  @IsOptional()
  @IsString()
  eventType?: string;

  @IsOptional()
  @IsString()
  domainId?: string;

  @IsOptional()
  @IsString()
  cursorBefore?: string; // ISO string

  @IsOptional()
  @Type(() => Number)
  limit?: number;
}


























