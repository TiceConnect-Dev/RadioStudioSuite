import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

export const uuid = z.uuid();
export const name = z.string().trim().min(1).max(120);
export const email = z.email().max(254).transform(value => value.toLowerCase());
export const credentials = z.object({ email, password: z.string().min(12).max(256) }).strict();
export const named = z.object({ name }).strict();
export const membership = z.object({ userId: uuid, role: z.enum(['viewer', 'operator']) }).strict();
export const airCommand = z.object({
  commandId: uuid,
  studioId: uuid,
  action: z.enum(['reserve', 'release']),
}).strict();

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException('Données invalides');
  return result.data;
}
