// Segredo da aplicação injetado pela composição (app.ts). A camada application não lê process.env.
let appSecret: string | undefined

export function configureAppSecret(secret: string | undefined): void {
  if (!secret) throw new Error('JWT_SECRET environment variable is required')
  appSecret = secret
}

export function getAppSecret(): string {
  if (!appSecret) throw new Error('App secret not configured: call configureAppSecret() at composition')
  return appSecret
}
