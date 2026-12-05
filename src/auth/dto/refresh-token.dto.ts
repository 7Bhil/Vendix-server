import { IsOptional, IsString } from 'class-validator';

export class RefreshTokenDto {
  @IsOptional()
  @IsString({ message: 'Le jeton de rafraîchissement doit être une chaîne de caractères.' })
  refresh_token?: string;
}
