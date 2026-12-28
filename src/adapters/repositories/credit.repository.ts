import { Prisma } from '@prisma/client'
import { prisma } from '../../infrastructure/database/prisma'
import { ICreditRepository, RecruiterWithCompany, UnlockResult } from '../../domain/interfaces/credit.repository.interface'
import { Swipe, SwipeDirection } from '../../domain/entities/swipe.entity'
import { Unlock } from '../../domain/entities/unlock.entity'
import { Job, Modality } from '../../domain/entities/job.entity'
import { Company } from '../../domain/entities/company.entity'
import { CandidateProfile } from '../../domain/entities/candidate.entity'
import { DomainError } from '../../application/errors/domain.error'

export class CreditRepository implements ICreditRepository {
  async findRecruiterByUserId(userId: string): Promise<RecruiterWithCompany | null> {
    const row = await prisma.recruiterProfile.findUnique({
      where: { userId },
      include: { company: { select: { id: true, plan: true, credits: true } } },
    })
    if (!row) return null
    return {
      id: row.id,
      userId: row.userId,
      companyId: row.companyId,
      company: {
        id: row.company.id,
        plan: row.company.plan,
        credits: row.company.credits,
      },
    }
  }

  async findJobById(id: string): Promise<Job | null> {
    const row = await prisma.job.findUnique({ where: { id } })
    if (!row) return null
    return this.toJobDomain(row)
  }

  async findSwipe(candidateId: string, jobId: string): Promise<Swipe | null> {
    const row = await prisma.swipe.findUnique({
      where: { candidateId_jobId: { candidateId, jobId } },
    })
    if (!row) return null
    return {
      id: row.id,
      candidateId: row.candidateId,
      jobId: row.jobId,
      direction: row.direction as SwipeDirection,
      swipedAt: row.swipedAt,
    }
  }

  async findUnlock(companyId: string, candidateId: string, jobId: string): Promise<Unlock | null> {
    const row = await prisma.unlock.findUnique({
      where: { companyId_candidateId_jobId: { companyId, candidateId, jobId } },
    })
    if (!row) return null
    return {
      id: row.id,
      companyId: row.companyId,
      candidateId: row.candidateId,
      jobId: row.jobId,
      unlockedAt: row.unlockedAt,
      creditsCost: row.creditsCost,
    }
  }

  async findCandidateProfileById(
    id: string,
  ): Promise<(CandidateProfile & { avatarUrl: string | null }) | null> {
    const row = await prisma.candidateProfile.findUnique({
      where: { id },
      include: { user: { select: { avatarUrl: true } } },
    })
    if (!row) return null
    return {
      id: row.id,
      userId: row.userId,
      name: row.name,
      bio: row.bio,
      lat: row.lat,
      lng: row.lng,
      professionId: row.professionId,
      skills: row.skills,
      preferredModalities: row.preferredModalities as Modality[],
      searchRadiusKm: row.searchRadiusKm,
      salaryExpectation: row.salaryExpectation,
      avatarUrl: row.user.avatarUrl,
    }
  }

  async executeUnlock(
    companyId: string,
    candidateId: string,
    jobId: string,
    creditsCost: number,
  ): Promise<UnlockResult> {
    return prisma.$transaction(async (tx) => {
      // Débito condicional ATÔMICO: o UPDATE só afeta a linha se ainda houver saldo (credits >= custo).
      // O Postgres trava a linha no UPDATE, então dois desbloqueios concorrentes são serializados e o
      // saldo nunca fica negativo (ler o saldo e depois decrementar deixaria ambos passarem).
      const debited = await tx.company.updateMany({
        where: { id: companyId, credits: { gte: creditsCost } },
        data: { credits: { decrement: creditsCost } },
      })
      if (debited.count !== 1) {
        // Não debitou: ou a empresa não existe, ou o saldo é insuficiente
        const exists = await tx.company.findUnique({ where: { id: companyId }, select: { id: true } })
        if (!exists) throw new DomainError('Company not found', 'NOT_FOUND', 404)
        throw new DomainError('Insufficient credits', 'INSUFFICIENT_CREDITS', 402)
      }

      try {
        const unlock = await tx.unlock.create({
          data: { companyId, candidateId, jobId, creditsCost },
        })
        await tx.creditTransaction.create({
          data: { companyId, amount: -creditsCost, reason: 'candidate_unlock' },
        })
        return {
          id: unlock.id,
          companyId: unlock.companyId,
          candidateId: unlock.candidateId,
          jobId: unlock.jobId,
          unlockedAt: unlock.unlockedAt,
          creditsCost: unlock.creditsCost,
        }
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new DomainError('Already unlocked', 'ALREADY_UNLOCKED', 409)
        }
        throw err
      }
    })
  }

  async grantCredits(companyId: string, amount: number, reason: string): Promise<Company> {
    return prisma.$transaction(async (tx) => {
      const company = await tx.company.findUnique({ where: { id: companyId } })
      if (!company) throw new DomainError('Company not found', 'NOT_FOUND', 404)
      const updated = await tx.company.update({
        where: { id: companyId },
        data: { credits: { increment: amount } },
      })
      await tx.creditTransaction.create({
        data: { companyId, amount, reason },
      })
      return this.toCompanyDomain(updated)
    })
  }

  private toJobDomain(row: Prisma.JobGetPayload<Record<string, never>>): Job {
    return {
      id: row.id,
      companyId: row.companyId,
      recruiterId: row.recruiterId,
      title: row.title,
      description: row.description,
      professionId: row.professionId,
      salaryMin: row.salaryMin,
      salaryMax: row.salaryMax,
      lat: row.lat,
      lng: row.lng,
      modality: row.modality as Modality,
      requiredSkills: row.requiredSkills,
      expiresAt: row.expiresAt,
      isActive: row.isActive,
      createdAt: row.createdAt,
    }
  }

  private toCompanyDomain(row: Prisma.CompanyGetPayload<Record<string, never>>): Company {
    return {
      id: row.id,
      name: row.name,
      logoUrl: row.logoUrl,
      description: row.description,
      rating: row.rating,
      plan: row.plan,
      planExpiresAt: row.planExpiresAt,
      credits: row.credits,
      createdAt: row.createdAt,
    }
  }
}
