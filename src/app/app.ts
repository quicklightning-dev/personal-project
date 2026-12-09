import { Component, afterNextRender } from '@angular/core'
import Game from '../game'

@Component({
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html'
})
export class App {
  private game = new Game()

  constructor() {
    afterNextRender(() => {
      void this.game.start()
    })
  }
}