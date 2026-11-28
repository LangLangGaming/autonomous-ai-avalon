export const ALIGNMENTS = Object.freeze({
  GOOD: 'good',
  EVIL: 'evil',
})

export const ROLES = Object.freeze({
  MERLIN: 'merlin',
  PERCIVAL: 'percival',
  LOYAL_SERVANT: 'loyalServant',
  ASSASSIN: 'assassin',
  MORGANA: 'morgana',
  MORDRED: 'mordred',
  MINION: 'minion',
  OBERON: 'oberon',
})

export const ROLE_DEFINITIONS = Object.freeze({
  [ROLES.MERLIN]: Object.freeze({
    id: ROLES.MERLIN,
    name: 'Merlin',
    alignment: ALIGNMENTS.GOOD,
    unique: true,
    informationBearing: true,
    informationDisrupting: false,
  }),
  [ROLES.PERCIVAL]: Object.freeze({
    id: ROLES.PERCIVAL,
    name: 'Percival',
    alignment: ALIGNMENTS.GOOD,
    unique: true,
    informationBearing: true,
    informationDisrupting: false,
  }),
  [ROLES.LOYAL_SERVANT]: Object.freeze({
    id: ROLES.LOYAL_SERVANT,
    name: 'Loyal Servant of Arthur',
    alignment: ALIGNMENTS.GOOD,
    unique: false,
    informationBearing: false,
    informationDisrupting: false,
  }),
  [ROLES.ASSASSIN]: Object.freeze({
    id: ROLES.ASSASSIN,
    name: 'Assassin',
    alignment: ALIGNMENTS.EVIL,
    unique: true,
    informationBearing: false,
    informationDisrupting: false,
  }),
  [ROLES.MORGANA]: Object.freeze({
    id: ROLES.MORGANA,
    name: 'Morgana',
    alignment: ALIGNMENTS.EVIL,
    unique: true,
    informationBearing: false,
    informationDisrupting: true,
  }),
  [ROLES.MORDRED]: Object.freeze({
    id: ROLES.MORDRED,
    name: 'Mordred',
    alignment: ALIGNMENTS.EVIL,
    unique: true,
    informationBearing: false,
    informationDisrupting: true,
  }),
  [ROLES.MINION]: Object.freeze({
    id: ROLES.MINION,
    name: 'Minion of Mordred',
    alignment: ALIGNMENTS.EVIL,
    unique: false,
    informationBearing: false,
    informationDisrupting: false,
  }),
  [ROLES.OBERON]: Object.freeze({
    id: ROLES.OBERON,
    name: 'Oberon',
    alignment: ALIGNMENTS.EVIL,
    unique: true,
    informationBearing: false,
    informationDisrupting: true,
  }),
})

export const ROLE_IDS = Object.freeze(Object.keys(ROLE_DEFINITIONS))
export const UNIQUE_ROLE_IDS = Object.freeze(
  ROLE_IDS.filter((roleId) => ROLE_DEFINITIONS[roleId].unique),
)

export function getRoleDefinition(roleId) {
  return Object.hasOwn(ROLE_DEFINITIONS, roleId)
    ? ROLE_DEFINITIONS[roleId]
    : undefined
}
