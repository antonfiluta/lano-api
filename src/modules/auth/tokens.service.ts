import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';
import type { AuthUser } from '../../common/types/auth-user.js';
import type { Env } from '../../config/env.js';
import { usersRolesEnum } from '../../db/schema/index.js';

const accessPayloadSchema = z.object({
  sub: z.uuid(),
  role: z.enum(usersRolesEnum.enumValues),
});

@Injectable()
export class TokensService {
  private readonly secret: Uint8Array;
  private readonly accessTtlSeconds: number;

  constructor(config: ConfigService<Env, true>) {
    this.secret = new TextEncoder().encode(
      config.get('JWT_ACCESS_SECRET', { infer: true }),
    );
    this.accessTtlSeconds = config.get('ACCESS_TTL_SECONDS', { infer: true });
  }

  signAccessToken(user: AuthUser): Promise<string> {
    return new SignJWT({ role: user.role })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(`${this.accessTtlSeconds}s`)
      .sign(this.secret);
  }

  async verifyAccessToken(token: string): Promise<AuthUser> {
    const { payload } = await jwtVerify(token, this.secret, {
      algorithms: ['HS256'],
    });
    const parsed = accessPayloadSchema.parse(payload);
    return { id: parsed.sub, role: parsed.role };
  }

  generateRefreshToken(): { raw: string; hash: string } {
    const raw = randomBytes(32).toString('base64url');
    return { raw, hash: this.hashRefreshToken(raw) };
  }

  hashRefreshToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }
}
