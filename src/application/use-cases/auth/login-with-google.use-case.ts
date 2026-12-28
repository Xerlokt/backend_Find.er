import { randomBytes } from 'crypto'
import { IUserRepository } from '../../../domain/interfaces/user.repository.interface'
import { IRefreshTokenRepository } from '../../../domain/interfaces/refresh-token.repository.interface'
import { ITokenPort } from '../../ports/token.port'
import { IGoogleTokenVerifier } from '../../ports/google-token-verifier.port'
import { DomainError } from '../../errors/domain.error'
import { normalizeEmail } from '../../utils/email'

interface LoginWithGoogleInput {
  idToken: string
  role: 'CANDIDATE' | 'RECRUITER'
}

export class LoginWithGoogleUseCase {
  constructor(
    private readonly userRepo: IUserRepository,
    private readonly refreshTokenRepo: IRefreshTokenRepository,
    private readonly token: ITokenPort,
    private readonly googleVerifier: IGoogleTokenVerifier,
  ) {}

  async execute(input: LoginWithGoogleInput): Promise<{ accessToken: string; refreshToken: string; isNew: boolean }> {
    let googlePayload: { sub: string; email: string; picture?: string }

    try {
      const payload = await this.googleVerifier.verify(input.idToken)
      // Só confia no email se o Google o marcou como verificado; senão dá para vincular conta alheia
      if (!payload.email || payload.email_verified !== true) {
        throw new Error('Google email not verified')
      }
      googlePayload = { sub: payload.sub, email: normalizeEmail(payload.email), picture: payload.picture }
    } catch {
      throw new DomainError('Invalid Google token', 'INVALID_CREDENTIALS', 401)
    }

    const { user, isNew } = await this.userRepo.findOrCreateGoogle({
      googleId: googlePayload.sub,
      email: googlePayload.email,
      avatarUrl: googlePayload.picture,
      role: input.role,
    })

    const accessToken = this.token.signAccess({ id: user.id, email: user.email, role: user.role, emailVerified: !!user.emailVerifiedAt })
    const { raw, hashed } = this.token.generateRefreshToken()
    const familyId = randomBytes(16).toString('hex')
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    await this.refreshTokenRepo.create({ tokenHash: hashed, familyId, userId: user.id, expiresAt })

    return { accessToken, refreshToken: raw, isNew }
  }
}
