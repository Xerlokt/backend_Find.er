import { DomainError } from '../../application/errors/domain.error'
import { ChatInitiator } from '../../domain/entities/chat.entity'
import type { IChatPort } from '../../application/ports/chat.port'
import type { IChatRepository } from '../../domain/interfaces/chat.repository.interface'
import type { INotifyNewMessage } from '../../application/use-cases/push/notify-new-message.use-case'

export class ChatService implements IChatPort {
  constructor(
    private readonly repo: IChatRepository,
    private readonly notifier?: INotifyNewMessage,
  ) {}

  async createOrGetChat(
    candidateId: string,
    companyId: string,
    jobId: string,
    initiator: ChatInitiator,
  ): Promise<{ chatId: string }> {
    const chat = await this.repo.createOrGetChat(candidateId, companyId, jobId, initiator)
    return { chatId: chat.id }
  }

  async findChatId(candidateId: string, companyId: string, jobId: string): Promise<string | null> {
    const chat = await this.repo.findByKey(candidateId, companyId, jobId)
    return chat?.id ?? null
  }

  async sendMessage(
    chatId: string,
    senderId: string,
    content: string,
  ): Promise<{
    id: string
    chatId: string
    senderId: string
    content: string
    createdAt: Date
    readAt: Date | null
  }> {
    const participants = await this.repo.findParticipants(chatId)
    if (!participants) throw new DomainError('Chat not found', 'NOT_FOUND', 404)

    const { candidateUserId, recruiterUserId } = participants

    // Participant check (D-09): sender must be candidate or recruiter
    if (senderId !== candidateUserId && senderId !== recruiterUserId) {
      throw new DomainError('Not a participant', 'NOT_PARTICIPANT', 403)
    }

    // Só o envio é bloqueado: o histórico continua legível em chat inativo ou expirado
    if (!participants.isActive) throw new DomainError('Chat is inactive', 'CHAT_INACTIVE', 403)
    if (participants.expiresAt && participants.expiresAt <= new Date()) {
      throw new DomainError('Chat has expired', 'CHAT_EXPIRED', 403)
    }

    // Recruiter-first rule (D-04): check by senderId vs recruiter's userId, NOT by role
    const recruiterMessageCount = await this.repo.countRecruiterMessages(chatId, recruiterUserId)
    if (recruiterMessageCount === 0 && senderId !== recruiterUserId) {
      throw new DomainError('Recruiter must send first message', 'RECRUITER_MUST_INITIATE', 403)
    }

    const message = await this.repo.createMessage(chatId, senderId, content)

    // Só o recrutador dispara aviso: ainda não existe app de recrutador. Best-effort, nunca atrasa nem derruba o envio.
    if (this.notifier && senderId === recruiterUserId) {
      void this.notifier
        .execute({ recipientUserId: candidateUserId, chatId, title: participants.companyName, content })
        .catch(() => {})
    }

    return message
  }

  async verifyParticipant(chatId: string, userId: string): Promise<boolean> {
    const participants = await this.repo.findParticipants(chatId)
    if (!participants) return false
    return userId === participants.candidateUserId || userId === participants.recruiterUserId
  }
}
