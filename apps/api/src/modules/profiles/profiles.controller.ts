import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CurrentUser } from '../../common/auth/context';
import { fail, notFound } from '../../common/http/fail';
import { MeDto } from '../auth/dto/auth.dto';
import { ProfileDto, UpdateProfileDto, UsernameParams } from './dto/profiles.dto';
import { ProfilesService } from './profiles.service';

@ApiTags('profiles')
@Controller('api')
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get('users/:username')
  @ZodResponse({ status: 200, type: ProfileDto })
  async profile(@CurrentUser() viewer: number, @Param() { username }: UsernameParams) {
    const found = await this.profiles.find(viewer, username);
    if (!found) throw notFound();
    return found;
  }

  @Patch('me/profile')
  @ZodResponse({ status: 200, type: MeDto })
  async update(@CurrentUser() me: number, @Body() body: UpdateProfileDto) {
    const updated = await this.profiles.update(me, body);
    if (updated === 'avatar_unavailable') {
      throw fail('VALIDATION_FAILED', 'The photo is not available', [
        { path: 'avatarPhotoId', message: 'Upload the photo again' },
      ]);
    }
    if (!updated) throw notFound();
    return updated;
  }
}
