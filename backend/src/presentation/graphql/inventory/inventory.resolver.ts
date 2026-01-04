import { Resolver, Query, Mutation, Args } from '@nestjs/graphql';
import { InventoryItem } from './inventory.model';
import { CreateInventoryItemInput } from './inventory.inputs';

@Resolver(() => InventoryItem)
export class InventoryResolver {
  @Query(() => [InventoryItem], { name: 'inventoryItems' })
  async getInventoryItems(): Promise<InventoryItem[]> {
    // TODO: Implement with InventoryApplicationService
    return [];
  }

  @Query(() => InventoryItem, { name: 'inventoryItem' })
  async getInventoryItem(@Args('id') id: string): Promise<InventoryItem | null> {
    // TODO: Implement with InventoryApplicationService
    return null;
  }

  @Mutation(() => InventoryItem)
  async createInventoryItem(
    @Args('input') input: CreateInventoryItemInput
  ): Promise<InventoryItem> {
    // TODO: Implement with InventoryApplicationService
    throw new Error('Not implemented yet');
  }
}





























