export class UsageTracker {
  constructor() {
    this.byAgent = new Map()
  }

  recordUsage(agentId, usage = {}) {
    const entry = this.#get(agentId)
    entry.calls += 1
    entry.promptTokens += Number.isFinite(usage.promptTokens) ? usage.promptTokens : 0
    entry.completionTokens += Number.isFinite(usage.completionTokens)
      ? usage.completionTokens
      : 0
    entry.totalTokens += Number.isFinite(usage.totalTokens)
      ? usage.totalTokens
      : (Number.isFinite(usage.promptTokens) ? usage.promptTokens : 0) +
        (Number.isFinite(usage.completionTokens) ? usage.completionTokens : 0)
    entry.durationMs += Number.isFinite(usage.durationMs) ? usage.durationMs : 0
  }

  recordFailure(agentId, error) {
    const entry = this.#get(agentId)
    entry.failures += 1
    entry.lastError = {
      code: error?.code ?? 'PROVIDER_ERROR',
      message: error?.message ?? 'The model provider failed.',
      timestamp: new Date().toISOString(),
    }
  }

  recordSubstitution(agentId, fromProvider, toProvider) {
    const entry = this.#get(agentId)
    entry.substitutions.push({
      fromProvider,
      toProvider,
      timestamp: new Date().toISOString(),
    })
  }

  getAgentStatus(agentId) {
    const entry = this.byAgent.get(agentId)
    return entry
      ? structuredClone(entry)
      : {
          calls: 0,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          durationMs: 0,
          failures: 0,
          substitutions: [],
          lastError: null,
        }
  }

  getStatus() {
    return {
      byAgent: Object.fromEntries(
        [...this.byAgent].map(([agentId, entry]) => [
          agentId,
          structuredClone(entry),
        ]),
      ),
    }
  }

  #get(agentId) {
    if (!this.byAgent.has(agentId)) {
      this.byAgent.set(agentId, {
        calls: 0,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        durationMs: 0,
        failures: 0,
        substitutions: [],
        lastError: null,
      })
    }
    return this.byAgent.get(agentId)
  }
}
