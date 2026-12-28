import '../helpers/setup'
import { CreditRepository } from '../../src/adapters/repositories/credit.repository'
import { prisma } from '../../src/infrastructure/database/prisma'
import { createUser, createCompany, createJob, createCandidate } from '../helpers/factories'

async function setup(credits: number) {
  const company = await createCompany({ credits })
  const recUser = await createUser({ role: 'RECRUITER' })
  const rec = await prisma.recruiterProfile.create({ data: { userId: recUser.id, companyId: company.id } })
  const job = await createJob(company.id, rec.id)
  return { company, job }
}

describe('CreditRepository.executeUnlock — concorrência', () => {
  it('dois desbloqueios simultâneos com saldo para só 1: exatamente 1 sucesso, 1 INSUFFICIENT_CREDITS, saldo nunca negativo', async () => {
    const { company, job } = await setup(2) // custo 2 -> só cabe um
    const { profile: c1 } = await createCandidate()
    const { profile: c2 } = await createCandidate()
    const repo = new CreditRepository()

    const results = await Promise.allSettled([
      repo.executeUnlock(company.id, c1.id, job.id, 2),
      repo.executeUnlock(company.id, c2.id, job.id, 2),
    ])

    const ok = results.filter((r) => r.status === 'fulfilled')
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    expect(ok).toHaveLength(1)
    expect(failed).toHaveLength(1)
    expect(failed[0].reason).toMatchObject({ code: 'INSUFFICIENT_CREDITS', statusCode: 402 })

    const after = await prisma.company.findUnique({ where: { id: company.id } })
    expect(after!.credits).toBe(0)
    expect(await prisma.unlock.count({ where: { companyId: company.id } })).toBe(1)
    expect(await prisma.creditTransaction.count({ where: { companyId: company.id, reason: 'candidate_unlock' } })).toBe(1)
  })

  it('saldo insuficiente: 402 e nada é gravado', async () => {
    const { company, job } = await setup(1)
    const { profile } = await createCandidate()
    await expect(new CreditRepository().executeUnlock(company.id, profile.id, job.id, 2))
      .rejects.toMatchObject({ code: 'INSUFFICIENT_CREDITS', statusCode: 402 })
    expect((await prisma.company.findUnique({ where: { id: company.id } }))!.credits).toBe(1)
  })

  it('empresa inexistente: 404 NOT_FOUND', async () => {
    const { job } = await setup(5)
    const { profile } = await createCandidate()
    await expect(new CreditRepository().executeUnlock('00000000-0000-0000-0000-000000000000', profile.id, job.id, 2))
      .rejects.toMatchObject({ code: 'NOT_FOUND', statusCode: 404 })
  })

  it('mesmo desbloqueio duas vezes: ALREADY_UNLOCKED e o débito é revertido', async () => {
    const { company, job } = await setup(10)
    const { profile } = await createCandidate()
    const repo = new CreditRepository()
    await repo.executeUnlock(company.id, profile.id, job.id, 2)
    await expect(repo.executeUnlock(company.id, profile.id, job.id, 2))
      .rejects.toMatchObject({ code: 'ALREADY_UNLOCKED', statusCode: 409 })
    expect((await prisma.company.findUnique({ where: { id: company.id } }))!.credits).toBe(8)
  })
})
