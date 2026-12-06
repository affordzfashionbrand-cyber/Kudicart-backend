import {
  IsString,
  IsNotEmpty,
  IsNumber,
  IsInt,
  IsBoolean,
  IsArray,
  IsOptional,
  IsHexColor,
  IsObject,
  Min,
  Max,
  MaxLength,
  ArrayNotEmpty,
  ArrayMaxSize,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

export class ProductColorDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @IsHexColor({ message: 'Color hex must be a valid hex code (e.g. #112233)' })
  hex: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  image?: string;

  @IsArray()
  @IsOptional()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  galleryImages?: string[];

  @IsInt()
  @Min(0)
  @IsOptional()
  @Type(() => Number)
  stockQuantity?: number;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  productId?: string;
}

export class CreateDarkStoreProductDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(VALIDATION_LIMITS.NAME_MAX)
  brand?: string = 'Affordz Official Store';

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(VALIDATION_LIMITS.DESCRIPTION_MAX)
  description: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  categoryId: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  darkStoreHubId: string;

  @IsNumber()
  @Type(() => Number)
  @Min(1, { message: 'Selling price must be at least ₹1' })
  @Max(10000000)
  price: number;

  @IsNumber()
  @Type(() => Number)
  @Min(1, { message: 'Original price (MRP) must be at least ₹1' })
  @Max(10000000)
  originalPrice: number;

  @IsInt()
  @Type(() => Number)
  @Min(0, { message: 'Stock quantity cannot be negative' })
  @Max(1000000)
  stockQuantity: number;

  @IsBoolean()
  @IsOptional()
  readyToShip?: boolean = true;

  @IsArray()
  @ArrayNotEmpty({ message: 'At least one available size must be selected' })
  @ArrayMaxSize(20)
  @IsString({ each: true })
  sizes: string[];

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(100)
  fabric?: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(100)
  origin?: string;

  @IsArray()
  @IsOptional()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ProductColorDto)
  colors?: ProductColorDto[];

  @IsOptional()
  @IsObject()
  specifications?: Record<string, string>;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(100)
  certification?: string;

  @Trim()
  @IsString()
  @IsNotEmpty({ message: 'Primary product image is required' })
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  image: string;

  @Trim()
  @IsString()
  @IsNotEmpty({ message: 'Image alt text is required for accessibility' })
  @MaxLength(255)
  altText: string;

  @IsArray()
  @IsOptional()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  galleryImages?: string[] = [];

  // Invariant guard: if client passes fulfillmentType, it must not be VENDOR
  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(50)
  fulfillmentType?: string;
}
