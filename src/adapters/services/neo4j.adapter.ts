import { Driver } from 'neo4j-driver'
import {
  IRecommendationRepository,
  FitScoreInput,
  FitScoreJobInput,
} from '../../domain/interfaces/recommendation.repository.interface'
import { WeightSet } from '../../domain/interfaces/weights.repository.interface'
import { RecommendationRepository } from './recommendation.repository'

export class Neo4jAdapter implements IRecommendationRepository {
  private readonly inner: RecommendationRepository

  constructor(driver: Driver) {
    this.inner = new RecommendationRepository(driver)
  }

  async computeFitScore(candidate: FitScoreInput, job: FitScoreJobInput, weights?: WeightSet): Promise<number> {
    return this.inner.computeFitScore(candidate, job, weights)
  }

  async seedTaxonomy(): Promise<void> {
    return this.inner.seedTaxonomy()
  }
}
