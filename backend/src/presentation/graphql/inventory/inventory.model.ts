import { ObjectType, Field, ID } from '@nestjs/graphql';

@ObjectType()
export class InventoryItem {
  @Field(() => ID)
  id: string;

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

  @Field()
  createdAt: Date;

  @Field()
  updatedAt: Date;
}





























