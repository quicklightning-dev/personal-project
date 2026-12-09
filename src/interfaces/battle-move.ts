export interface BattleMove {
  name: string
  power: number
  accuracy: number
  pp: number
  maxPp: number
  type: string
}

export interface EnemyBattler {
  name: string
  level: number
  maxHp: number
  hp: number
  attack: number
  defense: number
  speed: number
  moves: BattleMove[]
}