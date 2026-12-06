import { IsInt, IsNotEmpty, Max, Min } from 'class-validator';

export class UpdateCartItemDto {
  @IsNotEmpty()
  @IsInt()
  @Min(-50)
  @Max(50)
  delta: number;
}
