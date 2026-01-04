import { Field, Float, InputType } from '@nestjs/graphql';
import { IsNumber, IsOptional, IsString, Min } from 'class-validator';

@InputType()
export class CreateOrderInput {
  @Field()
  @IsString()
  orderNumber!: string;

  @Field(() => Float)
  @IsNumber()
  @Min(0)
  totalAmount!: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  customerId?: string;
}































