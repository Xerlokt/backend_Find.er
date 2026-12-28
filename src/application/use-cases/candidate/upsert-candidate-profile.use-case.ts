import { ICandidateRepository } from '../../../domain/interfaces/candidate.repository.interface'
import { CandidateProfile } from '../../../domain/entities/candidate.entity'
import { Modality } from '../../../domain/entities/job.entity'
import { ICachePort } from '../../ports/cache.port'

/** Acima disso, apagar chave por chave custa mais que a varredura: cai para a limpeza ampla de ranking:*. */
export const MAX_TARGETED_RANKING_INVALIDATIONS = 500

export class UpsertCandidateProfileUseCase {
  constructor(
    private readonly repo: ICandidateRepository,
    private readonly cache: ICachePort,
  ) {}

  async execute(
    userId: string,
    data: {
      name: string
      bio?: string | null
      lat?: number | null
      lng?: number | null
      professionId: string
      skills: string[]
      preferredModalities: Modality[]
      salaryExpectation?: number | null
      searchRadiusKm?: number
    },
  ): Promise<CandidateProfile> {
    const previous = await this.repo.findByUserId(userId)
    const profile = await this.repo.upsertProfile(userId, data)
    await this.invalidateCaches(profile.id, [previous?.professionId, profile.professionId])
    return profile
  }

  /**
   * O perfil entra no fit score do próprio feed e dos rankings onde o candidato aparece: as vagas que ele swipou
   * e o pool (sem swipe) das vagas da profissão dele — a antiga e a nova, pois mudar de profissão tira/põe o
   * candidato em pools diferentes. Só esses rankings são apagados; se não der para descobrir quais (erro) ou forem
   * muitos, apaga ranking:* para nunca deixar ranking velho (a opção mais segura).
   */
  private async invalidateCaches(candidateId: string, professionIds: (string | undefined)[]): Promise<void> {
    try { await this.cache.del(`feed:${candidateId}`) } catch { /* Redis down — ok */ }

    const professions = [...new Set(professionIds.filter((p): p is string => !!p))]
    try {
      const jobIds = await this.repo.findRankingJobIdsAffectedBy(candidateId, professions, MAX_TARGETED_RANKING_INVALIDATIONS + 1)
      if (jobIds.length <= MAX_TARGETED_RANKING_INVALIDATIONS) {
        await Promise.all(jobIds.map((id) => this.cache.del(`ranking:${id}`)))
        return
      }
    } catch { /* sem a lista (ou Redis fora): tenta a limpeza ampla abaixo */ }
    try { await this.cache.invalidatePattern('ranking:*') } catch { /* Redis down — ok */ }
  }
}
