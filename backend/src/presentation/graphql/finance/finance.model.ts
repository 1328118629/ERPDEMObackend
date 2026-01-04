import { ObjectType, Field, ID } from '@nestjs/graphql';

@ObjectType()
export class FinancialTransaction {
  @Field(() => ID)
  id: string;

  @Field()
  type: string; // INCOME or EXPENSE

  @Field()
  amount: number;

  @Field()
  description: string;

  @Field()
  date: Date;

  @Field({ nullable: true })
  orderId?: string;

  @Field()
  createdAt: Date;
}





























