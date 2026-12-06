import { IsNotEmpty, IsString, IsOptional, IsBoolean, Matches, IsNumber, MaxLength, Min, Max, ValidateIf } from 'class-validator';
import { Trim, VALIDATION_LIMITS, VALIDATION_PATTERNS } from '../../../common/validation/validation.constants';

export class CreateAddressDto {
  @Trim()
  @IsNotEmpty({ message: 'Address label is required (e.g. Home, Work, Other)' })
  @IsString()
  @MaxLength(50)
  label: string;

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

  @Trim()
  @IsNotEmpty({ message: 'Address line 1 is required' })
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ADDRESS_MAX)
  line1: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ADDRESS_MAX)
  line2?: string;

  @Trim()
  @IsNotEmpty({ message: 'Locality/Area is required' })
  @IsString()
  @MaxLength(VALIDATION_LIMITS.SHORT_TEXT_MAX)
  locality: string;

  @Trim()
  @IsNotEmpty({ message: 'City is required' })
  @IsString()
  @MaxLength(VALIDATION_LIMITS.SHORT_TEXT_MAX)
  city: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.SHORT_TEXT_MAX)
  state?: string;

  @Trim()
  @IsNotEmpty({ message: '6-digit Indian PIN code is required' })
  @IsString()
  @Matches(VALIDATION_PATTERNS.INDIAN_PINCODE, { message: 'Pincode must be a valid 6-digit Indian Postal Code' })
  pincode: string;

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
