import { AfterViewInit, Component, OnDestroy } from '@angular/core';
import { PixiApp } from '../render/pixi-app';
import { PixiFadeView } from '../render/pixi-fade-view';
import { TitleScene } from '../render/title-scene';

@Component({
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
  standalone: true,
})
export class App implements AfterViewInit, OnDestroy {
  private readonly handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      void this.titleScene?.startGame();
    }
  };

  private titleScene?: TitleScene;

  async ngAfterViewInit(): Promise<void> {
    const mount = document.getElementById('app');
    const titleImg = document.getElementById('titleScreen') as HTMLElement | null;
    if (!mount || !titleImg) return;

    const pixi = await new PixiApp().init(mount);
    const fadeView = new PixiFadeView();
    pixi.overlay.addChild(fadeView.root);

    pixi.onTick(() => {
      fadeView.update();
    });

    const titleView = {
      hide: () => {
        titleImg.style.display = 'none';
      },
    };

    const playerMapView = {
      show: () => {
        // Hook up Red's player/map view here next.
      },
    };

    this.titleScene = new TitleScene(titleView, playerMapView, fadeView);
    window.addEventListener('keydown', this.handleKeyDown);
  }

  ngOnDestroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
  }
}