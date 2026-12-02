import { z } from 'zod';

// One email rule for the whole API: trim, lower case, then validate.
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email());
