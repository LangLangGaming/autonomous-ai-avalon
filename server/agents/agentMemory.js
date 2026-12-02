function clone(value) {
  return structuredClone(value)
}

export class AgentMemory {
  #entries = []
  #updates = []

  constructor({ agentId, playerId }) {
    if (typeof agentId !== 'string' || agentId.length === 0) {
      throw new TypeError('Agent memory requires a non-empty agent ID.')
    }
    if (typeof playerId !== 'string' || playerId.length === 0) {
      throw new TypeError('Agent memory requires a non-empty player ID.')
    }
    this.agentId = agentId
    this.playerId = playerId
  }

  observe(observation) {
    if (!observation || typeof observation !== 'object') {
      throw new TypeError('An observation object is required.')
    }
    this.#entries.push(clone(observation))
  }

  getEntries() {
    return clone(this.#entries)
  }

  getLatest() {
    return this.#entries.length === 0
      ? null
      : clone(this.#entries.at(-1))
  }

  clear() {
    this.#entries = []
    this.#updates = []
  }

  addMemoryUpdate(update) {
    if (
      !update ||
      typeof update !== 'object' ||
      Array.isArray(update) ||
      Object.keys(update).some(
        (key) => !['content', 'category', 'confidence', 'evidenceRefs'].includes(key),
      )
    ) {
      throw new TypeError(
        'Memory updates may contain only content, category, confidence, and evidenceRefs.',
      )
    }
    const { content, category, confidence, evidenceRefs } = update
    if (typeof content !== 'string' || content.trim().length === 0 || content.length > 4000) {
      throw new TypeError('Memory content must contain 1–4000 characters.')
    }
    if (
      typeof category !== 'string' ||
      category.trim().length === 0 ||
      category.length > 64
    ) {
      throw new TypeError('Memory category must be a non-empty string of at most 64 characters.')
    }
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
      throw new TypeError('Memory confidence must be a number from 0 to 1.')
    }
    if (
      !Array.isArray(evidenceRefs) ||
      evidenceRefs.length > 20 ||
      evidenceRefs.some(
        (reference) =>
          typeof reference !== 'string' ||
          reference.trim().length === 0 ||
          reference.length > 128,
      )
    ) {
      throw new TypeError('Memory evidenceRefs must be an array of up to 20 non-empty strings.')
    }

    const storedUpdate = {
      content: content.trim(),
      metadata: {
        category: category.trim(),
        confidence,
        evidenceRefs: [...evidenceRefs],
      },
      createdAt: new Date().toISOString(),
    }
    this.#updates.push(storedUpdate)
    return clone(storedUpdate)
  }

  getMemoryUpdates() {
    return clone(this.#updates)
  }
}
