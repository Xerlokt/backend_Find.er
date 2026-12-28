// tests/helpers/neo4j-setup.ts
// Exports setupNeo4j() — called explicitly in beforeAll of recommendation integration tests.
// NOT a Jest setup file — does NOT register global hooks.
import { getNeo4jDriver } from '../../src/infrastructure/database/neo4j'
import { RecommendationRepository } from '../../src/adapters/services/recommendation.repository'

/** Trava de segurança: este helper apaga TODO o grafo, então só roda contra o Neo4j de teste. */
export function assertTestNeo4j(env: Record<string, string | undefined> = process.env): void {
  if (!env.NEO4J_URI_TEST) {
    throw new Error('NEO4J_URI_TEST não definido: recusando apagar o grafo (configure o neo4j_test do docker-compose)')
  }
  if (env.NEO4J_URI !== env.NEO4J_URI_TEST) {
    throw new Error('NEO4J_URI aponta para fora do Neo4j de teste (provável dev): recusando apagar o grafo')
  }
}

export async function setupNeo4j(): Promise<void> {
  assertTestNeo4j()
  const driver = getNeo4jDriver()
  const session = driver.session()
  try {
    await session.run('MATCH (n) DETACH DELETE n')
    const repo = new RecommendationRepository(driver)
    await repo.seedTaxonomy()
  } finally {
    await session.close()
  }
}
