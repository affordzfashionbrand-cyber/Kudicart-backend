import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { Trim, VALIDATION_LIMITS, VALIDATION_PATTERNS } from '../../../common/validation/validation.constants';

export class SendOtpDto {
  @Trim()
  @IsNotEmpty({ message: 'Phone number is required' })
  @IsString()
  @MaxLength(VALIDATION_LIMITS.PHONE_MAX)
  @Matches(VALIDATION_PATTERNS.INDIAN_PHONE, {
    message: 'Phone number must be a valid 10-digit Indian mobile number (e.g. +91 98450 12890)',
  })
  phoneNumber: string;
}
