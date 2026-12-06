import { IsNotEmpty, IsString, IsOptional, MaxLength, Matches } from 'class-validator';
import { Trim, VALIDATION_LIMITS, VALIDATION_PATTERNS } from '../../../common/validation/validation.constants';

export class BookSlotDto {
  @Trim()
  @IsNotEmpty({ message: 'Slot ID is required' })
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  slotId: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Matches(VALIDATION_PATTERNS.DATE_YYYYMMDD, { message: 'dateKey must be in YYYY-MM-DD format' })
  dateKey?: string;
}

export class CancelSlotDto {
  @Trim()
  @IsNotEmpty({ message: 'Slot ID is required' })
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  slotId: string;
}
