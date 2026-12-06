import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsIn,
  IsArray,
  IsNumber,
  IsUrl,
  Min,
  Max,
  MaxLength,
  ValidateNested,
  ArrayMaxSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

export const SUPPORT_TICKET_PRIORITIES = [
  'LOW',
  'NORMAL',
  'MEDIUM',
  'HIGH',
  'URGENT',
] as const;

export class SupportAttachmentDto {
  @Trim()
  @IsNotEmpty()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.URL_MAX)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_tld: false })
  url: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(512)
  path?: string;

  @Trim()
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  name: string;

  @Trim()
  @IsNotEmpty()
  @IsString()
  @MaxLength(128)
  mimeType: string;

  @IsOptional()
  @IsIn(['image', 'video'])
  mediaType?: 'image' | 'video';

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(26214400)
  sizeBytes?: number;
}

export class CreateTicketDto {
  @Trim()
  @IsNotEmpty({ message: 'Ticket title/subject is required' })
  @IsString()
  @MaxLength(200)
  title: string;

  @Trim()
  @IsNotEmpty({ message: 'Category is required' })
  @IsString()
  @MaxLength(80)
  category: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.ID_MAX)
  orderId?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VALIDATION_LIMITS.DESCRIPTION_MAX)
  description?: string;

  @IsOptional()
  @IsIn(SUPPORT_TICKET_PRIORITIES, {
    message: 'Priority must be one of LOW, NORMAL, MEDIUM, HIGH, URGENT',
  })
  priority?: 'LOW' | 'NORMAL' | 'MEDIUM' | 'HIGH' | 'URGENT';

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6, { message: 'You can attach up to 6 files per ticket' })
  @ValidateNested({ each: true })
  @Type(() => SupportAttachmentDto)
  attachments?: SupportAttachmentDto[];
}
