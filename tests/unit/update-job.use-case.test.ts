import { UpdateJobUseCase } from '../../src/application/use-cases/job/update-job.use-case'
import type { IJobRepository } from '../../src/domain/interfaces/job.repository.interface'
import type { ICachePort } from '../../src/application/ports/cache.port'

const makeRepo = (): jest.Mocked<IJobRepository> =>
  ({
    create: jest.fn(),
    findById: jest.fn(),
    update: jest.fn(),
    findByRecruiterId: jest.fn(),
    findRecruiterProfileByUserId: jest.fn().mockResolvedValue({ id: 'rec-1', companyId: 'comp-1' }),
    deactivateExpiredJobs: jest.fn(),
  }) as jest.Mocked<IJobRepository>

const makeCache = (): jest.Mocked<ICachePort> => ({
  get: jest.fn().mockResolvedValue(null),
  set: jest.fn().mockResolvedValue(undefined),
  del: jest.fn().mockResolvedValue(undefined),
  invalidatePattern: jest.fn().mockResolvedValue(undefined),
})

const future = () => new Date(Date.now() + 86_400_000)
const baseJob = (over: Record<string, unknown> = {}) =>
  ({
    id: 'job-1',
    recruiterId: 'rec-1',
    salaryMin: 3000,
    salaryMax: 6000,
    isActive: true,
    expiresAt: future(),
    deactivationReason: null,
    ...over,
  }) as any

const setup = (job = baseJob()) => {
  const repo = makeRepo()
  const cache = makeCache()
  repo.findById.mockResolvedValue(job)
  repo.update.mockImplementation(async (_id, data) => ({ ...job, ...data }))
  return { repo, cache, uc: new UpdateJobUseCase(repo, cache) }
}

describe('UpdateJobUseCase — validação semântica (422)', () => {
  it('só salaryMin enviado, maior que o salaryMax salvo -> INVALID_SALARY_RANGE', async () => {
    const { uc, repo } = setup()
    await expect(uc.execute('u', 'job-1', { salaryMin: 7000 })).rejects.toMatchObject({ code: 'INVALID_SALARY_RANGE', statusCode: 422 })
    expect(repo.update).not.toHaveBeenCalled()
  })

  it('só salaryMax enviado, menor que o salaryMin salvo -> INVALID_SALARY_RANGE', async () => {
    const { uc } = setup()
    await expect(uc.execute('u', 'job-1', { salaryMax: 2000 })).rejects.toMatchObject({ code: 'INVALID_SALARY_RANGE', statusCode: 422 })
  })

  it('salário coerente com o que está salvo é aceito', async () => {
    const { uc, repo } = setup()
    await uc.execute('u', 'job-1', { salaryMin: 4000 })
    expect(repo.update).toHaveBeenCalled()
  })

  it('expiresAt no passado -> INVALID_EXPIRES_AT', async () => {
    const { uc, repo } = setup()
    await expect(uc.execute('u', 'job-1', { expiresAt: new Date(Date.now() - 1000) })).rejects.toMatchObject({
      code: 'INVALID_EXPIRES_AT',
      statusCode: 422,
    })
    expect(repo.update).not.toHaveBeenCalled()
  })

  it('lat sem lng -> INVALID_LOCATION', async () => {
    const { uc } = setup()
    await expect(uc.execute('u', 'job-1', { lat: 1 })).rejects.toMatchObject({ code: 'INVALID_LOCATION', statusCode: 422 })
  })
})

describe('UpdateJobUseCase — reativação por expiração', () => {
  it('vaga desativada pelo cron (EXPIRED) volta a ficar ativa ao mover expiresAt para o futuro', async () => {
    const { uc, repo } = setup(baseJob({ isActive: false, deactivationReason: 'EXPIRED', expiresAt: new Date(Date.now() - 1000) }))
    const newDate = future()
    await uc.execute('u', 'job-1', { expiresAt: newDate })
    expect(repo.update).toHaveBeenCalledWith('job-1', expect.objectContaining({ expiresAt: newDate, isActive: true, deactivationReason: null }))
  })

  it('vaga desativada manualmente (MANUAL) NÃO reativa ao mudar a data', async () => {
    const { uc, repo } = setup(baseJob({ isActive: false, deactivationReason: 'MANUAL' }))
    await uc.execute('u', 'job-1', { expiresAt: future() })
    const data = repo.update.mock.calls[0][1]
    expect(data).not.toHaveProperty('isActive')
    expect(data).not.toHaveProperty('deactivationReason')
  })

  it('vaga inativa sem motivo registrado (legado) NÃO reativa', async () => {
    const { uc, repo } = setup(baseJob({ isActive: false, deactivationReason: null }))
    await uc.execute('u', 'job-1', { expiresAt: future() })
    expect(repo.update.mock.calls[0][1]).not.toHaveProperty('isActive')
  })

  it('editar outros campos de uma vaga EXPIRED não a reativa', async () => {
    const { uc, repo } = setup(baseJob({ isActive: false, deactivationReason: 'EXPIRED' }))
    await uc.execute('u', 'job-1', { title: 'Novo título' })
    expect(repo.update.mock.calls[0][1]).not.toHaveProperty('isActive')
  })
})

describe('UpdateJobUseCase — cache', () => {
  it('invalida ranking:<jobId> depois de editar', async () => {
    const { uc, cache } = setup()
    await uc.execute('u', 'job-1', { title: 'x' })
    expect(cache.del).toHaveBeenCalledWith('ranking:job-1')
  })

  it('falha do Redis não derruba a edição', async () => {
    const { uc, cache } = setup()
    cache.del.mockRejectedValue(new Error('redis down'))
    await expect(uc.execute('u', 'job-1', { title: 'x' })).resolves.toBeDefined()
  })

  it('não invalida o cache quando a edição é recusada', async () => {
    const { uc, cache } = setup()
    await expect(uc.execute('u', 'job-1', { salaryMin: 99999 })).rejects.toBeDefined()
    expect(cache.del).not.toHaveBeenCalled()
  })
})
