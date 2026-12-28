import { OAuth2Client } from 'google-auth-library'
import { GoogleTokenPayload, IGoogleTokenVerifier } from '../../application/ports/google-token-verifier.port'

export class GoogleTokenVerifierAdapter implements IGoogleTokenVerifier {
  private readonly client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID)

  async verify(idToken: string): Promise<GoogleTokenPayload> {
    const ticket = await this.client.verifyIdToken({ idToken, audience: process.env.GOOGLE_CLIENT_ID })
    const payload = ticket.getPayload()
    if (!payload) throw new Error('Empty Google payload')
    return {
      sub: payload.sub,
      email: payload.email,
      email_verified: payload.email_verified,
      picture: payload.picture,
    }
  }
}
