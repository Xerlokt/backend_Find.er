import { ChatService } from '../../src/adapters/services/chat.service'
import type { IChatRepository } from '../../src/domain/interfaces/chat.repository.interface'

const makeRepo = (state: { isActive: boolean; expiresAt: Date | null }) =>
  ({
    findParticipants: jest.fn().mockResolvedValue({
      candidateUserId: 'cand',
      recruiterUserId: 'rec',
      companyName: 'Nubloom',
      ...state,
    }),
    countRecruiterMessages: jest.fn().mockResolvedValue(1),
    createMessage: jest.fn().mockResolvedValue({ id: 'm1' }),
  }) as unknown as jest.Mocked<IChatRepository>

describe('ChatService.sendMessage → estado do chat', () => {
  it('chat inativo: CHAT_INACTIVE (403), sem persistir nem notificar', async () => {
    const repo = makeRepo({ isActive: false, expiresAt: null })
    const notify = { execute: jest.fn() }

    await expect(new ChatService(repo, notify).sendMessage('c1', 'rec', 'oi')).rejects.toMatchObject({
      code: 'CHAT_INACTIVE',
      statusCode: 403,
    })
    expect(repo.createMessage).not.toHaveBeenCalled()
    expect(notify.execute).not.toHaveBeenCalled()
  })

  it('chat expirado: CHAT_EXPIRED (403), sem persistir', async () => {
    const repo = makeRepo({ isActive: true, expiresAt: new Date(Date.now() - 1000) })

    await expect(new ChatService(repo).sendMessage('c1', 'cand', 'oi')).rejects.toMatchObject({
      code: 'CHAT_EXPIRED',
      statusCode: 403,
    })
    expect(repo.createMessage).not.toHaveBeenCalled()
  })

  it.each([
    ['sem data de expiração', null],
    ['com expiração futura', new Date(Date.now() + 60_000)],
  ])('chat ativo %s: envia', async (_label, expiresAt) => {
    const repo = makeRepo({ isActive: true, expiresAt })

    await new ChatService(repo).sendMessage('c1', 'rec', 'oi')

    expect(repo.createMessage).toHaveBeenCalledWith('c1', 'rec', 'oi')
  })

  it('não participante recebe NOT_PARTICIPANT, sem revelar o estado do chat', async () => {
    const repo = makeRepo({ isActive: false, expiresAt: null })

    await expect(new ChatService(repo).sendMessage('c1', 'intruso', 'oi')).rejects.toMatchObject({
      code: 'NOT_PARTICIPANT',
    })
  })
})
