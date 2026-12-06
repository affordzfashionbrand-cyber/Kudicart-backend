import { IsEmail, IsOptional, IsString, IsUrl, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { Trim, VALIDATION_LIMITS, VALIDATION_PATTERNS } from '../../../common/validation/validation.constants';

export class UpdateUserDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(2, { message: 'Name must be at least 2 characters' })
  @MaxLength(VALIDATION_LIMITS.NAME_MAX)
  name?: string;

  @IsOptional()
  @Trim()
  @ValidateIf((o) => typeof o.email === 'string' && o.email.trim().length > 0)
  @IsEmail({}, { message: 'Please provide a valid email address' })
  @MaxLength(VALIDATION_LIMITS.EMAIL_MAX)
  email?: string | null;

  @IsOptional()
  @Trim()
  @ValidateIf((o) => typeof o.phone === 'string' && o.phone.trim().length > 0)
  @IsString()
  @MaxLength(VALIDATION_LIMITS.PHONE_MAX)
  @Matches(VALIDATION_PATTERNS.GENERAL_PHONE, { message: 'Please provide a valid phone number' })
  phone?: string | null;

  @IsOptional()
  @Trim()
  @ValidateIf((o) => typeof o.avatar === 'string' && o.avatar.trim().length > 0)
  @IsString()
  @MaxLength(1024)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { message: 'Avatar must be a valid HTTP/HTTPS URL' })
  avatar?: string | null;
}
