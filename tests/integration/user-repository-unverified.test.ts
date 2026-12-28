import '../helpers/setup'
import { prisma } from '../../src/infrastructure/database/prisma'
import { UserRepository } from '../../src/adapters/repositories/user.repository'

const repo = new UserRepository()
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000)

describe('UserRepository.deleteUnverifiedByEmail — janela de segurança', () => {
  it('não apaga conta não verificada criada depois do cutoff (dentro da janela)', async () => {
    await prisma.user.create({ data: { email: 'recem@x.com', role: 'CANDIDATE', createdAt: minutesAgo(2) } })
    expect(await repo.deleteUnverifiedByEmail('recem@x.com', minutesAgo(10))).toBe(false)
    expect(await prisma.user.count({ where: { email: 'recem@x.com' } })).toBe(1)
  })

  it('apaga conta não verificada mais antiga que o cutoff', async () => {
    await prisma.user.create({ data: { email: 'velha@x.com', role: 'CANDIDATE', createdAt: minutesAgo(30) } })
    expect(await repo.deleteUnverifiedByEmail('velha@x.com', minutesAgo(10))).toBe(true)
    expect(await prisma.user.count({ where: { email: 'velha@x.com' } })).toBe(0)
  })

  it('nunca apaga conta verificada nem ADMIN, mesmo antiga', async () => {
    await prisma.user.create({ data: { email: 'ok@x.com', role: 'CANDIDATE', emailVerifiedAt: new Date(), createdAt: minutesAgo(600) } })
    await prisma.user.create({ data: { email: 'adm@x.com', role: 'ADMIN', createdAt: minutesAgo(600) } })
    expect(await repo.deleteUnverifiedByEmail('ok@x.com', minutesAgo(10))).toBe(false)
    expect(await repo.deleteUnverifiedByEmail('adm@x.com', minutesAgo(10))).toBe(false)
    expect(await prisma.user.count()).toBe(2)
  })

  it('encontra conta antiga com email em maiúsculas (lookup case-insensitive)', async () => {
    await prisma.user.create({ data: { email: 'Legado@X.com', role: 'CANDIDATE', createdAt: minutesAgo(30) } })
    expect(await repo.deleteUnverifiedByEmail('legado@x.com', minutesAgo(10))).toBe(true)
    expect(await prisma.user.count()).toBe(0)
  })
})

describe('UserRepository.findByEmail — case-insensitive', () => {
  it('acha conta legada gravada com maiúsculas e conta nova em minúsculas', async () => {
    await prisma.user.create({ data: { email: 'Ana@Test.com', role: 'CANDIDATE' } })
    expect((await repo.findByEmail('ana@test.com'))?.email).toBe('Ana@Test.com')
    expect((await repo.findByEmail('ANA@TEST.COM'))?.email).toBe('Ana@Test.com')
    expect(await repo.findByEmail('outra@test.com')).toBeNull()
  })
})
