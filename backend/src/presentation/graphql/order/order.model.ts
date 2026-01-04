import { Field, Float, ID, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class OrderModel {
  @Field(() => ID)
  id!: string;

  @Field()
  orderNumber!: string;

  @Field()
  status!: string;

  @Field(() => Float)
  totalAmount!: number;

  @Field({ nullable: true })
  customerId?: string;

  @Field()
  createdAt!: Date;

  @Field()
  updatedAt!: Date;
}































