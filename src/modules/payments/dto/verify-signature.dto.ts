import { IsNotEmpty, IsString, IsOptional, MaxLength } from 'class-validator';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

export class VerifySignatureDto {
  @Trim()
  @IsNotEmpty({ message: 'orderId is required' })
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  orderId: string;

  @Trim()
  @IsNotEmpty({ message: 'paymentId is required' })
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  paymentId: string;

  @Trim()
  @IsNotEmpty({ message: 'signature is required' })
  @IsString()
  @MaxLength(512)
  signature: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  razorpayOrderId?: string;
}
