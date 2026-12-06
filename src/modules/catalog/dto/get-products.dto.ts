import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

const EmptyToUndefined = () =>
  Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value));

export class GetProductsDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.SHORT_TEXT_MAX)
  category?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.SHORT_TEXT_MAX)
  subCategory?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.SHORT_TEXT_MAX)
  subSubCategory?: string;

  @IsOptional()
  @EmptyToUndefined()
  @IsString()
  @MaxLength(32)
  gender?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.SEARCH_MAX)
  search?: string;

  @IsOptional()
  @EmptyToUndefined()
  @IsIn(['price_asc', 'price_desc', 'rating', 'popular', 'newest'])
  sort?: 'price_asc' | 'price_desc' | 'rating' | 'popular' | 'newest';

  @IsOptional()
  @EmptyToUndefined()
  @IsIn(['price_asc', 'price_desc', 'rating', 'popular', 'newest'])
  sortBy?: 'price_asc' | 'price_desc' | 'rating' | 'popular' | 'newest';

  @IsOptional()
  @EmptyToUndefined()
  @IsIn(['DARK_STORE', 'VENDOR'])
  fulfillmentType?: 'DARK_STORE' | 'VENDOR';

  @IsOptional()
  @EmptyToUndefined()
  @IsIn(['true', 'false'])
  tryAndBuyOnly?: string;

  @IsOptional()
  @EmptyToUndefined()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minPrice?: string | number;

  @IsOptional()
  @EmptyToUndefined()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxPrice?: string | number;

  @IsOptional()
  @EmptyToUndefined()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: string | number;

  @IsOptional()
  @EmptyToUndefined()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: string | number;
}
