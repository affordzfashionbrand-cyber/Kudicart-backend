import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsArray,
  IsObject,
  IsBoolean,
  IsNumber,
  Min,
  Max,
  MaxLength,
  Matches,
  ArrayMaxSize,
} from 'class-validator';
import { Trim, VALIDATION_LIMITS, VALIDATION_PATTERNS } from '../../../common/validation/validation.constants';

export class TryAndBuyHandoverDto {
  @Trim()
  @IsNotEmpty({ message: 'Customer verification OTP or confirmation code is required' })
  @IsString()
  @Matches(VALIDATION_PATTERNS.OTP_4_TO_6, { message: 'OTP must be 4 to 6 digits' })
  otp: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  handoverImages?: string[];
}

export class TryAndBuySelectionsDto {
  @IsNotEmpty({ message: 'Selections map is required' })
  @IsObject()
  selections: Record<string, 'KEEP' | 'RETURN'>;
}

export class TryAndBuyReturnCollectionDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  returnImages?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  collectedItemIds?: string[];
}

export class TryAndBuySettlePaymentDto {
  @IsOptional()
  @IsBoolean()
  cashCollected?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000000)
  amountCollected?: number;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  paymentReference?: string;
}

export class TryAndBuyReconciliationDto {
  @IsNotEmpty({ message: 'Store supervisor confirmation is required' })
  @IsBoolean()
  supervisorConfirmed: boolean;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NOTE_MAX)
  note?: string;
}
