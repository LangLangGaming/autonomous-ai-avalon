function clone(value) {
  return structuredClone(value)
}

export class ObservationBuilder {
  build({
    publicState,
    privateInformation,
    events = [],
    publicTranscript = [],
    privateMemory = [],
  }) {
    if (!publicState || typeof publicState !== 'object') {
      throw new TypeError('A public state snapshot is required.')
    }
    if (!privateInformation || privateInformation.playerId !== publicState.players?.find(
      (player) => player.id === privateInformation.playerId,
    )?.id) {
      throw new TypeError('Private information must belong to a player in the public state.')
    }
    if (
      !Array.isArray(events) ||
      !Array.isArray(publicTranscript) ||
      !Array.isArray(privateMemory)
    ) {
      throw new TypeError('Events, transcript, and private memory must be arrays.')
    }

    return clone({
      publicState,
      privateInformation,
      events,
      publicTranscript,
      privateMemory,
    })
  }
}
