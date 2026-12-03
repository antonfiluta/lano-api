import { z } from 'zod';

// .strict() blocks mass assignment: the client cannot send role, email or passwordHash.
export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(255).optional(),
    occupation: z
      .string()
      .trim()
      .max(255)
      .transform((value) => (value === '' ? null : value))
      .nullable()
      .optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const deleteAccountSchema = z
  .object({ password: z.string().min(1).max(128) })
  .strict();

export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;
export type DeleteAccountDto = z.infer<typeof deleteAccountSchema>;
