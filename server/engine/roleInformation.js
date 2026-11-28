import { ALIGNMENTS, ROLE_DEFINITIONS, ROLES } from './roles.js'

function validateAssignments(assignments) {
  if (!Array.isArray(assignments)) {
    throw new TypeError('Assignments must be an array of { playerId, role } records.')
  }

  const seenPlayerIds = new Set()
  for (const assignment of assignments) {
    if (
      !assignment ||
      typeof assignment.playerId !== 'string' ||
      assignment.playerId.length === 0 ||
      typeof assignment.role !== 'string' ||
      !Object.hasOwn(ROLE_DEFINITIONS, assignment.role)
    ) {
      throw new TypeError('Every assignment must contain a playerId and a supported role.')
    }
    if (seenPlayerIds.has(assignment.playerId)) {
      throw new RangeError(`Duplicate playerId: ${assignment.playerId}`)
    }
    seenPlayerIds.add(assignment.playerId)
  }
}

export function getPrivateRoleInformation(assignments, playerId) {
  validateAssignments(assignments)
  const observer = assignments.find((assignment) => assignment.playerId === playerId)
  if (!observer) {
    throw new RangeError(`No role assignment exists for playerId: ${playerId}`)
  }

  const roleDefinition = ROLE_DEFINITIONS[observer.role]
  const evilPlayers = assignments.filter(
    (assignment) => ROLE_DEFINITIONS[assignment.role].alignment === ALIGNMENTS.EVIL,
  )
  const merlinPlayers = assignments.filter(
    (assignment) => assignment.role === ROLES.MERLIN,
  )
  const percivalCandidates = assignments
    .filter(
      (assignment) =>
        assignment.role === ROLES.MERLIN || assignment.role === ROLES.MORGANA,
    )
    .map((assignment) => assignment.playerId)

  const information = {
    playerId,
    role: observer.role,
    knownEvilPlayers: [],
    possibleMerlinPlayers: [],
    merlinPlayerIds: [],
    merlinPlayerId: null,
  }

  if (observer.role === ROLES.MERLIN) {
    information.knownEvilPlayers = evilPlayers
      .filter(
        (assignment) =>
          assignment.role !== ROLES.MORDRED && assignment.role !== ROLES.OBERON,
      )
      .map((assignment) => assignment.playerId)
  }

  if (observer.role === ROLES.PERCIVAL) {
    information.possibleMerlinPlayers =
      percivalCandidates.length === 1 && merlinPlayers.length === 1
        ? [merlinPlayers[0].playerId]
        : percivalCandidates
  }

  if (roleDefinition.alignment === ALIGNMENTS.EVIL && observer.role !== ROLES.OBERON) {
    information.knownEvilPlayers = evilPlayers
      .filter(
        (assignment) =>
          assignment.playerId !== playerId && assignment.role !== ROLES.OBERON,
      )
      .map((assignment) => assignment.playerId)
    information.merlinPlayerIds = merlinPlayers.map(
      (assignment) => assignment.playerId,
    )
    information.merlinPlayerId =
      merlinPlayers.length === 1 ? merlinPlayers[0].playerId : null
  }

  return information
}
