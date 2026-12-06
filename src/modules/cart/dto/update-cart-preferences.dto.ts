import { IsBoolean, IsNumber, IsOptional, Max, Min } from 'class-validator';

export class UpdateCartPreferencesDto {
  @IsOptional()
  @IsBoolean()
  giftWrap?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000)
  donationAmount?: number;
}
