import '../helpers/setup'
import { UserRepository } from '../../src/adapters/repositories/user.repository'
import { prisma } from '../../src/infrastructure/database/prisma'
import { createRefreshToken } from '../helpers/factories'

describe('UserRepository.findOrCreateGoogle — pré-sequestro de conta', () => {
  const repo = new UserRepository()

  it('conta NÃO verificada: zera passwordHash, apaga refresh tokens e código de verificação, e marca como verificada', async () => {
    const victim = await prisma.user.create({
      data: { email: 'vitima@example.com', role: 'CANDIDATE', passwordHash: 'hash-do-invasor', emailVerifiedAt: null },
    })
    await createRefreshToken(victim.id)
    await prisma.emailVerification.create({
      data: { userId: victim.id, codeHash: 'x', expiresAt: new Date(Date.now() + 60_000) },
    })

    const { user, isNew } = await repo.findOrCreateGoogle({ googleId: 'g-1', email: 'vitima@example.com', role: 'CANDIDATE' })

    expect(isNew).toBe(false)
    expect(user.id).toBe(victim.id)
    const row = await prisma.user.findUnique({ where: { id: victim.id } })
    expect(row!.passwordHash).toBeNull()
    expect(row!.googleId).toBe('g-1')
    expect(row!.emailVerifiedAt).not.toBeNull()
    expect(await prisma.refreshToken.count({ where: { userId: victim.id } })).toBe(0)
    expect(await prisma.emailVerification.count({ where: { userId: victim.id } })).toBe(0)
  })

  it('conta JÁ verificada: mantém a senha e os refresh tokens', async () => {
    const u = await prisma.user.create({
      data: { email: 'legit@example.com', role: 'CANDIDATE', passwordHash: 'hash-legitimo', emailVerifiedAt: new Date() },
    })
    await createRefreshToken(u.id)

    await repo.findOrCreateGoogle({ googleId: 'g-2', email: 'legit@example.com', role: 'CANDIDATE' })

    const row = await prisma.user.findUnique({ where: { id: u.id } })
    expect(row!.passwordHash).toBe('hash-legitimo')
    expect(row!.googleId).toBe('g-2')
    expect(await prisma.refreshToken.count({ where: { userId: u.id } })).toBe(1)
  })
})
