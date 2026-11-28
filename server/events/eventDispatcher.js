import { log } from '../logger.js'

export class EventDispatcher {
  constructor({ repository, broadcast = () => {} }) {
    if (!repository || typeof repository.appendEvent !== 'function') {
      throw new TypeError('Event dispatcher requires a match repository.')
    }
    if (typeof broadcast !== 'function') {
      throw new TypeError('Event broadcast handler must be a function.')
    }
    this.repository = repository
    this.broadcast = broadcast
  }

  handle(envelope) {
    const { matchId, event, publicState } = envelope ?? {}
    if (typeof matchId !== 'string' || !event || !publicState) {
      throw new TypeError('Event envelope must contain matchId, event, and publicState.')
    }

    this.repository.appendEvent(matchId, event, publicState)
    this.broadcast(matchId, event, publicState)
    log('info', 'game.event.dispatched', {
      matchId,
      eventType: event.type,
      sequence: event.sequence,
    })
  }
}
