export class EventBus {
  #listeners = new Set()

  subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError('Event listener must be a function.')
    }

    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  publish(event) {
    for (const listener of this.#listeners) {
      listener(event)
    }
  }
}
