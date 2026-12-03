import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import type { Env } from '../../config/env.js';
import { UsersRepository, type PublicUser } from '../users/users.repository.js';
import type {
  ChangePasswordDto,
  LoginDto,
  RegisterDto,
} from './auth.schemas.js';
import { RefreshTokensRepository } from './refresh-tokens.repository.js';
import { TokensService } from './tokens.service.js';

export interface Session {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

@Injectable()
export class AuthService {
  private readonly dummyHash = argon2.hash('lano-dummy-password');
  private readonly refreshTtlMs: number;

  constructor(
    private readonly users: UsersRepository,
    private readonly refreshTokens: RefreshTokensRepository,
    private readonly tokens: TokensService,
    config: ConfigService<Env, true>,
  ) {
    this.refreshTtlMs =
      config.get('REFRESH_TTL_DAYS', { infer: true }) * 24 * 60 * 60 * 1000;
  }

  async register(dto: RegisterDto): Promise<Session> {
    const passwordHash = await argon2.hash(dto.password);
    // Duplicate email -> Postgres 23505 -> filter returns 409
    const user = await this.users.create({
      email: dto.email,
      name: dto.name,
      passwordHash,
    });
    return this.issueSession(user);
  }

  async login(dto: LoginDto): Promise<Session> {
    const found = await this.users.findCredentialsByEmail(dto.email);
    const hash = found?.passwordHash ?? (await this.dummyHash);
    const passwordOk = await argon2.verify(hash, dto.password);

    if (!found || !found.passwordHash || !passwordOk) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }
    return this.issueSession(found.user);
  }

  async refresh(rawToken: string): Promise<Session> {
    const row = await this.refreshTokens.findByHash(
      this.tokens.hashRefreshToken(rawToken),
    );
    if (!row) throw this.invalidSession();

    // A revoked token comes again = somebody copied it. Kill the whole session family.
    if (row.revokedAt) {
      await this.refreshTokens.revokeFamily(row.familyId);
      throw this.invalidSession();
    }
    if (row.expiresAt <= new Date()) throw this.invalidSession();

    const won = await this.refreshTokens.revokeIfActive(row.id);
    if (!won) {
      await this.refreshTokens.revokeFamily(row.familyId);
      throw this.invalidSession();
    }

    const user = await this.users.findById(row.userId);
    if (!user) throw this.invalidSession();

    return this.issueSession(user, row.familyId); // rotation: new token, same family
  }

  async logout(rawToken: string): Promise<void> {
    const row = await this.refreshTokens.findByHash(
      this.tokens.hashRefreshToken(rawToken),
    );
    if (row) await this.refreshTokens.revokeFamily(row.familyId);
  }

  async me(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    if (!user) throw this.invalidSession();
    return user;
  }

  private async issueSession(
    user: PublicUser,
    familyId: string = randomUUID(),
  ): Promise<Session> {
    const accessToken = await this.tokens.signAccessToken({
      id: user.id,
      role: user.role,
    });
    const { raw, hash } = this.tokens.generateRefreshToken();
    const refreshExpiresAt = new Date(Date.now() + this.refreshTtlMs);

    await this.refreshTokens.create({
      userId: user.id,
      familyId,
      tokenHash: hash,
      expiresAt: refreshExpiresAt,
    });
    return { user, accessToken, refreshToken: raw, refreshExpiresAt };
  }

  private invalidSession(): UnauthorizedException {
    return new UnauthorizedException({
      code: 'INVALID_SESSION',
      message: 'Session is not valid',
    });
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<Session> {
    const credentials = await this.users.findPasswordHash(userId);
    if (!credentials) throw this.invalidSession();

    if (!credentials.passwordHash) {
      throw new BadRequestException({
        code: 'NO_PASSWORD',
        message: 'This account has no password',
      });
    }
    // 400, not 401: a 401 would start a token refresh in the Angular interceptor
    if (!(await argon2.verify(credentials.passwordHash, dto.currentPassword))) {
      throw new BadRequestException({
        code: 'WRONG_PASSWORD',
        message: 'Current password is incorrect',
      });
    }
    if (await argon2.verify(credentials.passwordHash, dto.newPassword)) {
      throw new BadRequestException({
        code: 'SAME_PASSWORD',
        message: 'The new password must be different from the current one',
      });
    }

    await this.users.updatePasswordHash(
      userId,
      await argon2.hash(dto.newPassword),
    );
    await this.refreshTokens.revokeAllForUser(userId); // every device must sign in again

    const user = await this.users.findById(userId);
    if (!user) throw this.invalidSession();
    return this.issueSession(user); // this device stays signed in
  }

  async logoutAll(userId: string): Promise<void> {
    await this.refreshTokens.revokeAllForUser(userId);
  }
}
