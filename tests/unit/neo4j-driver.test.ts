const closeMock = jest.fn().mockResolvedValue(undefined)
const driverFactory = jest.fn(() => ({ close: closeMock }))

jest.mock('neo4j-driver', () => ({
  __esModule: true,
  default: { driver: (...args: unknown[]) => (driverFactory as any)(...args), auth: { basic: jest.fn(() => ({})) } },
}))

import { getNeo4jDriver, closeNeo4j } from '../../src/infrastructure/database/neo4j'

describe('closeNeo4j', () => {
  const env = { ...process.env }
  beforeEach(() => {
    process.env.NEO4J_URI = 'bolt://x:7687'
    process.env.NEO4J_USER = 'u'
    process.env.NEO4J_PASSWORD = 'p'
    closeMock.mockClear()
    driverFactory.mockClear()
  })
  afterAll(() => {
    process.env = env
  })

  it('é seguro sem driver criado', async () => {
    await closeNeo4j()
    await expect(closeNeo4j()).resolves.toBeUndefined()
    expect(closeMock).not.toHaveBeenCalled()
  })

  it('é idempotente: fecha o driver uma única vez', async () => {
    getNeo4jDriver()
    await closeNeo4j()
    await closeNeo4j()
    expect(closeMock).toHaveBeenCalledTimes(1)
  })

  it('getNeo4jDriver recria o driver sob demanda depois do close', async () => {
    const first = getNeo4jDriver()
    expect(getNeo4jDriver()).toBe(first)
    await closeNeo4j()
    const second = getNeo4jDriver()
    expect(second).not.toBe(first)
    expect(driverFactory).toHaveBeenCalledTimes(2)
  })
})
