jest.mock('../../src/infrastructure/database/prisma', () => ({
  prisma: { message: { findMany: jest.fn().mockResolvedValue([]) } },
}))

import { ChatRepository } from '../../src/adapters/repositories/chat.repository'
import { prisma } from '../../src/infrastructure/database/prisma'

describe('ChatRepository.findMessages', () => {
  it('ordena por createdAt com id como desempate (ordem total para o cursor)', async () => {
    await new ChatRepository().findMessages('c1', 'm9', 20)

    expect(prisma.message.findMany).toHaveBeenCalledWith({
      where: { chatId: 'c1' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 21,
      cursor: { id: 'm9' },
      skip: 1,
    })
  })
})
