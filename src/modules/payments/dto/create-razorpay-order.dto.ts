import { IsNotEmpty, IsNumber, IsPositive, IsOptional, IsString, Max, MaxLength } from 'class-validator';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

export class CreateRazorpayOrderDto {
  @IsNotEmpty({ message: 'amount is required' })
  @IsNumber()
  @IsPositive({ message: 'amount must be a positive number' })
  @Max(1000000, { message: 'amount cannot exceed 1,000,000' })
  amount: number;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  orderId?: string;
}
