import type { FastifyReply, FastifyRequest } from 'fastify'
import type { WebSocket } from '@fastify/websocket'

/**
 * Erros de protocolo do `ws` (WS_ERR_*, ex.: frame acima do maxPayload) já disparam o fechamento com o
 * código certo; o handler padrão do @fastify/websocket chama terminate() e o cliente só enxerga 1006.
 * Nos demais erros mantém o padrão: derruba a conexão.
 */
export function websocketErrorHandler(
  error: Error & { code?: string },
  socket: WebSocket,
  request: FastifyRequest,
  _reply: FastifyReply,
): void {
  request.log.error(error)
  if (!error.code?.startsWith('WS_ERR_')) socket.terminate()
}
