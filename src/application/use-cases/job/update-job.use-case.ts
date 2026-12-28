import { IJobRepository } from '../../../domain/interfaces/job.repository.interface'
import { Job } from '../../../domain/entities/job.entity'
import { DomainError } from '../../errors/domain.error'
import { ICachePort } from '../../ports/cache.port'
import { assertExpiresAtInFuture, assertLocationPair, assertSalaryRange } from './job-rules'

export class UpdateJobUseCase {
  constructor(
    private readonly repo: IJobRepository,
    private readonly cache?: ICachePort,
  ) {}

  async execute(
    userId: string,
    jobId: string,
    data: Partial<Omit<Job, 'id' | 'companyId' | 'recruiterId' | 'createdAt'>>,
  ): Promise<Job> {
    const profile = await this.repo.findRecruiterProfileByUserId(userId)
    if (!profile) throw new DomainError('Recruiter profile not found', 'NOT_FOUND', 404)
    const job = await this.repo.findById(jobId)
    if (!job) throw new DomainError('Job not found', 'NOT_FOUND', 404)
    if (job.recruiterId !== profile.id) throw new DomainError('Forbidden', 'FORBIDDEN', 403)

    // faixa salarial vale para o resultado final: quando só um lado vem, compara com o valor já salvo
    assertSalaryRange(
      data.salaryMin !== undefined ? data.salaryMin : job.salaryMin,
      data.salaryMax !== undefined ? data.salaryMax : job.salaryMax,
    )
    if (data.expiresAt !== undefined) assertExpiresAtInFuture(data.expiresAt)
    // localização só é checada se o PATCH mexe nela (par obrigatório no próprio pedido)
    if (data.lat !== undefined || data.lng !== undefined) assertLocationPair(data.lat, data.lng)

    // vaga que o cron desativou por expiração volta ao ar quando o recrutador move a data para o futuro;
    // a desativada manualmente (ou sem motivo registrado) continua inativa
    const reactivate = data.expiresAt !== undefined && !job.isActive && job.deactivationReason === 'EXPIRED'
    const updated = await this.repo.update(jobId, reactivate ? { ...data, isActive: true, deactivationReason: null } : data)

    // a edição muda o fit score: o ranking em cache dessa vaga está velho (o feed do candidato expira em 60s)
    try { await this.cache?.del(`ranking:${jobId}`) } catch { /* Redis down — ok */ }
    return updated
  }
}
