import { ModelProvider, ProviderError } from './providerInterface.js'

export class OllamaProvider extends ModelProvider {
  constructor({
    baseUrl = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
    timeoutMs = Number(process.env.OLLAMA_TIMEOUT_MS || 30000),
    fetchImpl = globalThis.fetch,
  } = {}) {
    super()
    if (typeof baseUrl !== 'string' || baseUrl.trim().length === 0) {
      throw new TypeError('Ollama baseUrl must be a non-empty string.')
    }
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1) {
      throw new RangeError('Ollama timeoutMs must be a positive integer.')
    }
    if (typeof fetchImpl !== 'function') {
      throw new TypeError('Ollama provider requires a fetch implementation.')
    }
    this.baseUrl = baseUrl.replace(/\/+$/, '')
    this.timeoutMs = timeoutMs
    this.fetchImpl = fetchImpl
  }

  async healthCheck() {
    const response = await this.#request('/api/tags', {
      method: 'GET',
    })
    const data = await response.json()
    return {
      status: 'ok',
      baseUrl: this.baseUrl,
      models: data.models ?? [],
    }
  }

  async generate(messages, tools = [], options = {}) {
    if (!Array.isArray(messages) || messages.length === 0) {
      throw new TypeError('Ollama messages must be a non-empty array.')
    }
    if (!Array.isArray(tools)) {
      throw new TypeError('Ollama tools must be an array.')
    }

    const model = options.model
    if (typeof model !== 'string' || model.trim().length === 0) {
      throw new ProviderError('MODEL_REQUIRED', 'A model identifier is required.')
    }

    const body = {
      model,
      messages,
      stream: false,
      options: options.generation ?? {},
    }
    if (tools.length > 0) body.tools = tools.map((tool) => ({
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: {
          type: 'object',
          properties: Object.fromEntries(
            Object.entries(tool.inputSchema).map(([name, type]) => [
              name,
              { type: this.#schemaType(type), description: String(type) },
            ]),
          ),
        },
      },
    }))

    const response = await this.#request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await response.json()
    const message = data.message ?? {}
    const toolCalls = (message.tool_calls ?? []).map((toolCall) => ({
      name: toolCall.function?.name,
      arguments: toolCall.function?.arguments ?? {},
    }))

    return {
      content: typeof message.content === 'string' ? message.content : '',
      toolCalls,
      usage: {
        promptTokens: data.prompt_eval_count ?? 0,
        completionTokens: data.eval_count ?? 0,
        totalTokens:
          (data.prompt_eval_count ?? 0) + (data.eval_count ?? 0),
        durationMs: data.total_duration
          ? Math.round(data.total_duration / 1_000_000)
          : 0,
      },
      raw: data,
    }
  }

  async #request(path, init) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        ...init,
        signal: controller.signal,
      })
      if (!response.ok) {
        const text = await response.text()
        throw new ProviderError(
          'OLLAMA_HTTP_ERROR',
          `Ollama request failed (${response.status}): ${text || response.statusText}`,
        )
      }
      return response
    } catch (error) {
      if (error instanceof ProviderError) throw error
      if (error?.name === 'AbortError') {
        throw new ProviderError(
          'OLLAMA_TIMEOUT',
          `Ollama request timed out after ${this.timeoutMs}ms.`,
        )
      }
      throw new ProviderError(
        'OLLAMA_UNAVAILABLE',
        `Ollama is unavailable at ${this.baseUrl}.`,
        { cause: error },
      )
    } finally {
      clearTimeout(timer)
    }
  }

  #schemaType(type) {
    const description = String(type)
    if (description.includes('boolean')) return 'boolean'
    if (description.includes('array')) return 'array'
    if (description.includes('string')) return 'string'
    return 'string'
  }
}
