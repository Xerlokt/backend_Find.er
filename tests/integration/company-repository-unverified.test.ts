import '../helpers/setup'
import { prisma } from '../../src/infrastructure/database/prisma'
import { CompanyRepository } from '../../src/adapters/repositories/company.repository'

const repo = new CompanyRepository()
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000)
const CNPJ = '11222333000181'

async function pendingCompany(userAgeMinutes: number, verified = false) {
  const user = await prisma.user.create({
    data: {
      email: `rh-${Math.random().toString(36).slice(2)}@acme.com`,
      role: 'RECRUITER',
      createdAt: minutesAgo(userAgeMinutes),
      ...(verified ? { emailVerifiedAt: new Date() } : {}),
    },
  })
  const company = await prisma.company.create({ data: { name: 'Acme', cnpj: CNPJ } })
  await prisma.recruiterProfile.create({ data: { userId: user.id, companyId: company.id } })
  return { user, company }
}

describe('CompanyRepository.removeUnverifiedByCnpj — janela de segurança', () => {
  it('não derruba cadastro pendente criado dentro da janela (CNPJ é público)', async () => {
    await pendingCompany(2)
    expect(await repo.removeUnverifiedByCnpj(CNPJ, minutesAgo(10))).toBe(false)
    expect(await prisma.company.count({ where: { cnpj: CNPJ } })).toBe(1)
    expect(await prisma.user.count()).toBe(1)
  })

  it('remove empresa e recrutador pendentes mais antigos que o cutoff', async () => {
    await pendingCompany(30)
    expect(await repo.removeUnverifiedByCnpj(CNPJ, minutesAgo(10))).toBe(true)
    expect(await prisma.company.count({ where: { cnpj: CNPJ } })).toBe(0)
    expect(await prisma.user.count()).toBe(0)
  })

  it('nunca remove empresa com recrutador verificado, mesmo antiga', async () => {
    await pendingCompany(600, true)
    expect(await repo.removeUnverifiedByCnpj(CNPJ, minutesAgo(10))).toBe(false)
    expect(await prisma.company.count({ where: { cnpj: CNPJ } })).toBe(1)
  })

  it('CNPJ sem empresa: libera (true)', async () => {
    expect(await repo.removeUnverifiedByCnpj(CNPJ, minutesAgo(10))).toBe(true)
  })
})
