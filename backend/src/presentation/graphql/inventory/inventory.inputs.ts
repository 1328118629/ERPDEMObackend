import { InputType, Field } from '@nestjs/graphql';

@InputType()
export class CreateInventoryItemInput {
  @Field()
  sku: string;

  @Field()
  name: string;

  @Field({ nullable: true })
  description?: string;

  @Field()
  quantity: number;

  @Field()
  unitPrice: number;

  @Field({ nullable: true })
  category?: string;

  @Field({ nullable: true })
  warehouseId?: string;
}





























