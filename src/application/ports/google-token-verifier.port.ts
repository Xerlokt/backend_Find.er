export interface GoogleTokenPayload {
  sub: string
  email?: string
  email_verified?: boolean
  picture?: string
}

/** Porta para validar o idToken do Google (assinatura + audience). Lança se o token for inválido. */
export interface IGoogleTokenVerifier {
  verify(idToken: string): Promise<GoogleTokenPayload>
}
