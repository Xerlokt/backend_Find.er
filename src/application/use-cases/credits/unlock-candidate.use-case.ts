import { ICreditRepository } from '../../../domain/interfaces/credit.repository.interface'
import { IChatPort } from '../../ports/chat.port'
import { DomainError } from '../../errors/domain.error'
import { ICachePort } from '../../ports/cache.port'
import { decodeUnlockToken } from '../../utils/unlock-token'
import { UNLOCK_COST_BY_PLAN } from './credits.constants'

export class UnlockCandidateUseCase {
  constructor(
    private readonly repo: ICreditRepository,
    private readonly chat: IChatPort,
    private readonly cache?: ICachePort,
  ) {}

  async execute(
    userId: string,
    jobId: string,
    candidateRef: string, // opaque unlockToken from the ranking
  ): Promise<{
    id: string
    companyId: string
    candidateId: string
    jobId: string
    unlockedAt: Date
    creditsCost: number
    chatId: string
  }> {
    const recruiter = await this.repo.findRecruiterByUserId(userId)
    if (!recruiter) throw new DomainError('Forbidden', 'FORBIDDEN', 403)

    const job = await this.repo.findJobById(jobId)
    if (!job) throw new DomainError('Job not found', 'NOT_FOUND', 404)
    if (job.recruiterId !== recruiter.id) throw new DomainError('Forbidden', 'FORBIDDEN', 403)

    // Só o unlockToken (preso à vaga) é aceito: o candidateId cru não resolve candidatos bloqueados
    const candidateId = decodeUnlockToken(candidateRef, jobId)
    if (!candidateId) throw new DomainError('Candidate not found', 'NOT_FOUND', 404)
    const candidate = await this.repo.findCandidateProfileById(candidateId)
    if (!candidate) throw new DomainError('Candidate not found', 'NOT_FOUND', 404)

    // A candidate who never swiped (best-fit pool) or who disliked can be unlocked; a LIKE is already visible
    const swipe = await this.repo.findSwipe(candidateId, jobId)
    if (swipe?.direction === 'LIKE') throw new DomainError('Candidate is already visible', 'CANDIDATE_ALREADY_VISIBLE', 422)

    const existing = await this.repo.findUnlock(recruiter.companyId, candidateId, jobId)
    if (existing) {
      // Desbloqueio completo (com chat) -> 409. Se o chat não existe, a chamada anterior debitou o crédito
      // mas falhou ao criar o chat: recupera de forma idempotente, sem cobrar de novo.
      const existingChatId = await this.chat.findChatId(candidateId, recruiter.companyId, jobId)
      if (existingChatId) throw new DomainError('Already unlocked', 'ALREADY_UNLOCKED', 409)
      const { chatId } = await this.chat.createOrGetChat(candidateId, recruiter.companyId, jobId, 'CREDIT')
      try { await this.cache?.del(`ranking:${jobId}`) } catch { /* Redis down — ok */ }
      return { ...existing, chatId }
    }

    const cost = UNLOCK_COST_BY_PLAN[recruiter.company.plan] ?? UNLOCK_COST_BY_PLAN['FREE']
    const unlock = await this.repo.executeUnlock(recruiter.companyId, candidateId, jobId, cost)

    const { chatId } = await this.chat.createOrGetChat(candidateId, recruiter.companyId, jobId, 'CREDIT')
    // The 30s ranking cache would keep showing the card locked
    try { await this.cache?.del(`ranking:${jobId}`) } catch { /* Redis down — ok */ }
    return { ...unlock, chatId }
  }
}
