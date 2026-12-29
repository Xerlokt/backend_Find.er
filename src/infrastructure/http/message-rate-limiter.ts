/** Janela deslizante de mensagens por usuário (em memória: vale para uma única instância do servidor). */
export class MessageRateLimiter {
  private readonly hits = new Map<string, number[]>()
  private lastSweep: number

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {
    this.lastSweep = now()
  }

  /** Registra o envio e devolve true, ou devolve false se o usuário estourou o limite. */
  allow(userId: string): boolean {
    const now = this.now()
    this.sweep(now)
    const recent = (this.hits.get(userId) ?? []).filter((at) => now - at < this.windowMs)
    const allowed = recent.length < this.max
    if (allowed) recent.push(now)
    this.hits.set(userId, recent)
    return allowed
  }

  trackedUsers(): number {
    return this.hits.size
  }

  /** No máximo uma vez por janela, descarta usuários sem envios recentes. */
  private sweep(now: number): void {
    if (now - this.lastSweep < this.windowMs) return
    this.lastSweep = now
    for (const [userId, timestamps] of this.hits) {
      const last = timestamps[timestamps.length - 1]
      if (last === undefined || now - last >= this.windowMs) this.hits.delete(userId)
    }
  }
}
