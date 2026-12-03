import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

interface ErrorBody {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
}

const PG_ERRORS: Record<
  string,
  { status: number; code: string; message: string }
> = {
  '23505': {
    status: HttpStatus.CONFLICT,
    code: 'CONFLICT',
    message: 'Resource already exists',
  },
  '23503': {
    status: HttpStatus.CONFLICT,
    code: 'REFERENCE_ERROR',
    message: 'Related resource is missing or in use',
  },
  '23502': {
    status: HttpStatus.BAD_REQUEST,
    code: 'MISSING_VALUE',
    message: 'A required value is missing',
  },
  '23514': {
    status: HttpStatus.BAD_REQUEST,
    code: 'CONSTRAINT_ERROR',
    message: 'Data violates a rule',
  },
  '22P02': {
    status: HttpStatus.BAD_REQUEST,
    code: 'INVALID_INPUT',
    message: 'Invalid value format',
  },
  '22023': {
    status: HttpStatus.BAD_REQUEST,
    code: 'INVALID_INPUT',
    message: 'Invalid parameter value',
  },
};

// Drizzle wraps the real pg error inside `cause`, so we walk the chain.
function findPgCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (
    let depth = 0;
    depth < 5 && typeof current === 'object' && current !== null;
    depth++
  ) {
    const { code, cause } = current as { code?: unknown; cause?: unknown };
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return code;
    current = cause;
  }
  return undefined;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const body = this.toBody(exception);

    if (body.statusCode >= 500) {
      this.logger.error(
        exception instanceof Error ? exception.stack : String(exception),
      );
    }
    response.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown): ErrorBody {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const raw = exception.getResponse();
      if (typeof raw === 'string') {
        return {
          statusCode: status,
          code: HttpStatus[status] ?? 'ERROR',
          message: raw,
        };
      }
      const { code, message, details } = raw as Partial<ErrorBody>;
      return {
        statusCode: status,
        code: code ?? HttpStatus[status] ?? 'ERROR',
        message: typeof message === 'string' ? message : exception.message,
        details,
      };
    }

    const pgCode = findPgCode(exception);
    const mapped = pgCode ? PG_ERRORS[pgCode] : undefined;
    if (mapped) {
      return {
        statusCode: mapped.status,
        code: mapped.code,
        message: mapped.message,
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    };
  }
}
