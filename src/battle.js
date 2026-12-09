import { Delay, Task, TaskQueue } from '../../helpers'
import { Observer } from '../'
import { battleData, defaultMoves } from '../../data'
import { BattleMove, Levels, TrainerBattleData } from '../../interfaces'
import { PixiBattleComponents } from '../../render/pixi-battle'

type LevelBattleMap = (typeof battleData)[keyof typeof battleData]
type BattleMenuAction = 'FIGHT' | 'PKMN' | 'ITEM' | 'RUN'

export interface BattlerPokemon {
  name: string
  health: number
  maxHealth: number
  stat_speed: number
  amountOfAttacks: number
  moves: BattleMove[]
  getAttack(attackNumber: number): BattleMove
  attack(attackNumber: number, target: BattlerPokemon): number
}

function createDefaultBattler(name: string, speed: number, health = 100): BattlerPokemon {
  const moves = defaultMoves.map((move) => ({ ...move }))
  return {
    name,
    health,
    maxHealth: health,
    stat_speed: speed,
    amountOfAttacks: moves.length,
    moves,
    getAttack(attackNumber: number): BattleMove {
      const index = Math.max(0, Math.min(moves.length - 1, attackNumber - 1))
      return moves[index]
    },
    attack(attackNumber: number, target: BattlerPokemon): number {
      const move = this.getAttack(attackNumber)
      if (move.pp <= 0 || Math.random() * 100 > move.accuracy) {
        return 0
      }
      move.pp -= 1
      const variance = 0.85 + Math.random() * 0.15
      const raw = (move.power * 0.4 * variance) - (target === this ? 0 : 0)
      return Math.max(1, Math.round(raw))
    }
  }
}

export class Battle extends Observer {
  private _taskQueue: TaskQueue
  private _currentLevel: keyof Levels
  private _battleData: typeof battleData
  private _currentLevelData: LevelBattleMap[keyof LevelBattleMap] | null = null
  private _selectedTrainer: TrainerBattleData | null = null
  private _battleComponents: PixiBattleComponents

  private _pokemon1: BattlerPokemon
  private _pokemon2: BattlerPokemon
  private _action: BattleMenuAction = 'FIGHT'
  private _hasChosenAction = false
  private _hasChosenAttack = false
  private _fleeing = false
  private _enteringBattle = true
  private _pokemon1AttackNumber = 1
  private _pokemon2AttackNumber = 1
  private _firstAttacker: 1 | 2 = 1

  private _faintMessage = false
  private _faintMessageConfirmed = false
  private _pokemon1AttackMessage = false
  private _pokemon2AttackMessage = false

  private _inputDelay = 200
  private _lastInput = new Date()
  private _messageDelay = 1000
  private _lastMessage = new Date(Date.now() - this._messageDelay)
  private _isBusy = false

  constructor(taskQueue: TaskQueue, currentLevel: keyof Levels, components: PixiBattleComponents) {
    super()
    this._acceptedTasks = new Set(['scene-transition-start', 'battle-start', 'battle-end', 'battle'])
    this._currentLevel = currentLevel
    this._taskQueue = taskQueue
    this._battleData = battleData
    this._currentLevelData = this._battleData[currentLevel as keyof typeof battleData]
    this._battleComponents = components
    this._pokemon1 = createDefaultBattler('Player', 50, 100)
    this._pokemon2 = createDefaultBattler('Opponent', 45, 100)
  }

  handleUpdate({ name, action }: Task): void {
    switch (name) {
      case 'battle-start':
        void this.handleBattleStart(action)
        break
      case 'battle-end':
        void this.handleBattleEnd(Boolean(action))
        break
      case 'scene-transition-start':
        this.handleSceneTransitionStart(action)
        break
      case 'battle':
        void this.handleBattle(action)
        break
    }
  }

  recentlyReceivedInput(): boolean {
    return Date.now() - this._lastInput.getTime() < this._inputDelay
  }

  recentlyReceivedMessage(): boolean {
    return Date.now() - this._lastMessage.getTime() < this._messageDelay
  }

  hasWon(): boolean {
    return this._pokemon2.health <= 0 || this._battleComponents.enemyHP.isDead
  }

  hasLost(): boolean {
    return this._pokemon1.health <= 0 || this._battleComponents.playerHP.isDead
  }

  back(): void {
    if (this._hasChosenAction && this._action === 'RUN') {
      void this.select()
    } else if (this._hasChosenAction) {
      this._hasChosenAction = false
      this.refreshMenuDisplay()
    }
  }

  selectLeft(): void {
    if (this._hasChosenAction || this._enteringBattle) return
    if (this._action === 'PKMN') this._action = 'FIGHT'
    if (this._action === 'RUN') this._action = 'ITEM'
    this.refreshMenuDisplay()
  }

  selectRight(): void {
    if (this._hasChosenAction || this._enteringBattle) return
    if (this._action === 'FIGHT') this._action = 'PKMN'
    if (this._action === 'ITEM') this._action = 'RUN'
    this.refreshMenuDisplay()
  }

  selectUp(): void {
    if (this._enteringBattle) return
    if (!this._hasChosenAction) {
      if (this._action === 'ITEM') this._action = 'FIGHT'
      if (this._action === 'RUN') this._action = 'PKMN'
      this.refreshMenuDisplay()
    } else if (this._action === 'FIGHT') {
      if (1 < this._pokemon1AttackNumber) {
        this._pokemon1AttackNumber--
      } else {
        this._pokemon1AttackNumber = this._pokemon1.amountOfAttacks
      }
      this._battleComponents.playerUI.selectPreviousMove()
      this.updateSelectedMovePrompt()
    }
  }

  selectDown(): void {
    if (this._enteringBattle) return
    if (!this._hasChosenAction) {
      if (this._action === 'FIGHT') this._action = 'ITEM'
      if (this._action === 'PKMN') this._action = 'RUN'
      this.refreshMenuDisplay()
    } else if (this._action === 'FIGHT') {
      if (this._pokemon1AttackNumber < this._pokemon1.amountOfAttacks) {
        this._pokemon1AttackNumber++
      } else {
        this._pokemon1AttackNumber = 1
      }
      this._battleComponents.playerUI.selectNextMove()
      this.updateSelectedMovePrompt()
    }
  }

  async select(): Promise<void> {
    this._lastInput = new Date()

    if (this._enteringBattle) {
      this._enteringBattle = false
      this._hasChosenAction = false
      this._action = 'FIGHT'
      this.refreshMenuDisplay()
      await this._battleComponents.enemyUI.writeText('What will you do?')
      this._battleComponents.playerUI.show()
      return
    }

    if (this._faintMessage) {
      this._faintMessage = false
      this._faintMessageConfirmed = true
      await this.finishBattle(this.hasLost())
      return
    }

    if (this._hasChosenAction && this._action === 'FIGHT') {
      this._pokemon1AttackNumber = this._battleComponents.playerUI.selectedMove + 1
      this._hasChosenAttack = true
      this._hasChosenAction = false
      await this.resolveTurn()
      return
    }

    if (!this._hasChosenAction && this._action === 'FIGHT') {
      this._hasChosenAction = true
      this.refreshMoveList()
      this.updateSelectedMovePrompt()
      this._battleComponents.playerUI.show()
      return
    }

    if (!this._hasChosenAction && (this._action === 'RUN' || this._action === 'PKMN' || this._action === 'ITEM')) {
      if (this._action === 'RUN') {
        this._hasChosenAction = true
        await this._battleComponents.enemyUI.writeText('Got away safely!')
        this._fleeing = true
        this._taskQueue.addTask(new Task('battle-end', false))
      } else {
        await this._battleComponents.enemyUI.writeText(`${this._action} is not available right now.`)
      }
    }
  }

  private refreshMenuDisplay(): void {
    const actions: BattleMenuAction[] = ['FIGHT', 'PKMN', 'ITEM', 'RUN']
    this._battleComponents.playerUI.setMoves(actions)
  }

  private refreshMoveList(): void {
    const labels = this._pokemon1.moves.map(
      (move) => `${move.name.toUpperCase()} (${move.pp}/${move.maxPp})`
    )
    this._battleComponents.playerUI.setMoves(labels)
  }

  private updateSelectedMovePrompt(): void {
    const move = this._pokemon1.getAttack(this._pokemon1AttackNumber)
    void this._battleComponents.enemyUI.writeText(
      `TYPE/${move.type.toUpperCase()}  PP ${move.pp}/${move.maxPp}`
    )
  }

  private async resolveTurn(): Promise<void> {
    if (this._isBusy || !this._hasChosenAttack) return
    this._isBusy = true
    this._hasChosenAttack = false
    this._taskQueue.addTask(new Task('disable-input'))

    const { playerUI, enemyUI, playerHP, enemyHP, playerFighter, enemyFighter } = this._battleComponents

    this._pokemon2AttackNumber = Math.floor(Math.random() * this._pokemon2.amountOfAttacks) + 1
    const pokemon1Damage = this._pokemon1.attack(this._pokemon1AttackNumber, this._pokemon2)
    const pokemon2Damage = this._pokemon2.attack(this._pokemon2AttackNumber, this._pokemon1)

    this._lastMessage = new Date()
    this._firstAttacker = this._pokemon2.stat_speed <= this._pokemon1.stat_speed ? 1 : 2

    const applyFirstAttack = async (): Promise<void> => {
      if (this._firstAttacker === 1) {
        this._pokemon1AttackMessage = true
        const move = this._pokemon1.getAttack(this._pokemon1AttackNumber)
        await enemyUI.writeText(`${this._pokemon1.name} used ${move.name}!`)
        if (pokemon1Damage > 0) {
          this._pokemon2.health = Math.max(0, this._pokemon2.health - pokemon1Damage)
          enemyHP.setDamageCounter(this._selectedTrainer?.damageToEnemy ?? pokemon1Damage * 4)
          enemyHP.damage()
          this._taskQueue.addTask(new Task('battle-damage'))
          await enemyFighter.damage()
        } else {
          await enemyUI.writeText(`${move.name} missed!`)
        }
        this._pokemon1AttackMessage = false
      } else {
        this._pokemon2AttackMessage = true
        const move = this._pokemon2.getAttack(this._pokemon2AttackNumber)
        await enemyUI.writeText(`Enemy ${this._pokemon2.name} used ${move.name}!`)
        if (pokemon2Damage > 0) {
          this._pokemon1.health = Math.max(0, this._pokemon1.health - pokemon2Damage)
          playerHP.setDamageCounter(this._selectedTrainer?.damageToPlayer ?? pokemon2Damage * 4)
          playerHP.damage()
          this._taskQueue.addTask(new Task('battle-damage'))
          await playerFighter.damage()
        } else {
          await enemyUI.writeText(`${move.name} missed!`)
        }
        this._pokemon2AttackMessage = false
      }
    }

    const applySecondAttack = async (): Promise<void> => {
      if (this._firstAttacker === 1) {
        this._pokemon2AttackMessage = true
        const move = this._pokemon2.getAttack(this._pokemon2AttackNumber)
        await enemyUI.writeText(`Enemy ${this._pokemon2.name} used ${move.name}!`)
        if (pokemon2Damage > 0) {
          this._pokemon1.health = Math.max(0, this._pokemon1.health - pokemon2Damage)
          playerHP.setDamageCounter(this._selectedTrainer?.damageToPlayer ?? pokemon2Damage * 4)
          playerHP.damage()
          this._taskQueue.addTask(new Task('battle-damage'))
          await playerFighter.damage()
        } else {
          await enemyUI.writeText(`${move.name} missed!`)
        }
        this._pokemon2AttackMessage = false
      } else {
        this._pokemon1AttackMessage = true
        const move = this._pokemon1.getAttack(this._pokemon1AttackNumber)
        await enemyUI.writeText(`${this._pokemon1.name} used ${move.name}!`)
        if (pokemon1Damage > 0) {
          this._pokemon2.health = Math.max(0, this._pokemon2.health - pokemon1Damage)
          enemyHP.setDamageCounter(this._selectedTrainer?.damageToEnemy ?? pokemon1Damage * 4)
          enemyHP.damage()
          this._taskQueue.addTask(new Task('battle-damage'))
          await enemyFighter.damage()
        } else {
          await enemyUI.writeText(`${move.name} missed!`)
        }
        this._pokemon1AttackMessage = false
      }
    }

    await applyFirstAttack()
    await Delay.delay(400)

    if (!this.hasWon() && !this.hasLost()) {
      await applySecondAttack()
      await Delay.delay(400)
    }

    if (this.hasWon() || this.hasLost()) {
      this._faintMessage = true
      const faintText = this.hasWon()
        ? `Enemy ${this._pokemon2.name} fainted!`
        : `${this._pokemon1.name} fainted!`
      await enemyUI.writeText(faintText)
      await Delay.delay(500)
      await this.finishBattle(this.hasLost())
      return
    }

    if (playerHP.isLow || enemyHP.isLow) {
      this._taskQueue.addTask(new Task('battle-health-low'))
    }

    playerUI.resetSelection()
    this._action = 'FIGHT'
    this._hasChosenAction = false
    this.refreshMenuDisplay()
    await enemyUI.writeText('What will you do?')
    playerUI.show()
    this._isBusy = false
    this._taskQueue.addTask(new Task('enable-input'))
  }

  async handleBattleEnd(wasLoss: boolean): Promise<void> {
    await Delay.delay(500)
    const componentsMap = this._battleComponents as unknown as Record<string, { hide(): void }>
    for (const key in componentsMap) {
      componentsMap[key].hide()
    }

    await Delay.delay(500)
    const { playerUI, enemyUI, playerHP, enemyHP } = this._battleComponents
    playerUI.resetSelection()
    enemyUI.reset()
    playerHP.reset()
    enemyHP.reset()
    this._selectedTrainer = null
    this._fleeing = false
    this._faintMessage = false
    this._faintMessageConfirmed = false
    this._isBusy = false

    this._taskQueue.addTask(new Task('npc-interaction-end'))
    this._taskQueue.addTask(new Task('enable-input'))
    if (!wasLoss) {
      this._taskQueue.addTask(new Task('simulate-input', ' '))
    }
  }

  async handleBattle(action: unknown): Promise<void> {
    if (this.recentlyReceivedInput() || this.recentlyReceivedMessage()) return

    if (typeof action === 'string') {
      switch (action) {
        case 'selectNextMove':
        case 'selectNextAnswer':
          this.selectDown()
          return
        case 'selectPreviousMove':
        case 'selectPreviousAnswer':
          this.selectUp()
          return
        case 'selectLeft':
          this.selectLeft()
          return
        case 'selectRight':
          this.selectRight()
          return
        case 'back':
          this.back()
          return
        default: {
          const ui = this._battleComponents.playerUI as unknown as Record<string, (() => void) | undefined>
          ui[action]?.()
          return
        }
      }
    }

    if (!action) {
      await this.select()
    }
  }

  private async finishBattle(playerLost: boolean): Promise<void> {
    const { playerUI, enemyUI, playerHP } = this._battleComponents
    playerUI.hide()
    await Delay.delay(400)

    const trainer = this._selectedTrainer
    const message = playerLost
      ? (trainer?.losingMessage ?? 'You were defeated!')
      : (trainer?.winningMessage ?? 'You won the battle!')

    await enemyUI.writeText(message)
    await Delay.delay(500)

    const outcome = playerLost ? trainer?.onLoss : trainer?.onWin
    if (outcome && (outcome.name || outcome.action)) {
      this._taskQueue.addTask(new Task(outcome.name, outcome.action))
    }

    this._taskQueue.addTask(new Task('battle-end', playerHP.isDead))
    this._isBusy = false
  }

  handleSceneTransitionStart(action: unknown): void {
    const payload = action as { level?: keyof typeof battleData } | undefined
    if (!payload?.level) return
    this._currentLevel = payload.level as keyof Levels
    this._currentLevelData = this._battleData[payload.level]
  }

  async handleBattleStart(action: unknown): Promise<void> {
    const payload = action as { fighter?: string } | undefined
    const fighterKey = payload?.fighter
    if (!this._currentLevelData || !fighterKey) {
      throw new Error('Missing battle data for this map or fighter.')
    }

    const levelMap = this._currentLevelData as Record<string, TrainerBattleData | undefined>
    const trainer = levelMap[fighterKey]
    if (!trainer) {
      throw new Error('Missing battle data for this fighter.')
    }

    this._selectedTrainer = trainer
    this._pokemon1 = createDefaultBattler('Player', 50, 100)
    this._pokemon2 = createDefaultBattler(trainer.name, trainer.level * 5, 100)
    if (trainer.moves?.length) {
      this._pokemon2.moves = trainer.moves.map((m) => ({ ...m }))
      this._pokemon2.amountOfAttacks = this._pokemon2.moves.length
    }

    this._enteringBattle = true
    this._hasChosenAction = false
    this._hasChosenAttack = false
    this._fleeing = false
    this._faintMessage = false
    this._faintMessageConfirmed = false
    this._pokemon1AttackNumber = 1
    this._pokemon2AttackNumber = 1
    this._isBusy = true

    const {
      arena,
      backdrop,
      enemyFighter,
      enemyUI,
      playerFighter,
      playerUI,
      playerHP,
      enemyHP
    } = this._battleComponents

    arena.set(trainer.arena)
    enemyFighter.set(trainer.sprite)
    enemyHP.setDamageCounter(trainer.damageToEnemy)
    playerHP.setDamageCounter(trainer.damageToPlayer)
    this.refreshMenuDisplay()

    backdrop.show()
    await Delay.delay(500)
    arena.show()
    await Delay.delay(500)
    playerFighter.show()
    enemyFighter.show()
    await Delay.delay(500)
    enemyUI.show()
    await Delay.delay(500)
    await enemyUI.writeText(`Wild ${this._pokemon2.name} appeared!`)
    await Delay.delay(400)
    await enemyUI.writeText(`${trainer.title} ${trainer.name} challenges you to a battle!`)
    await Delay.delay(500)
    playerHP.show()
    enemyHP.show()
    await Delay.delay(500)
    await enemyUI.writeText(trainer.openingMessage)
    await Delay.delay(600)
    await enemyUI.writeText('Choose a move!')
    await Delay.delay(400)
    playerUI.show()
    this._isBusy = false
    this._taskQueue.addTask(new Task('battle-navigate-answer', null))
  }
}