const formatters = {
  'game.started': ({ playerCount, goodCount, evilCount }) =>
    `Game started with ${playerCount} players: ${goodCount} Good and ${evilCount} Evil.`,
  'team.proposed': ({ questNumber, leaderId, teamPlayerIds }) =>
    `Quest ${questNumber}: ${leaderId} proposed a team: ${teamPlayerIds.join(', ')}.`,
  'team.vote_resolved': ({
    questNumber,
    votes,
    approveCount,
    rejectCount,
    approved,
  }) => {
    const voteText = votes
      .map(({ playerId, approve }) => `${playerId} ${approve ? 'approved' : 'rejected'}`)
      .join('; ')
    return `Quest ${questNumber} team ${approved ? 'approved' : 'rejected'} (${approveCount} approve, ${rejectCount} reject). Votes: ${voteText}.`
  },
  'quest.started': ({ questNumber, teamPlayerIds }) =>
    `Quest ${questNumber} started with team: ${teamPlayerIds.join(', ')}.`,
  'quest.resolved': ({ questNumber, failCount, failThreshold, outcome }) =>
    `Quest ${questNumber} ${outcome === 'good' ? 'succeeded' : 'failed'} with ${failCount} Fail submission(s); ${failThreshold} required to fail.`,
  'quest.next': ({ questNumber, leaderId }) =>
    `Quest ${questNumber} begins. Leader: ${leaderId}.`,
  'assassination.started': () =>
    'Three quests succeeded. The Assassin must choose a target.',
  'assassination.resolved': ({ targetId, succeeded, winner }) =>
    `Assassination targeted ${targetId} and ${succeeded ? 'identified Merlin' : 'missed Merlin'}; ${winner} wins.`,
  'game.ended': ({ winner, reason, scores }) =>
    `Game ended: ${winner} wins (${reason}). Score: Good ${scores.good}, Evil ${scores.evil}.`,
}

export function formatPublicEvent(event) {
  if (!event || typeof event.type !== 'string' || !event.payload) {
    throw new TypeError('A game event with a type and payload is required.')
  }
  const formatter = formatters[event.type]
  if (!formatter) {
    throw new RangeError(`No public transcript formatter for event type "${event.type}".`)
  }
  return formatter(event.payload)
}
