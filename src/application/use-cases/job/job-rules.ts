import { DomainError } from '../../errors/domain.error'

/**
 * Regras semânticas de vaga (o formato já foi validado pelo Zod). Erros viram 422 com code próprio.
 */
export function assertSalaryRange(min?: number | null, max?: number | null): void {
  if (min != null && max != null && min > max) {
    throw new DomainError('salaryMin não pode ser maior que salaryMax', 'INVALID_SALARY_RANGE', 422)
  }
}

export function assertExpiresAtInFuture(expiresAt: Date, now: Date = new Date()): void {
  if (expiresAt.getTime() <= now.getTime()) {
    throw new DomainError('expiresAt deve estar no futuro', 'INVALID_EXPIRES_AT', 422)
  }
}

export function assertLocationPair(lat?: number | null, lng?: number | null): void {
  if ((lat == null) !== (lng == null)) {
    throw new DomainError('lat e lng devem ser informados juntos', 'INVALID_LOCATION', 422)
  }
}

/** Todas as regras de uma vaga nova. */
export function assertNewJobRules(input: {
  salaryMin?: number | null
  salaryMax?: number | null
  lat?: number | null
  lng?: number | null
  expiresAt: Date
}): void {
  assertSalaryRange(input.salaryMin, input.salaryMax)
  assertExpiresAtInFuture(input.expiresAt)
  assertLocationPair(input.lat, input.lng)
}
