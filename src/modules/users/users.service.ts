import { Injectable, UnauthorizedException } from '@nestjs/common';
import { UsersRepository, type PublicUser } from './users.repository.js';
import type { UpdateProfileDto } from './users.schemas.js';

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<PublicUser> {
    const user = await this.users.updateProfile(userId, dto);
    if (!user) {
      throw new UnauthorizedException({
        code: 'INVALID_SESSION',
        message: 'Session is not valid',
      });
    }
    return user;
  }
}
