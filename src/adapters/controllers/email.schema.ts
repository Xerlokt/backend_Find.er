import { z } from 'zod'

/** Email validado e normalizado (trim + lowercase): "A@x.com" e "a@x.com" são a mesma conta. */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.string().email())
