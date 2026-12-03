import { Body, Controller, Get, Inject, Patch, UseGuards } from '@nestjs/common';
import { UpdateProfileSchema, type UpdateProfileInput } from '@memoratag/contracts';
import { ZodPipe } from '../../../../../shared/http';
import { USER_DIRECTORY, type UserDirectory } from '../../../application/ports';
import { ProfileService } from '../../../application/profile.service';
import type { CurrentUser as User } from '../../../domain/current-user';
import { AuthGuard, CurrentUser } from './auth.guard';

@Controller('me')
@UseGuards(AuthGuard)
export class ProfileController {
  private readonly service: ProfileService;
  constructor(@Inject(USER_DIRECTORY) users: UserDirectory) {
    this.service = new ProfileService(users);
  }

  @Get()
  get(@CurrentUser() user: User) {
    return this.service.get(user);
  }

  /** Changes the name other people see instead of the email. */
  @Patch()
  update(@CurrentUser() user: User, @Body(new ZodPipe(UpdateProfileSchema)) body: UpdateProfileInput) {
    return this.service.update(user, body);
  }
}
