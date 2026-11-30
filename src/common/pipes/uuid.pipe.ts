import { z } from 'zod';
import { ZodValidationPipe } from './zod-validation.pipe.js';

export const uuidPipe = new ZodValidationPipe(z.uuid());
