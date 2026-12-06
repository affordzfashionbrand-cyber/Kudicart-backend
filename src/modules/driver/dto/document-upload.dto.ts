import { IsNotEmpty, IsString, IsIn, IsOptional, MaxLength } from 'class-validator';
import { Trim } from '../../../common/validation/validation.constants';

export class DocumentUploadDto {
  @IsNotEmpty({ message: 'Document type is required' })
  @IsString()
  @IsIn(['aadhaar', 'pan', 'drivingLicence', 'vehicleRc', 'selfie'], {
    message: 'Invalid document type. Allowed: aadhaar, pan, drivingLicence, vehicleRc, selfie',
  })
  docType: 'aadhaar' | 'pan' | 'drivingLicence' | 'vehicleRc' | 'selfie';

  @IsOptional()
  @IsString()
  @IsIn(['front', 'back'], {
    message: 'Document side must be front or back',
  })
  side?: 'front' | 'back';

  @Trim()
  @IsNotEmpty({ message: 'File name is required' })
  @IsString()
  @MaxLength(255)
  fileName: string;

  @Trim()
  @IsNotEmpty({ message: 'File content or URI is required' })
  @IsString()
  @MaxLength(10 * 1024 * 1024)
  fileUri: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(32)
  fileSize?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(128)
  mimeType?: string;
}
