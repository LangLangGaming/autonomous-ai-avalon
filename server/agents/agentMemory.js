function clone(value) {
  return structuredClone(value)
}

export class AgentMemory {
  #entries = []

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
  }
}
