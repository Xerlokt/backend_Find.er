import { FastifyRequest, FastifyReply } from 'fastify'
import { z } from 'zod'
import { RecruiterRepository } from '../repositories/recruiter.repository'
import { UpsertRecruiterProfileUseCase } from '../../application/use-cases/recruiter/upsert-recruiter-profile.use-case'
import { GetRecruiterProfileUseCase } from '../../application/use-cases/recruiter/get-recruiter-profile.use-case'

const RecruiterProfileSchema = z.object({
  companyId: z.string().uuid(),
})

export class RecruiterController {
  async upsertProfile(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const body = RecruiterProfileSchema.parse(request.body)
    const useCase = new UpsertRecruiterProfileUseCase(new RecruiterRepository())
    const profile = await useCase.execute(request.user.id, body)
    reply.status(200).send(profile)
  }

  async getProfile(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const useCase = new GetRecruiterProfileUseCase(new RecruiterRepository())
    const profile = await useCase.execute(request.user.id)
    reply.status(200).send(profile)
  }
}
