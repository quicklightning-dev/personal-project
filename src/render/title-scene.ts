import { PixiFadeView } from './pixi-fade-view'

export interface TitleView {
  hide(): void | Promise<void>
}

export interface PlayerMapView {
  show(): void | Promise<void>
}

export class TitleScene {
  private transitionInProgress = false

  constructor(
    private readonly title: TitleView,
    private readonly playerMap: PlayerMapView,
    private readonly fadeView: PixiFadeView,
  ) {}

  async startGame(): Promise<void> {
    if (this.transitionInProgress) return
    this.transitionInProgress = true

    try {
      this.fadeView.show()
      await this.waitForAlpha(1)
      await this.title.hide()
      await this.playerMap.show()
      this.fadeView.hide()
      await this.waitForAlpha(0)
    } finally {
      this.transitionInProgress = false
    }
  }

  private waitForAlpha(target: 0 | 1): Promise<void> {
    return new Promise((resolve) => {
      const check = () => {
        if (target === 1 && this.fadeView.root.alpha >= 0.99) {
          resolve()
        } else if (target === 0 && this.fadeView.root.alpha <= 0.01) {
          resolve()
        } else {
          requestAnimationFrame(check)
        }
      }
      check()
    })
  }
}