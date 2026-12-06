import { IsNotEmpty, IsString, IsIn, IsOptional, IsArray, MaxLength } from 'class-validator';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

export class KycReviewDto {
  @IsNotEmpty({ message: 'Review status is required' })
  @IsString()
  @IsIn(['APPROVED', 'REJECTED'], {
    message: 'Status must be APPROVED or REJECTED',
  })
  status: 'APPROVED' | 'REJECTED';

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.NOTE_MAX)
  rejectionReason?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  rejectedDocuments?: string[];
}
