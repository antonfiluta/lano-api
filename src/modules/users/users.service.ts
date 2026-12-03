import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { UsersRepository, type PublicUser } from './users.repository.js';
import type { DeleteAccountDto, UpdateProfileDto } from './users.schemas.js';

const invalidSession = () =>
  new UnauthorizedException({
    code: 'INVALID_SESSION',
    message: 'Session is not valid',
  });

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<PublicUser> {
    const user = await this.users.updateProfile(userId, dto);
    if (!user) throw invalidSession();
    return user;
  }

  async deleteAccount(userId: string, dto: DeleteAccountDto): Promise<void> {
    const credentials = await this.users.findPasswordHash(userId);
    if (!credentials) throw invalidSession();

    if (
      credentials.passwordHash &&
      !(await argon2.verify(credentials.passwordHash, dto.password))
    ) {
      throw new BadRequestException({
        code: 'WRONG_PASSWORD',
        message: 'Password is incorrect',
      });
    }

    const result = await this.users.deleteAccount(userId);
    if (result.status === 'blocked') {
      throw new ConflictException({
        code: 'OWNS_SHARED_BOARDS',
        message:
          'Transfer ownership of your shared boards, or remove their members, first.',
        details: { boards: result.boardTitles },
      });
    }
    if (result.status === 'not_found') throw invalidSession();
  }
}
