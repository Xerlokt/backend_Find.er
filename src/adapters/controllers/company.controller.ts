import { FastifyRequest, FastifyReply } from 'fastify'
import { z } from 'zod'
import { CreateCompanyUseCase } from '../../application/use-cases/company/create-company.use-case'
import { GetCompanyUseCase } from '../../application/use-cases/company/get-company.use-case'
import { CompanyRepository } from '../repositories/company.repository'
import { httpUrlSchema } from './http-url.schema'

const CreateCompanySchema = z.object({
  name: z.string().min(1).max(150),
  logoUrl: httpUrlSchema.optional(),
  description: z.string().max(1000).optional(),
})

const CompanyParamsSchema = z.object({ id: z.string().uuid() })

export class CompanyController {
  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const body = CreateCompanySchema.parse(request.body)
    const useCase = new CreateCompanyUseCase(new CompanyRepository())
    const result = await useCase.execute(body)
    reply.status(201).send(result)
  }

  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = CompanyParamsSchema.parse(request.params)
    const useCase = new GetCompanyUseCase(new CompanyRepository())
    const result = await useCase.execute(id, { userId: request.user.id, role: request.user.role })
    reply.status(200).send(result)
  }
}
