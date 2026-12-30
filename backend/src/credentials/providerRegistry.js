export const CredentialAuthType = Object.freeze({
  BEARER: 'bearer',
  BASIC: 'basic',
  API_KEY_HEADER: 'api-key-header',
  API_KEY_QUERY: 'api-key-query',
})

const authTypes = Object.values(CredentialAuthType)

const providers = Object.freeze({
  'custom-api': Object.freeze({
    id: 'custom-api',
    displayName: 'Custom API',
    supportedAuthTypes: authTypes,
    oauth: Object.freeze({ supported: false }),
  }),
  'bearer-token': Object.freeze({
    id: 'bearer-token',
    displayName: 'Bearer Token',
    supportedAuthTypes: [CredentialAuthType.BEARER],
    oauth: Object.freeze({ supported: false }),
  }),
  'basic-auth': Object.freeze({
    id: 'basic-auth',
    displayName: 'Basic Auth',
    supportedAuthTypes: [CredentialAuthType.BASIC],
    oauth: Object.freeze({ supported: false }),
  }),
  'api-key': Object.freeze({
    id: 'api-key',
    displayName: 'API Key',
    supportedAuthTypes: [
      CredentialAuthType.API_KEY_HEADER,
      CredentialAuthType.API_KEY_QUERY,
    ],
    oauth: Object.freeze({ supported: false }),
  }),
})

export function getCredentialProvider(providerId) {
  return providers[providerId] || null
}

export function listCredentialProviders() {
  return Object.values(providers).map((provider) => ({
    id: provider.id,
    displayName: provider.displayName,
    supportedAuthTypes: [...provider.supportedAuthTypes],
    oauth: { ...provider.oauth },
  }))
}

export function validateProviderSecret(providerId, secret) {
  const provider = getCredentialProvider(providerId)
  if (!provider) {
    throw new Error('Unsupported credential provider.')
  }
  if (typeof secret !== 'string' ||
    !secret.trim() ||
    secret.length > 8192 ||
    /[\r\n\u0000]/.test(secret)) {
    throw new Error('Credential secret must be a non-empty valid string.')
  }
  if (providerId === 'basic-auth') {
    const separator = secret.indexOf(':')
    if (separator <= 0 || separator === secret.length - 1) {
      throw new Error('Basic Auth credentials must use username:password format.')
    }
  }
  if (providerId === 'bearer-token' &&
    !/^[A-Za-z0-9\-._~+/]+=*$/.test(secret)) {
    throw new Error('Bearer token contains unsupported characters.')
  }
  return secret
}
