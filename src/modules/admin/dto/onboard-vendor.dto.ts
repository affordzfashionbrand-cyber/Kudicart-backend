import {
  IsString,
  IsNotEmpty,
  IsEmail,
  IsOptional,
  IsArray,
  ValidateNested,
  ValidateIf,
  IsNumber,
  ArrayNotEmpty,
  Matches,
  MaxLength,
  MinLength,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Trim, VALIDATION_LIMITS, VALIDATION_PATTERNS } from '../../../common/validation/validation.constants';

export class CategoryCommissionInputDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  categoryId: string;

  @IsNumber()
  @Min(0)
  @Max(100)
  commissionRate: number;
}

export class BankDetailsDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NAME_MAX)
  accountHolder?: string;

  @IsOptional()
  @Trim()
  @ValidateIf((o) => typeof o.accountNumber === 'string' && o.accountNumber.trim().length > 0)
  @IsString()
  @Matches(VALIDATION_PATTERNS.BANK_ACCOUNT, { message: 'Bank account number must be 9 to 18 digits' })
  accountNumber?: string;

  @IsOptional()
  @Trim()
  @ValidateIf((o) => typeof o.ifsc === 'string' && o.ifsc.trim().length > 0)
  @IsString()
  @Matches(VALIDATION_PATTERNS.IFSC, { message: 'IFSC must be a valid 11-character code (e.g. HDFC0001234)' })
  ifsc?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NAME_MAX)
  bankName?: string;

  @IsOptional()
  @Trim()
  @ValidateIf((o) => typeof o.upiId === 'string' && o.upiId.trim().length > 0)
  @IsString()
  @MaxLength(100)
  @Matches(VALIDATION_PATTERNS.UPI_ID, { message: 'UPI ID must be in handle@bank format' })
  upiId?: string;
}

export class OnboardVendorDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(VALIDATION_LIMITS.NAME_MAX)
  storeName: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(VALIDATION_LIMITS.NAME_MAX)
  ownerName: string;

  @Trim()
  @IsEmail()
  @IsNotEmpty()
  @MaxLength(VALIDATION_LIMITS.EMAIL_MAX)
  email: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(VALIDATION_LIMITS.PHONE_MAX)
  @Matches(VALIDATION_PATTERNS.GENERAL_PHONE, { message: 'Phone must be a valid phone number' })
  phone: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(VALIDATION_LIMITS.ADDRESS_MAX)
  address: string;

  @IsOptional()
  @ValidateIf((o) => typeof o.password === 'string' && o.password.length > 0)
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  password?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  role?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  roleId?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  category?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  operatingHub?: string;

  @IsOptional()
  @Trim()
  @ValidateIf((o) => typeof o.gstin === 'string' && o.gstin.trim().length > 0)
  @IsString()
  @Matches(VALIDATION_PATTERNS.GSTIN, { message: 'GSTIN must be a valid 15-character GSTIN' })
  gstin?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200)
  registeredLegalName?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200)
  legalEntityName?: string;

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

  @IsArray()
  @ArrayNotEmpty({ message: 'At least one category commission is required' })
  @ValidateNested({ each: true })
  @Type(() => CategoryCommissionInputDto)
  categoryCommissions: CategoryCommissionInputDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => BankDetailsDto)
  bankDetails?: BankDetailsDto;
}
