import { Type } from 'class-transformer';
import {
  IsNotEmpty,
  IsString,
  IsIn,
  IsOptional,
  IsBoolean,
  IsArray,
  IsNumber,
  IsInt,
  Min,
  Max,
  MaxLength,
  Matches,
  ArrayMaxSize,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Trim, VALIDATION_LIMITS, VALIDATION_PATTERNS } from '../../../common/validation/validation.constants';

export class CheckoutItemDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  id?: string;

  @Trim()
  @IsNotEmpty()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  productId: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(50)
  size?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(50)
  trialSize?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(50)
  color?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  quantity?: number;
}

export class CheckoutDto {
  @Trim()
  @IsNotEmpty({ message: 'addressId is required' })
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  addressId: string;

  @IsNotEmpty({ message: 'paymentMethod is required' })
  @IsIn(['RAZORPAY', 'COD'], { message: 'paymentMethod must be RAZORPAY or COD' })
  paymentMethod: 'RAZORPAY' | 'COD';

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(50)
  couponCode?: string;

  @IsOptional()
  @IsBoolean()
  isTryAndBuy?: boolean;

  @IsOptional()
  @IsBoolean()
  isBuyNow?: boolean;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NOTE_MAX)
  deliveryInstructions?: string;

  @IsOptional()
  @IsBoolean()
  needGstInvoice?: boolean;

  @IsOptional()
  @Trim()
  @ValidateIf((o) => typeof o.customerGstin === 'string' && o.customerGstin.trim().length > 0)
  @IsString()
  @Matches(VALIDATION_PATTERNS.GSTIN, { message: 'Customer GSTIN must be a valid 15-character GSTIN' })
  customerGstin?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200)
  gstBusinessName?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => CheckoutItemDto)
  buyNowItem?: CheckoutItemDto;

  @IsOptional()
  @IsBoolean()
  giftWrap?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000)
  donationAmount?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CheckoutItemDto)
  items?: CheckoutItemDto[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  itemTotal?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  deliveryFee?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  taxes?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  grandTotal?: number;
}
