import { Task, TaskQueue } from '../helpers'
import { DialogueData, Interaction, Levels, SceneTransition } from '../interfaces'
import { Observer } from './'
import { dialogueData } from '../data'
import { DialogueView } from '../render/views'

type LevelDialogueMap = (typeof dialogueData)[keyof typeof dialogueData]

export class Dialogue extends Observer {
  private _currentLevel: keyof Levels
  private _dialogues: LevelDialogueMap
  private _currentDialogue: DialogueData[]
  private _taskQueue: TaskQueue
  private _writingIntervalId: number | null = null
  private _currentWritingText: string[]
  private _view: DialogueView
  private _content: string
  private _isShowing: boolean

  constructor(taskQueue: TaskQueue, currentLevel: keyof Levels, view: DialogueView) {
    super()
    this._acceptedTasks = new Set(['npc-interaction-start', 'scene-transition-start', 'dialogue', 'npc-interaction-end', 'battle-start', 'npc-battle-end'])
    this._currentLevel = currentLevel
    this._currentDialogue = []
    this._writingIntervalId = null
    this._currentWritingText = []
    this._taskQueue = taskQueue
    this._dialogues = dialogueData[currentLevel as keyof typeof dialogueData]
    this._view = view
    this._content = ''
    this._isShowing = false
  }

  handleUpdate({ name, action }: Task): void {
    switch (name) {
      case 'npc-interaction-start':
        this.handleNPCInteractionStart(action)
      break
      case 'npc-interaction-end':
        this.handleNPCInteractionEnd()
        break
      case 'scene-transition-start':
        this.handleSceneTransitionStart(action)
      break
      case 'dialogue':
        this.handleDialogue()
      break
      case 'battle-start':
        this.handleNPCInteractionEnd()
      break
      case 'npc-battle-end':
        this.handleNPCBattleEnd(action)
      break
    }
  }

  handleNPCBattleEnd({ name, level }: { name: string; level: keyof typeof dialogueData }): void {
    const npcDialogue = (dialogueData[level] as Record<string, { hasBattled?: boolean }>)?.[name]
    if (npcDialogue) npcDialogue.hasBattled = true
  }

  handleNPCInteractionEnd() {
    this.hide()
    this.heading = ''
    this.content = ''
    this._currentWritingText = []
  }

  handleDialogue(): void {
    if (this._currentWritingText.length) {
      if (this._writingIntervalId !== null) {
        clearInterval(this._writingIntervalId)
        this._writingIntervalId = null
      }
      this.content = this.content + this._currentWritingText.join('')
      this._currentWritingText = []
      return
    }

    const next = this._currentDialogue.shift()
    if (!next) return
    const { text, isTrigger, type, action } = next
    if (isTrigger) {
      if (Array.isArray(type) || Array.isArray(action)) {
        (action as any[])?.forEach((a: any, i: number) => {
          const taskName = Array.isArray(type) ? type[i] : (type ?? '')
          this._taskQueue.addTask(
            new Task(
              taskName,
              a
            )
          )
        })
      } else {
        this._taskQueue.addTask(
          new Task(
            type as string,
            action || null
          )
        )
      }
      return
    }
    this._currentWritingText = (text ?? '').split('')
    this.writeText()
  }

  handleNPCInteractionStart(action: Interaction) {
    const { name } = action
    const dialogue = (this._dialogues as Record<string, {
      hasBattled?: boolean
      preBattle?: DialogueData[] | null
      postBattle?: DialogueData[] | null
    }>)?.[name]
    if (!dialogue) return
    const entries = dialogue.hasBattled ? dialogue.postBattle : dialogue.preBattle
    this._currentDialogue = [...(entries ?? [])]
    const first = this._currentDialogue.shift()
    if (!first) return
    const { text } = first
    this.heading = name
    this._currentWritingText = (text ?? '').split('')
    this.writeText()
    this.show()
  }

  writeText() {
    this.content = ''
    this._writingIntervalId = window.setInterval(() => {
      if (!this._currentWritingText.length) {
        if (this._writingIntervalId !== null) {
          clearInterval(this._writingIntervalId)
          this._writingIntervalId = null
        }
        return
      }
      const letter = this._currentWritingText.shift()
      this.content = this.content + letter
    }, 50)
  }

  handleSceneTransitionStart({ level }: SceneTransition): void {
    const dialogueKey = level as keyof typeof dialogueData
    this._dialogues = dialogueData[dialogueKey]
    this._currentLevel = level
    // Edge case, in too deep, need bandaid :(
    if (level === 'home') dialogueData.gymArena6.Uzair.hasBattled = false
  }

  show(): void {
    this.isShowing = true
  }

  hide(): void {
    this.isShowing = false
  }

  get isShowing(): boolean {
    return this._isShowing
  }

  set isShowing(bool: boolean) {
    this._isShowing = bool
    if (this._isShowing) this._view.show()
    else this._view.hide()
  }

  set heading(text: string) {
    this._view.setHeading(text)
  }

  get content(): string {
    return this._content
  }
  
  set content(text: string) {
    this._content = text
    this._view.setContent(text)
  }
}