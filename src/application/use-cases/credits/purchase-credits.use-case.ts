import { ICreditRepository } from '../../../domain/interfaces/credit.repository.interface'
import { DomainError } from '../../errors/domain.error'
import { findCreditPackage } from './credits.constants'

// Falha fechada: a compra simulada só é permitida com NODE_ENV=development/test, ou com opt-in explícito
// (ALLOW_SIMULATED_PURCHASE=true, ex.: ambiente de demonstração). NODE_ENV ausente bloqueia. Lido a cada chamada.
function simulatedPurchaseAllowed(): boolean {
  const env = process.env.NODE_ENV
  return env === 'development' || env === 'test' || process.env.ALLOW_SIMULATED_PURCHASE === 'true'
}

/**
 * SIMULATED purchase: there is no payment gateway yet, so the "payment" is approved instantly
 * and the credits are granted right away. When a gateway exists, grant from its webhook instead.
 */
export class PurchaseCreditsUseCase {
  constructor(private readonly repo: Pick<ICreditRepository, 'findRecruiterByUserId' | 'grantCredits'>) {}

  async execute(
    userId: string,
    packageId: string,
  ): Promise<{ packageId: string; credits: number; priceCents: number; balance: number }> {
    if (!simulatedPurchaseAllowed()) {
      throw new DomainError('Pagamentos ainda não estão disponíveis', 'PAYMENTS_NOT_AVAILABLE', 501)
    }

    const recruiter = await this.repo.findRecruiterByUserId(userId)
    if (!recruiter) throw new DomainError('Forbidden', 'FORBIDDEN', 403)

    const pkg = findCreditPackage(packageId)
    if (!pkg) throw new DomainError('Credit package not found', 'NOT_FOUND', 404)

    const company = await this.repo.grantCredits(recruiter.companyId, pkg.credits, `purchase:${pkg.id}`)
    return { packageId: pkg.id, credits: pkg.credits, priceCents: pkg.priceCents, balance: company.credits }
  }
}
