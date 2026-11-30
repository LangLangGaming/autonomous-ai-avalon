export class ModelRegistry {
  constructor({ providers = {}, models = {}, assignments = {} } = {}) {
    this.providers = new Map()
    this.models = new Map()
    this.assignments = new Map()

    for (const [name, provider] of Object.entries(providers)) {
      this.registerProvider(name, provider)
    }
    for (const [name, configuration] of Object.entries(models)) {
      this.registerModel(name, configuration)
    }
    for (const [agentId, assignment] of Object.entries(assignments)) {
      this.assignAgent(agentId, assignment)
    }
  }

  registerProvider(name, provider) {
    if (typeof name !== 'string' || name.trim().length === 0) {
      throw new TypeError('Provider name must be a non-empty string.')
    }
    if (!provider || typeof provider.generate !== 'function') {
      throw new TypeError(`Provider ${name} must implement generate().`)
    }
    this.providers.set(name, provider)
  }

  registerModel(name, configuration = {}) {
    if (typeof name !== 'string' || name.trim().length === 0) {
      throw new TypeError('Model name must be a non-empty string.')
    }
    if (!configuration || typeof configuration !== 'object') {
      throw new TypeError('Model configuration must be an object.')
    }
    this.models.set(name, structuredClone(configuration))
  }

  assignAgent(agentId, assignment) {
    if (typeof agentId !== 'string' || agentId.trim().length === 0) {
      throw new TypeError('Agent ID must be a non-empty string.')
    }
    if (!assignment || typeof assignment !== 'object') {
      throw new TypeError('Agent assignment must be an object.')
    }
    const providerName = assignment.provider
    const modelName = assignment.model
    if (typeof providerName !== 'string' || !this.providers.has(providerName)) {
      throw new TypeError(`Unknown provider: ${providerName}.`)
    }
    if (typeof modelName !== 'string' || modelName.trim().length === 0) {
      throw new TypeError('Agent assignment requires a model name.')
    }
    if (this.models.has(modelName)) {
      const model = this.models.get(modelName)
      if (model.provider && model.provider !== providerName) {
        throw new TypeError(`Model ${modelName} belongs to provider ${model.provider}.`)
      }
    }

    this.assignments.set(agentId, structuredClone({
      provider: providerName,
      model: modelName,
      generation: assignment.generation ?? {},
      maxTokens: assignment.maxTokens,
      timeoutMs: assignment.timeoutMs,
    }))
  }

  getAssignment(agentId) {
    const assignment = this.assignments.get(agentId)
    return assignment ? structuredClone(assignment) : null
  }

  getProvider(name) {
    return this.providers.get(name) ?? null
  }

  resolve(agentId) {
    const assignment = this.getAssignment(agentId)
    if (!assignment) return null
    const provider = this.getProvider(assignment.provider)
    if (!provider) return null
    return { assignment, provider }
  }

  getStatus() {
    return {
      providers: [...this.providers.keys()],
      models: [...this.models.entries()].map(([name, configuration]) => ({
        name,
        ...structuredClone(configuration),
      })),
      assignments: Object.fromEntries(
        [...this.assignments].map(([agentId, assignment]) => [
          agentId,
          structuredClone(assignment),
        ]),
      ),
    }
  }
}
