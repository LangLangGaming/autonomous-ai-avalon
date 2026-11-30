export class ProviderError extends Error {
  constructor(code, message, options = {}) {
    super(message, options)
    this.name = 'ProviderError'
    this.code = code
  }
}

export class ModelProvider {
  async generate(_messages, _tools = [], _options = {}) {
    throw new ProviderError(
      'PROVIDER_NOT_IMPLEMENTED',
      'This model provider does not implement generate().',
    )
  }

  async healthCheck() {
    return { status: 'unknown' }
  }
}
