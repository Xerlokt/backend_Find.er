import { createHash } from 'crypto'
import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { normalizeEmail } from '../../../application/utils/email'

// Moderado de propósito: um limite por conta deixa terceiros travarem o login dela por até uma janela
export const LOGIN_EMAIL_MAX = 10
export const LOGIN_EMAIL_WINDOW = '15 minutes'

const BodySchema = z.object({ email: z.string() })

/**
 * preHandler (o body já foi parseado): limita tentativas de login por email, além do limite por IP.
 * Conta qualquer email, exista a conta ou não, então a resposta não revela nada.
 * Usa createRateLimit porque app.rateLimit() é ignorado quando o limite por IP já rodou na requisição.
 */
export function loginEmailRateLimit(app: FastifyInstance) {
  const check = app.createRateLimit({
    max: LOGIN_EMAIL_MAX,
    timeWindow: LOGIN_EMAIL_WINDOW,
    // hash: chave de tamanho fixo mesmo que o email enviado seja enorme
    keyGenerator: (request) =>
      createHash('sha256').update(normalizeEmail(BodySchema.parse(request.body).email)).digest('hex'),
  })

  return async (request: FastifyRequest, reply: FastifyReply) => {
    // body inválido: o controller responde 400
    if (!BodySchema.safeParse(request.body).success) return

    const limit = await check(request)
    if (!limit.isAllowed && limit.isExceeded) {
      return reply
        .header('retry-after', limit.ttlInSeconds)
        .status(429)
        .send({ statusCode: 429, error: 'Too Many Requests', retryAfter: limit.ttlInSeconds })
    }
  }
}
