import { IsEmail, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

export class UpdateAdminProfileDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NAME_MAX)
  displayName?: string;

  @IsOptional()
  @Trim()
  @IsEmail()
  @MaxLength(VALIDATION_LIMITS.EMAIL_MAX)
  email?: string;
}

export class UpdateCustomerStatusDto {
  @IsNotEmpty()
  @IsIn(['ACTIVE', 'SUSPENDED'])
  status: 'ACTIVE' | 'SUSPENDED';

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NOTE_MAX)
  reason?: string;
}

export class VendorReviewActionDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NOTE_MAX)
  reason?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NAME_MAX)
  reviewer?: string;
}

export class ResetVendorPasswordDto {
  @IsNotEmpty({ message: 'Password is required' })
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters' })
  @MaxLength(128)
  password: string;
}

export class ReconcilePaymentsDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10080)
  pendingThresholdMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(43200)
  expiryThresholdMinutes?: number;
}

