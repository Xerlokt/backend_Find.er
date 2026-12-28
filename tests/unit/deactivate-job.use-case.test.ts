import { DeactivateJobUseCase } from '../../src/application/use-cases/job/deactivate-job.use-case'
import type { IJobRepository } from '../../src/domain/interfaces/job.repository.interface'

describe('DeactivateJobUseCase', () => {
  it('desativa registrando o motivo MANUAL (para a troca de data não reativar sozinha)', async () => {
    const repo = {
      findRecruiterProfileByUserId: jest.fn().mockResolvedValue({ id: 'rec-1' }),
      findById: jest.fn().mockResolvedValue({ id: 'job-1', recruiterId: 'rec-1' }),
      update: jest.fn().mockResolvedValue({ id: 'job-1', isActive: false }),
    } as unknown as IJobRepository
    await new DeactivateJobUseCase(repo).execute('u', 'job-1')
    expect(repo.update).toHaveBeenCalledWith('job-1', { isActive: false, deactivationReason: 'MANUAL' })
  })
})
