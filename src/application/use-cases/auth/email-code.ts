import { createHmac, randomInt, timingSafeEqual } from 'crypto'
import { getAppSecret } from '../../config/app-secret'

export const CODE_TTL_MINUTES = 10
export const MAX_ATTEMPTS = 5
export const RESEND_COOLDOWN_SECONDS = 60

export function generateCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0')
}

export function hashCode(userId: string, code: string): string {
  return createHmac('sha256', getAppSecret()).update(`${userId}:${code}`).digest('hex')
}

export function codesMatch(expectedHash: string, userId: string, code: string): boolean {
  const a = Buffer.from(expectedHash, 'hex')
  const b = Buffer.from(hashCode(userId, code), 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Janela de segurança: uma conta que nunca verificou o email só pode ser substituída por um novo cadastro
 * depois disso. Sem ela, qualquer um cadastraria o email de outra pessoa durante o fluxo de verificação dela
 * e apagaria a conta. É a mesma duração do código, então quem ainda pode digitar o código não é derrubado.
 */
export const UNVERIFIED_REPLACE_WINDOW_MINUTES = CODE_TTL_MINUTES

/** Contas criadas depois deste instante ainda estão dentro da janela e não podem ser substituídas. */
export function unverifiedReplaceCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - UNVERIFIED_REPLACE_WINDOW_MINUTES * 60_000)
}

export function canReplaceUnverified(
  user: { emailVerifiedAt: Date | null; createdAt: Date },
  now: Date = new Date(),
): boolean {
  return !user.emailVerifiedAt && user.createdAt <= unverifiedReplaceCutoff(now)
}
