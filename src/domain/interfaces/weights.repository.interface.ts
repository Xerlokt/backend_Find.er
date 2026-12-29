import { CandidateWeights } from '../entities/candidate-weights.entity'

export type WeightSet = {
  profession: number
  skills: number
  location: number
  modality: number
  salary: number
}

export type WeightsData = {
  professionWeight: number
  skillsWeight: number
  locationWeight: number
  modalityWeight: number
  salaryWeight: number
  likeCount: number
}

export interface IWeightsRepository {
  /**
   * Lê e grava os pesos do candidato de forma atômica: `compute` recebe o valor atual (null se ainda não há
   * registro) e atualizações concorrentes do mesmo candidato entram em fila.
   */
  updateWeights(
    candidateId: string,
    compute: (current: CandidateWeights | null) => WeightsData,
  ): Promise<CandidateWeights>
  findByCandidateId(candidateId: string): Promise<CandidateWeights | null>
}
