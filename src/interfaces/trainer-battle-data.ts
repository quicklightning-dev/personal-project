import { Task } from '../helpers'
import { BattleMove } from './battle-move'

export interface TrainerBattleData {
  name: string
  sprite: string
  title: string
  openingMessage: string
  level: number
  arena: string
  losingMessage: string
  winningMessage: string
  damageToEnemy: number
  damageToPlayer: number
  onWin: Task | null
  onLoss: Task | null
  enemyMoves?: BattleMove[]
}