import { IsOptional, IsString, IsBoolean, Matches, IsNumber, MaxLength, Min, Max, ValidateIf } from 'class-validator';
import { Trim, VALIDATION_LIMITS, VALIDATION_PATTERNS } from '../../../common/validation/validation.constants';

export class UpdateAddressDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(50)
  label?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NAME_MAX)
  recipientName?: string;

  @IsOptional()
  @Trim()
  @ValidateIf((o) => typeof o.recipientPhone === 'string' && o.recipientPhone.trim().length > 0)
  @IsString()
  @MaxLength(VALIDATION_LIMITS.PHONE_MAX)
  @Matches(VALIDATION_PATTERNS.GENERAL_PHONE, { message: 'Recipient phone must be a valid phone number' })
  recipientPhone?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ADDRESS_MAX)
  line1?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ADDRESS_MAX)
  line2?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.SHORT_TEXT_MAX)
  locality?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.SHORT_TEXT_MAX)
  city?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.SHORT_TEXT_MAX)
  state?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Matches(VALIDATION_PATTERNS.INDIAN_PINCODE, { message: 'Pincode must be a valid 6-digit Indian Postal Code' })
  pincode?: string;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
