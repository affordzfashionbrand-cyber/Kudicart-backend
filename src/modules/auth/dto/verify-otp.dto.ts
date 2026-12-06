import { IsNotEmpty, IsString, Length, Matches, MaxLength } from 'class-validator';
import { Trim, VALIDATION_LIMITS, VALIDATION_PATTERNS } from '../../../common/validation/validation.constants';

export class VerifyOtpDto {
  @Trim()
  @IsNotEmpty({ message: 'Phone number is required' })
  @IsString()
  @MaxLength(VALIDATION_LIMITS.PHONE_MAX)
  @Matches(VALIDATION_PATTERNS.INDIAN_PHONE, {
    message: 'Phone number must be a valid 10-digit Indian mobile number',
  })
  phoneNumber: string;

  @Trim()
  @IsNotEmpty({ message: 'OTP is required' })
  @IsString()
  @Length(4, 6, { message: 'OTP must be 4 to 6 digits' })
  @Matches(VALIDATION_PATTERNS.OTP_4_TO_6, { message: 'OTP must contain only digits' })
  otp: string;
}
