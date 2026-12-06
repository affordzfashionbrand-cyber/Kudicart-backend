import { IsOptional, IsString, IsIn, Matches, Length, MaxLength, IsUrl, ValidateIf } from 'class-validator';
import { Trim, VALIDATION_LIMITS, VALIDATION_PATTERNS } from '../../../common/validation/validation.constants';

export class UpdateDriverProfileDto {
  @IsOptional()
  @Trim()
  @IsString()
  @Length(2, 60, { message: 'Full name must be between 2 and 60 characters' })
  fullName?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(2, 60)
  name?: string;

  @IsOptional()
  @Trim()
  @ValidateIf((o) => typeof o.phone === 'string' && o.phone.trim().length > 0)
  @IsString()
  @MaxLength(VALIDATION_LIMITS.PHONE_MAX)
  @Matches(VALIDATION_PATTERNS.INDIAN_PHONE, { message: 'Phone must be a valid 10-digit Indian mobile number' })
  phone?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  vehicle?: string;

  @IsOptional()
  @Trim()
  @ValidateIf((o) => typeof o.photo === 'string' && o.photo.trim().length > 0)
  @IsString()
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_tld: false })
  photo?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Matches(VALIDATION_PATTERNS.AADHAAR, {
    message: 'Aadhaar number must contain 12 digits',
  })
  aadhaarNumber?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Matches(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i, {
    message: 'PAN number must be in standard format (e.g. ABCDE1234F)',
  })
  panNumber?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Matches(VALIDATION_PATTERNS.DOB_DDMMYYYY, {
    message: 'Date of birth must be formatted as DD/MM/YYYY',
  })
  dob?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(6, 30, { message: 'Driving licence number must be between 6 and 30 characters' })
  licenseNumber?: string;

  @IsOptional()
  @IsString()
  @IsIn(['FULL_TIME', 'PART_TIME', ''], {
    message: 'Work preference must be FULL_TIME or PART_TIME',
  })
  workPreference?: 'FULL_TIME' | 'PART_TIME' | '';
}
