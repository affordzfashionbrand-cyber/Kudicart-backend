import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Trim, VALIDATION_LIMITS } from '../../../common/validation/validation.constants';

export class FirebaseLoginDto {
  @Trim()
  @IsNotEmpty({ message: 'Firebase ID Token is required' })
  @IsString()
  @MaxLength(VALIDATION_LIMITS.TOKEN_MAX)
  idToken: string;
}
