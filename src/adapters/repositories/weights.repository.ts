import { prisma } from '../../infrastructure/database/prisma'
import { IWeightsRepository, WeightsData } from '../../domain/interfaces/weights.repository.interface'
import { CandidateWeights } from '../../domain/entities/candidate-weights.entity'

export class WeightsRepository implements IWeightsRepository {
  async updateWeights(
    candidateId: string,
    compute: (current: CandidateWeights | null) => WeightsData,
  ): Promise<CandidateWeights> {
    return prisma.$transaction(async (tx) => {
      // ON CONFLICT DO NOTHING: garante que há uma linha para travar, mesmo em primeiros LIKEs simultâneos
      const { count } = await tx.candidateWeights.createMany({ data: [{ candidateId }], skipDuplicates: true })
      // UPDATE sem efeito só para travar a linha até o commit: LIKEs concorrentes do mesmo candidato entram em fila,
      // e este UPDATE (READ COMMITTED) já devolve o que o anterior gravou.
      const locked = await tx.candidateWeights.update({
        where: { candidateId },
        data: { likeCount: { increment: 0 } },
      })
      const data = compute(count === 1 ? null : this.toDomain(locked))
      const row = await tx.candidateWeights.update({ where: { candidateId }, data })
      return this.toDomain(row)
    })
  }

  async findByCandidateId(candidateId: string): Promise<CandidateWeights | null> {
    const row = await prisma.candidateWeights.findUnique({ where: { candidateId } })
    return row ? this.toDomain(row) : null
  }

  private toDomain(row: any): CandidateWeights {
    return {
      id: row.id,
      candidateId: row.candidateId,
      professionWeight: row.professionWeight,
      skillsWeight: row.skillsWeight,
      locationWeight: row.locationWeight,
      modalityWeight: row.modalityWeight,
      salaryWeight: row.salaryWeight,
      likeCount: row.likeCount,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }
}
