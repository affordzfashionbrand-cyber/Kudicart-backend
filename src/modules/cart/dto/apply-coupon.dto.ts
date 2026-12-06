import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { Trim, VALIDATION_PATTERNS } from '../../../common/validation/validation.constants';

export class ApplyCouponDto {
  @Trim()
  @IsNotEmpty({ message: 'Coupon code is required' })
  @IsString()
  @MaxLength(50)
  @Matches(VALIDATION_PATTERNS.COUPON_CODE, {
    message: 'Coupon code must be 3 to 50 alphanumeric characters, hyphens, or underscores',
  })
  code: string;
}
