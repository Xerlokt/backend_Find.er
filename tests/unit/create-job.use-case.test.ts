import { CreateJobUseCase } from '../../src/application/use-cases/job/create-job.use-case'
import type { IJobRepository } from '../../src/domain/interfaces/job.repository.interface'

const makeRepo = (): jest.Mocked<IJobRepository> => ({
  create: jest.fn(),
  findById: jest.fn(),
  update: jest.fn(),
  findByRecruiterId: jest.fn(),
  findRecruiterProfileByUserId: jest.fn(),
  deactivateExpiredJobs: jest.fn(),
} as jest.Mocked<IJobRepository>)

const baseJobInput = {
  title: 'Backend Dev',
  description: 'We need a backend dev',
  professionId: 'backend-dev',
  modality: 'REMOTE' as any,
  requiredSkills: ['nodejs'],
  expiresAt: new Date(Date.now() + 86400000),
}

describe('CreateJobUseCase', () => {
  beforeEach(() => jest.clearAllMocks())

  it('throws NOT_FOUND (404) when recruiter profile does not exist', async () => {
    const repo = makeRepo()
    repo.findRecruiterProfileByUserId.mockResolvedValue(null)
    const uc = new CreateJobUseCase(repo)
    await expect(uc.execute('user-1', baseJobInput)).rejects.toMatchObject({ code: 'NOT_FOUND', statusCode: 404 })
    expect(repo.create).not.toHaveBeenCalled()
  })

  it('calls repo.create with recruiter id and companyId from profile', async () => {
    const repo = makeRepo()
    repo.findRecruiterProfileByUserId.mockResolvedValue({ id: 'rec-1', companyId: 'comp-1' } as any)
    repo.create.mockResolvedValue({ id: 'job-1' } as any)
    const uc = new CreateJobUseCase(repo)
    const result = await uc.execute('user-1', baseJobInput)
    expect(repo.create).toHaveBeenCalledWith('rec-1', expect.objectContaining({ companyId: 'comp-1' }))
    expect(result).toMatchObject({ id: 'job-1' })
  })
})

describe('CreateJobUseCase — validação semântica (422)', () => {
  const setup = () => {
    const repo = makeRepo()
    repo.findRecruiterProfileByUserId.mockResolvedValue({ id: 'rec-1', companyId: 'comp-1' } as any)
    repo.create.mockResolvedValue({ id: 'job-1' } as any)
    return { repo, uc: new CreateJobUseCase(repo) }
  }

  it('salaryMin > salaryMax -> 422 INVALID_SALARY_RANGE e não cria', async () => {
    const { repo, uc } = setup()
    await expect(uc.execute('u', { ...baseJobInput, salaryMin: 9000, salaryMax: 5000 })).rejects.toMatchObject({
      code: 'INVALID_SALARY_RANGE',
      statusCode: 422,
    })
    expect(repo.create).not.toHaveBeenCalled()
  })

  it('salaryMin == salaryMax é aceito', async () => {
    const { uc } = setup()
    await expect(uc.execute('u', { ...baseJobInput, salaryMin: 5000, salaryMax: 5000 })).resolves.toBeDefined()
  })

  it('expiresAt no passado -> 422 INVALID_EXPIRES_AT', async () => {
    const { repo, uc } = setup()
    await expect(uc.execute('u', { ...baseJobInput, expiresAt: new Date(Date.now() - 1000) })).rejects.toMatchObject({
      code: 'INVALID_EXPIRES_AT',
      statusCode: 422,
    })
    expect(repo.create).not.toHaveBeenCalled()
  })

  it.each([
    ['só lat', { lat: -23.5 }],
    ['só lng', { lng: -46.6 }],
  ])('%s -> 422 INVALID_LOCATION', async (_n, loc) => {
    const { repo, uc } = setup()
    await expect(uc.execute('u', { ...baseJobInput, ...loc })).rejects.toMatchObject({ code: 'INVALID_LOCATION', statusCode: 422 })
    expect(repo.create).not.toHaveBeenCalled()
  })

  it('lat e lng juntos são aceitos', async () => {
    const { uc } = setup()
    await expect(uc.execute('u', { ...baseJobInput, lat: -23.5, lng: -46.6 })).resolves.toBeDefined()
  })
})
