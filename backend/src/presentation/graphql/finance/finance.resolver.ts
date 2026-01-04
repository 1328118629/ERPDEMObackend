import { Resolver, Query, Mutation, Args } from '@nestjs/graphql';
import { FinancialTransaction } from './finance.model';
import { CreateFinancialTransactionInput } from './finance.inputs';

@Resolver(() => FinancialTransaction)
export class FinanceResolver {
  @Query(() => [FinancialTransaction], { name: 'financialTransactions' })
  async getFinancialTransactions(): Promise<FinancialTransaction[]> {
    // TODO: Implement with FinanceApplicationService
    return [];
  }

  @Query(() => FinancialTransaction, { name: 'financialTransaction' })
  async getFinancialTransaction(@Args('id') id: string): Promise<FinancialTransaction | null> {
    // TODO: Implement with FinanceApplicationService
    return null;
  }

  @Mutation(() => FinancialTransaction)
  async createFinancialTransaction(
    @Args('input') input: CreateFinancialTransactionInput
  ): Promise<FinancialTransaction> {
    // TODO: Implement with FinanceApplicationService
    throw new Error('Not implemented yet');
  }
}





























