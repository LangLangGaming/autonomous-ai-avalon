import { GAME_PHASES, QUEST_ACTIONS } from '../engine/rules.js'

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  for (const item of Object.values(value)) deepFreeze(item)
  return Object.freeze(value)
}

export class ToolExecutionError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'ToolExecutionError'
    this.code = code
  }
}

export class ToolRegistry {
  #definitions
  #executionsByAgent = new Map()
  #executionCount = 0

  constructor({ engine, agents, maxExecutionsPerAgent = 100, maxExecutions = 1000 } = {}) {
    if (!engine) throw new TypeError('The tool registry requires a game engine.')
    if (!Array.isArray(agents) || agents.length === 0) {
      throw new TypeError('The tool registry requires at least one agent.')
    }
    if (!Number.isInteger(maxExecutionsPerAgent) || maxExecutionsPerAgent < 1) {
      throw new RangeError('maxExecutionsPerAgent must be a positive integer.')
    }
    if (!Number.isInteger(maxExecutions) || maxExecutions < 1) {
      throw new RangeError('maxExecutions must be a positive integer.')
    }

    this.engine = engine
    this.agents = new Map(agents.map((agent) => [agent.agentId, agent]))
    this.maxExecutionsPerAgent = maxExecutionsPerAgent
    this.maxExecutions = maxExecutions
    this.#definitions = deepFreeze([
      {
        name: 'proposeTeam',
        description: 'Propose the quest team as the current leader.',
        inputSchema: { teamPlayerIds: 'string array' },
      },
      {
        name: 'submitVote',
        description: 'Approve or reject the proposed quest team.',
        inputSchema: { approve: 'boolean' },
      },
      {
        name: 'submitQuestAction',
        description: 'Submit Success or Fail for the current quest.',
        inputSchema: { action: 'success | fail' },
      },
      {
        name: 'submitAssassination',
        description: 'Submit the Assassin target after three successful quests.',
        inputSchema: { targetId: 'string' },
      },
      {
        name: 'updateMemory',
        description:
          'Save a private natural-language note for this agent with separate category, confidence, and evidence references.',
        inputSchema: {
          content: 'natural-language string',
          category: 'short string category',
          confidence: 'number from 0 to 1',
          evidenceRefs: 'string array of public evidence references',
        },
      },
    ])
  }

  getDefinitions() {
    return structuredClone(this.#definitions)
  }

  execute(agentId, toolCall) {
    const agent = this.agents.get(agentId)
    if (!agent) {
      throw new ToolExecutionError('UNKNOWN_AGENT', `Unknown agent ID: ${agentId}.`)
    }
    if (!toolCall || typeof toolCall !== 'object' || typeof toolCall.name !== 'string') {
      throw new ToolExecutionError('INVALID_TOOL_CALL', 'A named tool call is required.')
    }

    const agentCount = this.#executionsByAgent.get(agentId) ?? 0
    if (agentCount >= this.maxExecutionsPerAgent) {
      throw new ToolExecutionError(
        'AGENT_TOOL_LIMIT',
        `Agent ${agentId} reached its tool execution limit.`,
      )
    }
    if (this.#executionCount >= this.maxExecutions) {
      throw new ToolExecutionError(
        'MATCH_TOOL_LIMIT',
        'The match reached its tool execution limit.',
      )
    }

    const state = this.engine.getPublicState()
    let result
    switch (toolCall.name) {
      case 'proposeTeam': {
        if (state.phase !== GAME_PHASES.TEAM_PROPOSAL) {
          throw new ToolExecutionError('INVALID_TOOL_PHASE', 'Team proposal is not available.')
        }
        if (!Array.isArray(toolCall.arguments?.teamPlayerIds)) {
          throw new ToolExecutionError('INVALID_TOOL_ARGUMENT', 'teamPlayerIds must be an array.')
        }
        result = this.engine.proposeTeam(agent.playerId, toolCall.arguments.teamPlayerIds)
        break
      }
      case 'submitVote':
        if (state.phase !== GAME_PHASES.TEAM_VOTING) {
          throw new ToolExecutionError('INVALID_TOOL_PHASE', 'Voting is not available.')
        }
        if (typeof toolCall.arguments?.approve !== 'boolean') {
          throw new ToolExecutionError('INVALID_TOOL_ARGUMENT', 'approve must be boolean.')
        }
        result = this.engine.submitVote(agent.playerId, toolCall.arguments.approve)
        break
      case 'submitQuestAction':
        if (state.phase !== GAME_PHASES.QUEST_ACTIONS) {
          throw new ToolExecutionError('INVALID_TOOL_PHASE', 'Quest actions are not available.')
        }
        if (
          toolCall.arguments?.action !== QUEST_ACTIONS.SUCCESS &&
          toolCall.arguments?.action !== QUEST_ACTIONS.FAIL
        ) {
          throw new ToolExecutionError(
            'INVALID_TOOL_ARGUMENT',
            'action must be success or fail.',
          )
        }
        result = this.engine.submitQuestAction(agent.playerId, toolCall.arguments.action)
        break
      case 'submitAssassination':
        if (state.phase !== GAME_PHASES.ASSASSINATION) {
          throw new ToolExecutionError(
            'INVALID_TOOL_PHASE',
            'Assassination is not available.',
          )
        }
        if (typeof toolCall.arguments?.targetId !== 'string') {
          throw new ToolExecutionError('INVALID_TOOL_ARGUMENT', 'targetId must be a string.')
        }
        result = this.engine.submitAssassination(
          agent.playerId,
          toolCall.arguments.targetId,
        )
        break
      case 'updateMemory': {
        const args = toolCall.arguments
        const allowedKeys = new Set([
          'content',
          'category',
          'confidence',
          'evidenceRefs',
        ])
        if (
          !args ||
          typeof args !== 'object' ||
          Array.isArray(args) ||
          Object.keys(args).some((key) => !allowedKeys.has(key))
        ) {
          throw new ToolExecutionError(
            'INVALID_TOOL_ARGUMENT',
            'Memory updates must contain only content, category, confidence, and evidenceRefs.',
          )
        }
        try {
          result = agent.memory.addMemoryUpdate(args)
        } catch (error) {
          throw new ToolExecutionError('INVALID_TOOL_ARGUMENT', error.message)
        }
        break
      }
      default:
        throw new ToolExecutionError(
          'UNKNOWN_TOOL',
          `Unknown agent tool: ${toolCall.name}.`,
        )
    }

    this.#executionsByAgent.set(agentId, agentCount + 1)
    this.#executionCount += 1
    return result
  }

  getStats() {
    return {
      executionCount: this.#executionCount,
      byAgent: Object.fromEntries(this.#executionsByAgent),
      maxExecutionsPerAgent: this.maxExecutionsPerAgent,
      maxExecutions: this.maxExecutions,
    }
  }
}
