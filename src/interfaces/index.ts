export * from './key-table'
export * from './position'
export * from './movements'
export * from './levels'
export * from './player-facing-positions'
export * from './tile'
export * from './scene-transition'
export * from './stored-background-positions'
export * from './npc-data'
export * from './interaction'
export * from './dialogue-data'
export * from './battle-move'
export * from './trainer-battle-data'
export * from './battle-data'
export * from './sound-file'

export interface BattleMove {
  name: string
  power: number
  accuracy: number
  pp: number
  maxPp: number
  type: string
}