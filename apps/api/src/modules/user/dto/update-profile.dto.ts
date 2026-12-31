import { IsString, IsOptional, IsBoolean, IsDateString, MinLength, IsIn } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'John Doe' })
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Nama minimal 2 karakter' })
  name?: string;

  @ApiPropertyOptional({ example: 'Software developer dari Jakarta' })
  @IsOptional()
  @IsString()
  bio?: string;

  @ApiPropertyOptional({ example: 'https://example.com/avatar.jpg' })
  @IsOptional()
  @IsString()
  avatar?: string;

  @ApiPropertyOptional({ example: '6281234567890' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isWhatsapp?: boolean;

  @ApiPropertyOptional({ example: '1990-01-15' })
  @IsOptional()
  @IsDateString()
  birthDate?: string;

  @ApiPropertyOptional({ example: 'Jakarta' })
  @IsOptional()
  @IsString()
  birthPlace?: string;

  @ApiPropertyOptional({ example: 'S1 Teknik Informatika' })
  @IsOptional()
  @IsString()
  education?: string;

  @ApiPropertyOptional({ example: 'Wiraswasta' })
  @IsOptional()
  @IsString()
  occupation?: string;

  @ApiPropertyOptional({ example: 'membaca, memasak, traveling' })
  @IsOptional()
  @IsString()
  hobbies?: string;

  @ApiPropertyOptional({ example: 'ISLAM', description: 'Kunci agama (ISLAM/PROTESTAN/KATOLIK/HINDU/BUDDHA/KHONGHUCU/PENGHAYAT); null atau string kosong menghapus' })
  @IsOptional()
  @IsString()
  religion?: string;

  @ApiPropertyOptional({ example: 'PRIVATE', enum: ['PRIVATE', 'FAMILY', 'PUBLIC'], description: 'Visibilitas agama — default PRIVATE, pemilik sendiri yang menaikkannya' })
  @IsOptional()
  @IsIn(['PRIVATE', 'FAMILY', 'PUBLIC'])
  religionVisibility?: 'PRIVATE' | 'FAMILY' | 'PUBLIC';

  @ApiPropertyOptional({ example: { bio: 'FAMILY' }, description: 'Visibilitas per-bidang profil publik (server-enforced): bio/birthPlace/birthDate/occupation/education/hobbies → PUBLIC|FAMILY' })
  @IsOptional()
  profileVisibility?: Record<string, 'PUBLIC' | 'FAMILY'>;
}
