import { ChatInitiator } from '../../domain/entities/chat.entity'

export interface IChatPort {
  createOrGetChat(
    candidateId: string,
    companyId: string,
    jobId: string,
    initiator: ChatInitiator,
  ): Promise<{ chatId: string }>
  /** Id do chat da tríade (candidato, empresa, vaga), ou null se ainda não existe. */
  findChatId(candidateId: string, companyId: string, jobId: string): Promise<string | null>
}
