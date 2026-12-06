import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

export class SearchSuggestionsDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.SEARCH_MAX)
  q?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.SHORT_TEXT_MAX)
  category?: string;

  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: string | number;
}
