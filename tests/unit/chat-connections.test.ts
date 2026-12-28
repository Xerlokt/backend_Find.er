import { ConnectionRegistry } from '../../src/infrastructure/http/chat-connections'
import { authenticateWebSocket } from '../../src/infrastructure/http/plugins/authenticate.hook'

const sock = (open = true) => ({ OPEN: 1, readyState: open ? 1 : 3, send: jest.fn() }) as any

describe('ConnectionRegistry', () => {
  it('broadcast só envia para sockets abertos da sala', () => {
    const reg = new ConnectionRegistry()
    const a = sock(); const closed = sock(false); const other = sock()
    reg.add('c1', a); reg.add('c1', closed); reg.add('c2', other)
    reg.broadcast('c1', { hi: 1 })
    expect(a.send).toHaveBeenCalledWith(JSON.stringify({ hi: 1 }))
    expect(closed.send).not.toHaveBeenCalled()
    expect(other.send).not.toHaveBeenCalled()
  })

  it('remove apaga a sala quando esvazia e é seguro remover socket que nunca foi adicionado', () => {
    const reg = new ConnectionRegistry()
    const a = sock()
    reg.add('c1', a)
    reg.remove('c1', sock()) // nunca adicionado
    expect(reg.size('c1')).toBe(1)
    reg.remove('c1', a)
    expect(reg.size('c1')).toBe(0)
    expect(reg.hasRoom('c1')).toBe(false)
    expect(() => reg.remove('nao-existe', a)).not.toThrow()
  })
})

describe('authenticateWebSocket (navegador não envia header no WebSocket)', () => {
  const makeReq = (headers: Record<string, string>, query: Record<string, unknown>, verified = true) => {
    const req: any = {
      headers, query,
      user: { id: 'u1', role: 'CANDIDATE', emailVerified: true },
      jwtVerify: jest.fn(async () => { if (!verified) throw new Error('bad') }),
    }
    return req
  }

  it('usa ?token= quando não há Authorization', async () => {
    const req = makeReq({}, { token: 'abc' })
    await authenticateWebSocket(req, {} as any)
    expect(req.headers.authorization).toBe('Bearer abc')
    expect(req.jwtVerify).toHaveBeenCalled()
  })

  it('Authorization tem prioridade sobre ?token=', async () => {
    const req = makeReq({ authorization: 'Bearer header' }, { token: 'abc' })
    await authenticateWebSocket(req, {} as any)
    expect(req.headers.authorization).toBe('Bearer header')
  })

  it('token inválido: 401', async () => {
    const req = makeReq({}, { token: 'zzz' }, false)
    await expect(authenticateWebSocket(req, {} as any)).rejects.toMatchObject({ statusCode: 401 })
  })

  it('email não verificado: 403', async () => {
    const req = makeReq({}, { token: 'abc' })
    req.user.emailVerified = false
    await expect(authenticateWebSocket(req, {} as any)).rejects.toMatchObject({ statusCode: 403 })
  })

  it('ignora ?token= que não seja string', async () => {
    const req = makeReq({}, { token: ['a', 'b'] })
    await authenticateWebSocket(req, {} as any)
    expect(req.headers.authorization).toBeUndefined()
  })
})
