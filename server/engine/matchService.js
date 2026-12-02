import { randomUUID } from 'node:crypto'
import { ROLE_DEFINITIONS } from './roles.js'
import { GameEngine } from './gameEngine.js'

export class MatchService {
  #activeMatches = new Map()

  constructor({ repository, eventBus, shuffle } = {}) {
    if (!repository || typeof repository.createMatch !== 'function') {
      throw new TypeError('Match service requires a match repository.')
    }
    if (!eventBus || typeof eventBus.publish !== 'function') {
      throw new TypeError('Match service requires an event bus.')
    }
    this.repository = repository
    this.eventBus = eventBus
    this.shuffle = shuffle
  }

  createMatch(configuration, playerIds, { id = randomUUID() } = {}) {
    if (this.repository.getPublicMatch(id)) {
      throw new Error(`Match ID already exists: ${id}.`)
    }
    const options =
      this.shuffle === undefined ? {} : { shuffle: this.shuffle }
    const engine = new GameEngine(configuration, playerIds, options)
    const players = playerIds.map((playerId) => {
      const { role } = engine.getPlayerPrivateInformation(playerId)
      return {
        playerId,
        role,
        alignment: ROLE_DEFINITIONS[role].alignment,
      }
    })

    this.repository.createMatch({
      id,
      configuration,
      players,
      initialState: engine.getPublicState(),
      initialEvents: engine.getEvents(),
    })

    engine.attachEventBus(this.eventBus, id)
    this.#activeMatches.set(id, engine)
    return this.getPublicMatch(id)
  }

  getPublicMatch(matchId) {
    const active = this.#activeMatches.get(matchId)
    if (active) {
      const stored = this.repository.getPublicMatch(matchId)
      return { ...stored, state: active.getPublicState() }
    }
    return this.repository.getPublicMatch(matchId)
  }

  getActiveEngine(matchId) {
    return this.#activeMatches.get(matchId) ?? null
  }

  listMatches() {
    return this.repository.listMatches()
  }

  deleteMatch(matchId) {
    this.#activeMatches.delete(matchId)
    if (typeof this.repository.deleteMatch === 'function') {
      return this.repository.deleteMatch(matchId)
    }
    throw new Error('Match repository does not support match deletion.')
  }

  clearMatches() {
    this.#activeMatches.clear()
    if (typeof this.repository.clearMatches === 'function') {
      return this.repository.clearMatches()
    }
    throw new Error('Match repository does not support clearing matches.')
  }
}
