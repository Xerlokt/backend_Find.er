import { LoginWithGoogleUseCase } from '../../src/application/use-cases/auth/login-with-google.use-case'
import type { IGoogleTokenVerifier } from '../../src/application/ports/google-token-verifier.port'

const makeDeps = (payload: any) => {
  const userRepo = {
    findOrCreateGoogle: jest.fn().mockResolvedValue({
      user: { id: 'u1', email: 'a@b.com', role: 'CANDIDATE', emailVerifiedAt: new Date() },
      isNew: false,
    }),
  }
  const refreshRepo = { create: jest.fn().mockResolvedValue({}) }
  const token = {
    signAccess: jest.fn().mockReturnValue('access'),
    generateRefreshToken: jest.fn().mockReturnValue({ raw: 'raw', hashed: 'hashed' }),
    verifyAccess: jest.fn(),
  }
  const verifier: IGoogleTokenVerifier = { verify: jest.fn().mockResolvedValue(payload) }
  const uc = new LoginWithGoogleUseCase(userRepo as any, refreshRepo as any, token as any, verifier)
  return { uc, userRepo, refreshRepo, verifier }
}

describe('LoginWithGoogleUseCase', () => {
  it('payload válido (email_verified=true): faz login e emite tokens', async () => {
    const { uc, userRepo, refreshRepo } = makeDeps({ sub: 'g1', email: 'a@b.com', email_verified: true, picture: 'p' })
    const out = await uc.execute({ idToken: 'tok', role: 'CANDIDATE' })
    expect(out).toEqual({ accessToken: 'access', refreshToken: 'raw', isNew: false })
    expect(userRepo.findOrCreateGoogle).toHaveBeenCalledWith({ googleId: 'g1', email: 'a@b.com', avatarUrl: 'p', role: 'CANDIDATE' })
    expect(refreshRepo.create).toHaveBeenCalled()
  })

  it.each([
    ['email_verified=false', { sub: 'g1', email: 'a@b.com', email_verified: false }],
    ['email_verified ausente', { sub: 'g1', email: 'a@b.com' }],
    ['email ausente', { sub: 'g1', email_verified: true }],
  ])('rejeita com 401 quando %s e não toca no repositório', async (_nome, payload) => {
    const { uc, userRepo } = makeDeps(payload)
    await expect(uc.execute({ idToken: 'tok', role: 'CANDIDATE' }))
      .rejects.toMatchObject({ code: 'INVALID_CREDENTIALS', statusCode: 401 })
    expect(userRepo.findOrCreateGoogle).not.toHaveBeenCalled()
  })

  it('rejeita com 401 quando o verificador lança (token inválido)', async () => {
    const { uc, verifier, userRepo } = makeDeps(null)
    ;(verifier.verify as jest.Mock).mockRejectedValue(new Error('bad token'))
    await expect(uc.execute({ idToken: 'tok', role: 'CANDIDATE' }))
      .rejects.toMatchObject({ code: 'INVALID_CREDENTIALS', statusCode: 401 })
    expect(userRepo.findOrCreateGoogle).not.toHaveBeenCalled()
  })
})
