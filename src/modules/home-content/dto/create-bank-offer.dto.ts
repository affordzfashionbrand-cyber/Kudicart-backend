import {
  IsBoolean,
  IsDateString,
  IsHexColor,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

export class CreateBankOfferDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  bankName: string;

  @Trim()
  @IsString()
  @IsOptional()
  @IsHexColor()
  badgeBgColor?: string = '#111111';

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  subtitle: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(50)
  code?: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  discountText: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(100)
  minSpendText?: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(VALIDATION_LIMITS.DESCRIPTION_MAX)
  details: string;

  @Trim()
  @IsOptional()
  @ValidateIf((o) => typeof o.termsUrl === 'string' && o.termsUrl.trim().length > 0)
  @IsString()
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  termsUrl?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  displayOrder?: number = 0;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean = true;

  @IsDateString()
  @IsOptional()
  validFrom?: string;

  @IsDateString()
  @IsOptional()
  validTill?: string;
}
