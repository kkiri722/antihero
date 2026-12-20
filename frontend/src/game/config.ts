import Phaser from 'phaser'

const GAME_WIDTH = 1280
const GAME_HEIGHT = 720

export function createPhaserConfig(
  parent: string | HTMLElement,
  scene: Phaser.Types.Scenes.SceneType[] = []
): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.WEBGL,
    parent,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    backgroundColor: '#080808',
    pixelArt: false,
    antialias: true,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    physics: {
      default: 'arcade',
      arcade: {
        gravity: { x: 0, y: 0 },
        debug: false,
      },
    },
    scene,
  }
}
