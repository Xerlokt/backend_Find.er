import { Neo4jAdapter } from '../../src/adapters/services/neo4j.adapter'
import { RecommendationRepository } from '../../src/adapters/services/recommendation.repository'

jest.mock('../../src/adapters/services/recommendation.repository')

const candidate = {
  id: 'c1', professionId: 'p1', skillIds: ['s1'], lat: null, lng: null,
  preferredModalities: [], salaryExpectation: null, searchRadiusKm: 50,
}
const job = {
  id: 'j1', professionId: 'p1', requiredSkillIds: ['s1'], lat: null, lng: null,
  modality: 'REMOTE', salaryMin: null, salaryMax: null,
}

describe('Neo4jAdapter.computeFitScore', () => {
  const computeFitScore = jest.fn()

  beforeEach(() => {
    computeFitScore.mockReset().mockResolvedValue(0.42)
    ;(RecommendationRepository as jest.Mock).mockImplementation(() => ({ computeFitScore, seedTaxonomy: jest.fn() }))
  })

  it('repassa os pesos personalizados (weights) ao RecommendationRepository', async () => {
    const weights = { skills: 0.5, location: 0.2, salary: 0.1, modality: 0.1, disc: 0.1 } as any
    const adapter = new Neo4jAdapter({} as any)

    const score = await adapter.computeFitScore(candidate, job, weights)

    expect(computeFitScore).toHaveBeenCalledWith(candidate, job, weights)
    expect(score).toBe(0.42)
  })

  it('sem weights, repassa undefined (usa os pesos padrão)', async () => {
    const adapter = new Neo4jAdapter({} as any)
    await adapter.computeFitScore(candidate, job)
    expect(computeFitScore).toHaveBeenCalledWith(candidate, job, undefined)
  })
})
