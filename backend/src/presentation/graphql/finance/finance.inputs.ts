import { InputType, Field } from '@nestjs/graphql';

@InputType()
export class CreateFinancialTransactionInput {
  @Field()
  type: string; // INCOME or EXPENSE

  @Field()
  amount: number;

  @Field()
  description: string;

  @Field({ nullable: true })
  orderId?: string;
}





























