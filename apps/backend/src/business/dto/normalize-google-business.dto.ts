import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class NormalizeGoogleBusinessDto {
  @ApiProperty({ example: 'ChIJN1t_tDeuEmsRUsoyG83frY4', description: 'Google Places place ID' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  placeId: string;
}
