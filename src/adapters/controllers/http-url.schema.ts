import { z } from 'zod'

/**
 * URL exibida pelo front (logo etc.): só http/https e até 2048 caracteres.
 * z.string().url() sozinho aceita javascript:, data: e ftp:, que viram XSS/abuso quando renderizados.
 */
export const httpUrlSchema = z
  .string()
  .max(2048)
  .url()
  .refine((value) => {
    try {
      const { protocol } = new URL(value)
      return protocol === 'http:' || protocol === 'https:'
    } catch {
      return false
    }
  }, 'URL deve usar http ou https')
