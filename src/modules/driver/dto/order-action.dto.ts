import { IsOptional, IsArray, IsString, IsBoolean, ArrayMaxSize } from 'class-validator';

export class OrderPickupDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  packageImages?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  verificationPhotos?: string[];
}

export class OrderDeliverDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  deliveryImages?: string[];

  @IsOptional()
  @IsBoolean()
  cashCollected?: boolean;
}
