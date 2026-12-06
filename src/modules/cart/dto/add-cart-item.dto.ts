import { IsNotEmpty, IsString, IsOptional, IsInt, Min, Max, MaxLength } from 'class-validator';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

export class AddCartItemDto {
  @Trim()
  @IsNotEmpty({ message: 'productId is required' })
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  productId: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(50)
  size?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(50)
  trialSize?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(50)
  color?: string;

  @IsOptional()
  @IsInt()
  @Min(1, { message: 'Quantity must be at least 1' })
  @Max(50, { message: 'Quantity cannot exceed 50 per item' })
  quantity?: number;
}
