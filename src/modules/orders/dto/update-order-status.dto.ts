import { IsNotEmpty, IsIn, IsOptional, IsString, IsInt, MaxLength, Min } from 'class-validator';
import {
  CANONICAL_ORDER_STATUSES,
  OrderStatus,
} from '../../../common/contracts/order-contracts';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

export class UpdateOrderStatusDto {
  @IsNotEmpty({ message: 'status is required' })
  @IsIn([...CANONICAL_ORDER_STATUSES])
  status: OrderStatus;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NOTE_MAX)
  note?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}
