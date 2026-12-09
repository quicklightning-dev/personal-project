import { Delay, Task, TaskQueue } from '../../helpers'
import { Observer } from '../'
import { battleData, defaultMoves } from '../../data'
import { BattleMove, Levels, TrainerBattleData } from '../../interfaces'
import { PixiBattleComponents } from '../../render/pixi-battle'

type TrainerBattleMap = Record<string, TrainerBattleData>

function cloneMoves(moves: BattleMove[]): BattleMove[] {
  return moves.map((move) => ({ ...move }))
}

export class Battle extends Observer {
  private _taskQueue: TaskQueue
  private _currentLevel: keyof Levels
  private _battleData: typeof battleData
  private _currentLevelData: TrainerBattleMap | null = null
  private _selectedTrainer: TrainerBattleData | null = null
  private _battleComponents: PixiBattleComponents
  private _moves: BattleMove[] = cloneMoves(defaultMoves)
  private _isBusy = false

  constructor(taskQueue: TaskQueue, currentLevel: keyof Levels, components: PixiBattleComponents) {
    super()
    this._acceptedTasks = new Set(['scene-transition-start', 'battle-start', 'battle-end', 'battle'])
    this._currentLevel = currentLevel
    this._taskQueue = taskQueue
    this._battleData = battleData
    this._currentLevelData =
      (this._battleData[currentLevel as keyof typeof battleData] as TrainerBattleMap | undefined) ?? null
    this._battleComponents = components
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
    this._isBusy = false

    this._taskQueue.addTask(new Task('npc-interaction-end'))
    this._taskQueue.addTask(new Task('enable-input'))
    if (!wasLoss) {
      this._taskQueue.addTask(new Task('simulate-input', ' '))
    }
  }

  async handleBattle(action: unknown): Promise<void> {
    if (this._isBusy) return

    if (typeof action === 'string') {
      const ui = this._battleComponents.playerUI as unknown as Record<string, (() => void) | undefined>
      ui[action]?.()
      return
    }

    if (!action) {
      this._isBusy = true
      this._taskQueue.addTask(new Task('disable-input'))

      const { playerUI, enemyUI, playerHP, enemyHP, playerFighter, enemyFighter } = this._battleComponents
      const trainer = this._selectedTrainer
      const moveIndex = playerUI.selectedMove
      const move = this._moves[moveIndex] ?? defaultMoves[0]

      if (move.pp <= 0) {
        await enemyUI.writeText(`${move.name} has no PP left!`)
        await Delay.delay(500)
        playerUI.show()
        this._isBusy = false
        this._taskQueue.addTask(new Task('enable-input'))
        return
      }

      move.pp -= 1
      this.refreshMoveLabels()

      await enemyUI.writeText(`You used ${move.name}!`)
      await Delay.delay(400)

      const hit = Math.random() * 100 <= move.accuracy

      if (hit) {
        playerUI.setMoveHit()
        this._taskQueue.addTask(new Task('battle-damage'))
        const baseDamage = trainer?.damageToEnemy ?? Math.round(move.power * 0.4)
        enemyHP.setDamageCounter(baseDamage)
        enemyHP.damage()
        await enemyFighter.damage()
      } else {
        playerUI.setMoveMiss()
        await enemyUI.writeText(`${move.name} missed!`)
      }

      await Delay.delay(400)

      if (enemyHP.isDead) {
        await this.finishBattle(false)
        return
      }

      const enemyName = trainer?.name ?? 'Opponent'
      await enemyUI.writeText(`${enemyName} attacks!`)
      await Delay.delay(400)
      this._taskQueue.addTask(new Task('battle-damage'))
      const counterDamage = trainer?.damageToPlayer ?? 20
      playerHP.setDamageCounter(counterDamage)
      playerHP.damage()
      await playerFighter.damage()
      await Delay.delay(400)

      if (playerHP.isDead) {
        await this.finishBattle(true)
        return
      }

      if (playerHP.isLow || enemyHP.isLow) {
        this._taskQueue.addTask(new Task('battle-health-low'))
      }

      playerUI.resetSelection()
      this.refreshMoveLabels()
      await enemyUI.writeText('Choose a move!')
      await Delay.delay(400)
      playerUI.show()
      this._isBusy = false
      this._taskQueue.addTask(new Task('enable-input'))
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

  private refreshMoveLabels(): void {
    const labels = this._moves.map((m) => `${m.name} (${m.pp}/${m.maxPp})`)
    this._battleComponents.playerUI.setMoves(labels)
  }

  handleSceneTransitionStart(action: unknown): void {
    const payload = action as { level?: keyof typeof battleData } | undefined
    if (!payload?.level) return
    this._currentLevel = payload.level as keyof Levels
    this._currentLevelData =
      (this._battleData[payload.level] as TrainerBattleMap | undefined) ?? null
  }

  async handleBattleStart(action: unknown): Promise<void> {
    const payload = action as { fighter?: string } | undefined
    const fighterKey = payload?.fighter
    if (!this._currentLevelData || !fighterKey) {
      throw new Error('Missing battle data for this map or fighter.')
    }

    const trainer = this._currentLevelData[fighterKey]
    if (!trainer) {
      throw new Error('Missing battle data for this fighter.')
    }

    this._selectedTrainer = trainer
    this._moves = cloneMoves(defaultMoves)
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
    this.refreshMoveLabels()

    backdrop.show()
    await Delay.delay(500)
    arena.show()
    await Delay.delay(500)
    playerFighter.show()
    enemyFighter.show()
    await Delay.delay(500)
    enemyUI.show()
    await Delay.delay(500)
    await enemyUI.writeText(`${trainer.title} ${trainer.name} challenges you to a battle!`)
    await Delay.delay(500)
    playerHP.show()
    enemyHP.show()
    await Delay.delay(500)
    await enemyUI.writeText(trainer.openingMessage)
    await Delay.delay(800)
    await enemyUI.writeText('Choose a move!')
    await Delay.delay(400)
    playerUI.show()
    this._isBusy = false
    this._taskQueue.addTask(new Task('battle-navigate-answer', null))
  }
}