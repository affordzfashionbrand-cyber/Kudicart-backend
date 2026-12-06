import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Trim, VALIDATION_LIMITS, VALIDATION_PATTERNS } from '../../../common/validation/validation.constants';

export class UpdateVendorProfileDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NAME_MAX)
  name?: string;

  @IsOptional()
  @Trim()
  @ValidateIf((o) => typeof o.phone === 'string' && o.phone.trim().length > 0)
  @IsString()
  @MaxLength(VALIDATION_LIMITS.PHONE_MAX)
  @Matches(VALIDATION_PATTERNS.GENERAL_PHONE, { message: 'Please provide a valid phone number' })
  phone?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NAME_MAX)
  storeName?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NAME_MAX)
  contactPerson?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ADDRESS_MAX)
  address?: string;
}

export class RejectVendorOrderDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NOTE_MAX)
  reason?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}

export class ReconcileVendorReturnDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NOTE_MAX)
  note?: string;
}

export class UpdateStoreStatusDto {
  @IsNotEmpty()
  @IsBoolean()
  isOnline: boolean;
}

export class UpdateOperatingHoursDto {
  @IsNotEmpty()
  @IsObject()
  operatingHours: Record<string, any>;

  @IsOptional()
  @IsBoolean()
  autoScheduleEnabled?: boolean;
}

export class VendorProductsQueryDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.SEARCH_MAX)
  search?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(50)
  status?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  categoryId?: string;

  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class CreateVendorProductDto {
  @Trim()
  @IsNotEmpty({ message: 'Product title is required' })
  @IsString()
  @MaxLength(200)
  title: string;

  @Trim()
  @IsNotEmpty({ message: 'Category ID is required' })
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  categoryId: string;

  @IsNotEmpty({ message: 'Price is required' })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(10000000)
  price: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(10000000)
  originalPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000000)
  stockQuantity?: number;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NAME_MAX)
  brand?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.DESCRIPTION_MAX)
  description?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(50)
  discount?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'DRAFT', 'INACTIVE'])
  listingStatus?: 'ACTIVE' | 'DRAFT' | 'INACTIVE';

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  sizes?: string[];

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  image?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  galleryImages?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  tags?: string[];
}

export class UpdateVendorProductStatusDto {
  @Trim()
  @IsNotEmpty()
  @IsString()
  @IsIn(['ACTIVE', 'DRAFT', 'INACTIVE', 'OUT_OF_STOCK'])
  status: string;
}

export class UpdateVendorProductStockDto {
  @IsNotEmpty()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000000)
  stock: number;
}

export class CreateVendorBannerDto {
  @Trim()
  @IsNotEmpty({ message: 'Banner title is required' })
  @IsString()
  @MaxLength(150)
  title: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200)
  subtitle?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(80)
  discountText?: string;

  @Trim()
  @IsNotEmpty({ message: 'Banner imageUrl is required' })
  @IsString()
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  @Matches(/^(https?:\/\/|\/)/i, { message: 'imageUrl must be a valid HTTP(S) URL or relative path' })
  imageUrl: string;

  @IsOptional()
  @IsIn(['HERO_CAROUSEL', 'EDITORIAL_STRIP', 'MODERN_REDEFINED'])
  placement?: 'HERO_CAROUSEL' | 'EDITORIAL_STRIP' | 'MODERN_REDEFINED';

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(32)
  targetGender?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(60)
  tag?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(50)
  actionType?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  actionValue?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  categoryId?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  productId?: string;
}
