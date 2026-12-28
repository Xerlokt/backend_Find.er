import {
  UpsertCandidateProfileUseCase,
  MAX_TARGETED_RANKING_INVALIDATIONS,
} from '../../src/application/use-cases/candidate/upsert-candidate-profile.use-case'
import type { ICandidateRepository } from '../../src/domain/interfaces/candidate.repository.interface'
import type { ICachePort } from '../../src/application/ports/cache.port'

const makeRepo = (): jest.Mocked<ICandidateRepository> => ({
  upsertProfile: jest.fn(),
  findByUserId: jest.fn().mockResolvedValue(null),
  getMetrics: jest.fn(),
  findRankingJobIdsAffectedBy: jest.fn().mockResolvedValue([]),
} as jest.Mocked<ICandidateRepository>)

const makeCache = (): jest.Mocked<ICachePort> => ({
  get: jest.fn().mockResolvedValue(null),
  set: jest.fn().mockResolvedValue(undefined),
  del: jest.fn().mockResolvedValue(undefined),
  invalidatePattern: jest.fn().mockResolvedValue(undefined),
})

const input = { name: 'Alice', professionId: 'backend-dev', skills: ['nodejs'], preferredModalities: ['REMOTE'] } as any

describe('UpsertCandidateProfileUseCase', () => {
  beforeEach(() => jest.clearAllMocks())

  it('delegates to repo.upsertProfile and returns its result', async () => {
    const repo = makeRepo()
    const mockProfile = { id: 'cand-1', userId: 'user-1', name: 'Alice', professionId: 'backend-dev' }
    repo.upsertProfile.mockResolvedValue(mockProfile as any)
    const uc = new UpsertCandidateProfileUseCase(repo, makeCache())
    const result = await uc.execute('user-1', input)
    expect(repo.upsertProfile).toHaveBeenCalledWith('user-1', input)
    expect(result).toEqual(mockProfile)
  })

  it('invalida o feed do próprio candidato (feed:<candidateId>)', async () => {
    const repo = makeRepo()
    const cache = makeCache()
    repo.upsertProfile.mockResolvedValue({ id: 'cand-1', professionId: 'backend-dev' } as any)
    await new UpsertCandidateProfileUseCase(repo, cache).execute('user-1', input)
    expect(cache.del).toHaveBeenCalledWith('feed:cand-1')
  })

  it('invalida só o ranking das vagas afetadas, sem varrer ranking:*', async () => {
    const repo = makeRepo()
    const cache = makeCache()
    repo.upsertProfile.mockResolvedValue({ id: 'cand-1', professionId: 'backend-dev' } as any)
    repo.findRankingJobIdsAffectedBy.mockResolvedValue(['job-a', 'job-b'])
    await new UpsertCandidateProfileUseCase(repo, cache).execute('user-1', input)
    expect(cache.del).toHaveBeenCalledWith('ranking:job-a')
    expect(cache.del).toHaveBeenCalledWith('ranking:job-b')
    expect(cache.invalidatePattern).not.toHaveBeenCalled()
  })

  it('considera a profissão antiga e a nova (o pool sem swipe depende da profissão)', async () => {
    const repo = makeRepo()
    repo.findByUserId.mockResolvedValue({ id: 'cand-1', professionId: 'designer' } as any)
    repo.upsertProfile.mockResolvedValue({ id: 'cand-1', professionId: 'backend-dev' } as any)
    await new UpsertCandidateProfileUseCase(repo, makeCache()).execute('user-1', input)
    const [candidateId, professions] = repo.findRankingJobIdsAffectedBy.mock.calls[0]
    expect(candidateId).toBe('cand-1')
    expect([...professions].sort()).toEqual(['backend-dev', 'designer'])
  })

  it('perfil novo (sem profissão antiga): usa só a nova', async () => {
    const repo = makeRepo()
    repo.upsertProfile.mockResolvedValue({ id: 'cand-1', professionId: 'backend-dev' } as any)
    await new UpsertCandidateProfileUseCase(repo, makeCache()).execute('user-1', input)
    expect(repo.findRankingJobIdsAffectedBy.mock.calls[0][1]).toEqual(['backend-dev'])
  })

  it('acima do teto de vagas afetadas, cai para a limpeza ampla ranking:* (nunca deixa ranking velho)', async () => {
    const repo = makeRepo()
    const cache = makeCache()
    repo.upsertProfile.mockResolvedValue({ id: 'cand-1', professionId: 'backend-dev' } as any)
    repo.findRankingJobIdsAffectedBy.mockResolvedValue(Array.from({ length: MAX_TARGETED_RANKING_INVALIDATIONS + 1 }, (_, i) => `j${i}`))
    await new UpsertCandidateProfileUseCase(repo, cache).execute('user-1', input)
    expect(cache.invalidatePattern).toHaveBeenCalledWith('ranking:*')
    expect(cache.del).not.toHaveBeenCalledWith('ranking:j0')
  })

  it('falha ao descobrir as vagas afetadas também cai para ranking:*', async () => {
    const repo = makeRepo()
    const cache = makeCache()
    repo.upsertProfile.mockResolvedValue({ id: 'cand-1', professionId: 'backend-dev' } as any)
    repo.findRankingJobIdsAffectedBy.mockRejectedValue(new Error('db'))
    await new UpsertCandidateProfileUseCase(repo, cache).execute('user-1', input)
    expect(cache.invalidatePattern).toHaveBeenCalledWith('ranking:*')
  })

  it('Redis fora do ar não derruba o upsert', async () => {
    const repo = makeRepo()
    const cache = makeCache()
    cache.del.mockRejectedValue(new Error('redis'))
    cache.invalidatePattern.mockRejectedValue(new Error('redis'))
    repo.upsertProfile.mockResolvedValue({ id: 'cand-1', professionId: 'backend-dev' } as any)
    repo.findRankingJobIdsAffectedBy.mockResolvedValue(['job-a'])
    await expect(new UpsertCandidateProfileUseCase(repo, cache).execute('user-1', input)).resolves.toBeDefined()
  })
})
