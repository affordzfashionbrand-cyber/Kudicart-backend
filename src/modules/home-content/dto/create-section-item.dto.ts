import {
  IsBoolean,
  IsEnum,
  IsHexColor,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { DeepLinkActionTypeEnum } from './create-banner.dto';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

export class CreateSectionItemDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(200)
  subtitle?: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(60)
  badge?: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  @Matches(/^(https?:\/\/|\/)/i, { message: 'imageUrl must be a valid HTTP(S) URL or relative path' })
  imageUrl: string;

  @Trim()
  @IsOptional()
  @ValidateIf((o) => typeof o.accentColor === 'string' && o.accentColor.trim().length > 0)
  @IsString()
  @IsHexColor()
  accentColor?: string;

  @IsEnum(DeepLinkActionTypeEnum)
  @IsOptional()
  actionType?: DeepLinkActionTypeEnum = DeepLinkActionTypeEnum.CATEGORY;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  actionValue?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  displayOrder?: number = 0;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean = true;
}

export class UpdateSectionItemDto {
  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(150)
  title?: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(200)
  subtitle?: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(60)
  badge?: string;

  @Trim()
  @IsOptional()
  @ValidateIf((o) => typeof o.imageUrl === 'string' && o.imageUrl.trim().length > 0)
  @IsString()
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  @Matches(/^(https?:\/\/|\/)/i, { message: 'imageUrl must be a valid HTTP(S) URL or relative path' })
  imageUrl?: string;

  @Trim()
  @IsOptional()
  @ValidateIf((o) => typeof o.accentColor === 'string' && o.accentColor.trim().length > 0)
  @IsString()
  @IsHexColor()
  accentColor?: string;

  @IsEnum(DeepLinkActionTypeEnum)
  @IsOptional()
  actionType?: DeepLinkActionTypeEnum;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  actionValue?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  displayOrder?: number;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
