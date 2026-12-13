import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentCommerce } from '../auth/decorators/current-commerce.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  LedgerService,
  type CreateRecurringChargeInput,
  type UpdateRecurringChargeInput,
} from './ledger.service.js';

@Controller()
export class LedgerController {
  constructor(private readonly ledgerService: LedgerService) {}

  @Get('recurring-charges')
  @Roles('MERCHANT')
  listRecurringCharges(@CurrentCommerce('id') commerceId: string) {
    return this.ledgerService.listRecurringCharges(commerceId);
  }

  @Post('recurring-charges')
  @Roles('MERCHANT')
  createRecurringCharge(
    @CurrentCommerce('id') commerceId: string,
    @Body() body: CreateRecurringChargeInput,
  ) {
    return this.ledgerService.createRecurringCharge(commerceId, body);
  }

  @Patch('recurring-charges/:id')
  @Roles('MERCHANT')
  updateRecurringCharge(
    @CurrentCommerce('id') commerceId: string,
    @Param('id') id: string,
    @Body() body: UpdateRecurringChargeInput,
  ) {
    return this.ledgerService.updateRecurringCharge(commerceId, id, body);
  }

  @Post('recurring-charges/:id/record')
  @Roles('MERCHANT')
  recordRecurringCharge(
    @CurrentCommerce('id') commerceId: string,
    @Param('id') id: string,
    @Body() body: { amount?: number },
  ) {
    return this.ledgerService.recordRecurringCharge(
      commerceId,
      id,
      body?.amount,
    );
  }

  @Delete('recurring-charges/:id')
  @Roles('MERCHANT')
  deleteRecurringCharge(
    @CurrentCommerce('id') commerceId: string,
    @Param('id') id: string,
  ) {
    return this.ledgerService.deleteRecurringCharge(commerceId, id);
  }

  @Get('ledger/register')
  @Roles('MERCHANT')
  getRegister(
    @CurrentCommerce('id') commerceId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('type') type?: string,
    @Query('limit') limit?: string,
  ) {
    return this.ledgerService.getRegister(commerceId, {
      startDate,
      endDate,
      type,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('ledger/result-curve')
  @Roles('MERCHANT')
  getResultCurve(
    @CurrentCommerce('id') commerceId: string,
    @Query('period') period?: string,
  ) {
    return this.ledgerService.getResultCurve(commerceId, period || '30d');
  }
}
