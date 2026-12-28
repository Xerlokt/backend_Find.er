import { Role } from '@prisma/client'
import { prisma } from '../../infrastructure/database/prisma'
import { IUserRepository, UserPublic } from '../../domain/interfaces/user.repository.interface'
import { User, UserRole } from '../../domain/entities/user.entity'
import { DomainError } from '../../application/errors/domain.error'

type UserFinder = Pick<typeof prisma, 'user'>

/**
 * Os emails novos são gravados em minúsculas (normalizeEmail), então o caminho comum é um findUnique pelo índice único.
 * Contas antigas podem ter maiúsculas: só se o exato falhar cai no findFirst insensitive (sem índice, mas só nesse
 * caso: login/cadastro de email inexistente), assim ninguém fica inacessível sem precisar de migration destrutiva.
 */
async function findUserRowByEmail(db: UserFinder, email: string) {
  const normalized = email.trim().toLowerCase()
  const exact = await db.user.findUnique({ where: { email: normalized } })
  if (exact) return exact
  return db.user.findFirst({ where: { email: { equals: normalized, mode: 'insensitive' } } })
}

export class UserRepository implements IUserRepository {
  async findByEmail(email: string): Promise<User | null> {
    const row = await findUserRowByEmail(prisma, email)
    return row ? this.toDomain(row) : null
  }

  async findById(id: string): Promise<User | null> {
    const row = await prisma.user.findUnique({ where: { id } })
    return row ? this.toDomain(row) : null
  }

  async create(data: { email: string; passwordHash: string; role: UserRole }): Promise<User> {
    const row = await prisma.user.create({ data: { ...data, role: data.role as Role } })
    return this.toDomain(row)
  }

  async markEmailVerified(id: string): Promise<void> {
    await prisma.user.update({ where: { id }, data: { emailVerifiedAt: new Date() } })
  }

  async updateEmail(id: string, email: string): Promise<void> {
    try {
      await prisma.user.update({ where: { id }, data: { email } })
    } catch (e: any) {
      if (e?.code === 'P2002') throw new DomainError('Email already in use', 'CONFLICT', 409)
      throw e
    }
  }

  async deleteUnverifiedByEmail(email: string, createdBefore: Date): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const found = await findUserRowByEmail(tx, email)
      const user = found
        ? await tx.user.findUnique({ where: { id: found.id }, include: { recruiterProfile: true } })
        : null
      // regra única da janela de segurança, checada dentro da transação (sem corrida com a verificação do dono)
      if (!user || user.emailVerifiedAt || user.role === 'ADMIN' || user.createdAt > createdBefore) return false

      await tx.user.delete({ where: { id: user.id } })
      const companyId = user.recruiterProfile?.companyId
      if (companyId) {
        // conta nova nunca verificou o email, então não pode ter vagas/chats: só remove empresa órfã
        const left = await tx.recruiterProfile.count({ where: { companyId } })
        const jobs = await tx.job.count({ where: { companyId } })
        if (left === 0 && jobs === 0) await tx.company.delete({ where: { id: companyId } })
      }
      return true
    })
  }

  async updateGoogleId(id: string, googleId: string, avatarUrl?: string): Promise<User> {
    const row = await prisma.user.update({
      where: { id },
      data: { googleId, ...(avatarUrl !== undefined ? { avatarUrl } : {}) },
    })
    return this.toDomain(row)
  }

  async findOrCreateGoogle(data: {
    googleId: string
    email: string
    avatarUrl?: string
    role: UserRole
  }): Promise<{ user: User; isNew: boolean }> {
    return prisma.$transaction(async (tx) => {
      // Try to find by googleId first (already linked)
      const byGoogleId = await tx.user.findUnique({ where: { googleId: data.googleId } })
      if (byGoogleId) return { user: this.toDomain(byGoogleId), isNew: false }

      // Link googleId to existing account by email
      const existing = await findUserRowByEmail(tx, data.email)
      if (existing) {
        // Pré-sequestro: conta nunca verificada pode ter sido criada por um invasor com o email da vítima
        // e uma senha dele. Ao vincular o Google, a senha é zerada e sessões/códigos pendentes são apagados.
        const wasUnverified = existing.emailVerifiedAt === null
        if (wasUnverified) {
          await tx.refreshToken.deleteMany({ where: { userId: existing.id } })
          await tx.emailVerification.deleteMany({ where: { userId: existing.id } })
        }
        const updated = await tx.user.update({
          where: { id: existing.id },
          data: {
            googleId: data.googleId,
            avatarUrl: data.avatarUrl ?? existing.avatarUrl,
            emailVerifiedAt: existing.emailVerifiedAt ?? new Date(),
            ...(wasUnverified ? { passwordHash: null } : {}),
          },
        })
        return { user: this.toDomain(updated), isNew: false }
      }

      // First Google auth — create new user
      const created = await tx.user.create({
        data: {
          email: data.email,
          googleId: data.googleId,
          avatarUrl: data.avatarUrl,
          role: data.role as Role,
          emailVerifiedAt: new Date(),
        },
      })
      return { user: this.toDomain(created), isNew: true }
    })
  }

  async findMany(opts: { skip: number; take: number }): Promise<UserPublic[]> {
    const rows = await prisma.user.findMany({
      skip: opts.skip,
      take: opts.take,
      select: { id: true, email: true, role: true, avatarUrl: true, createdAt: true, emailVerifiedAt: true },
      orderBy: { createdAt: 'desc' },
    })
    return rows as UserPublic[]
  }

  async findByIdPublic(id: string): Promise<UserPublic | null> {
    const row = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, role: true, avatarUrl: true, createdAt: true, emailVerifiedAt: true },
    })
    return row as UserPublic | null
  }

  private toDomain(row: {
    id: string
    email: string
    passwordHash: string | null
    googleId: string | null
    avatarUrl: string | null
    role: Role
    createdAt: Date
    emailVerifiedAt: Date | null
  }): User {
    return {
      id: row.id,
      email: row.email,
      passwordHash: row.passwordHash,
      googleId: row.googleId,
      avatarUrl: row.avatarUrl,
      role: row.role as UserRole,
      createdAt: row.createdAt,
      emailVerifiedAt: row.emailVerifiedAt,
    }
  }
}
