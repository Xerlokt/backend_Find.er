// O WebSocket aceita o access token em `?token=`, e a URL vai para o log em mais de um lugar (req serializado,
// mensagem do 404, aviso do @fastify/websocket). Por isso a redação é feita na linha já serializada.
const QUERY_PARAM = /([?&])([^=&?"\\\s]+)=([^&"\\\s]*)/g

// a chave pode vir percent-encoded (%74oken) e o parser de query a decodifica do mesmo jeito
function isTokenKey(key: string): boolean {
  try {
    return decodeURIComponent(key).toLowerCase() === 'token'
  } catch {
    return false
  }
}

export function redactLogLine(line: string): string {
  return line.replace(QUERY_PARAM, (match, separator: string, key: string) =>
    isTokenKey(key) ? `${separator}${key}=[REDACTED]` : match,
  )
}

export const loggerOptions = { hooks: { streamWrite: redactLogLine } }
