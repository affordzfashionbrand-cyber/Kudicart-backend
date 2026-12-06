import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsBoolean,
  IsInt,
  IsDateString,
  IsIn,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

export enum BannerPlacementEnum {
  HERO_CAROUSEL = 'HERO_CAROUSEL',
  EDITORIAL_STRIP = 'EDITORIAL_STRIP',
  MODERN_REDEFINED = 'MODERN_REDEFINED',
  PROMO_POPUP = 'PROMO_POPUP',
}

export enum DeepLinkActionTypeEnum {
  CATEGORY = 'CATEGORY',
  PRODUCT = 'PRODUCT',
  BRAND = 'BRAND',
  SEARCH_QUERY = 'SEARCH_QUERY',
  EXTERNAL_URL = 'EXTERNAL_URL',
  NONE = 'NONE',
}

export class CreateBannerDto {
  @IsIn(['CUSTOMER', 'DRIVER'])
  @IsOptional()
  targetApp?: 'CUSTOMER' | 'DRIVER' = 'CUSTOMER';

  @IsEnum(BannerPlacementEnum)
  @IsOptional()
  placement?: BannerPlacementEnum = BannerPlacementEnum.HERO_CAROUSEL;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(60)
  tag?: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title1: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(150)
  title2?: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(80)
  discountText?: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  vendorId?: string;

  @IsIn(['PENDING', 'APPROVED', 'REJECTED'])
  @IsOptional()
  status?: 'PENDING' | 'APPROVED' | 'REJECTED';

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  @Matches(/^(https?:\/\/|\/)/i, { message: 'imageUrl must be a valid HTTP(S) URL or relative path' })
  imageUrl: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  @Matches(/^(https?:\/\/|\/)/i, { message: 'mobileImageUrl must be a valid HTTP(S) URL or relative path' })
  mobileImageUrl?: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(32)
  targetGender?: string = 'All';

  @IsEnum(DeepLinkActionTypeEnum)
  @IsOptional()
  actionType?: DeepLinkActionTypeEnum = DeepLinkActionTypeEnum.CATEGORY;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  actionValue?: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  categoryId?: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  productId?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  displayOrder?: number = 0;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean = true;

  @IsDateString()
  @IsOptional()
  startDate?: string;

  @IsDateString()
  @IsOptional()
  endDate?: string;
}
