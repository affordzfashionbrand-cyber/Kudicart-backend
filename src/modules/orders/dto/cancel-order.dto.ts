import { IsOptional, IsString, IsInt, MaxLength, Min } from 'class-validator';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

export class CancelOrderDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NOTE_MAX)
  reason?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}
