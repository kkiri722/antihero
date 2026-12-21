import Phaser from 'phaser'

export interface GameInputState {
  moveX: number
  moveY: number
  aimX: number
  aimY: number
  firing: boolean
  dashPressed: boolean
  counterPressed: boolean
  soulPressed: boolean
  ultPressed: boolean
}

export class DesktopInputAdapter {
  private readonly scene: Phaser.Scene
  private readonly keys: {
    w: Phaser.Input.Keyboard.Key
    a: Phaser.Input.Keyboard.Key
    s: Phaser.Input.Keyboard.Key
    d: Phaser.Input.Keyboard.Key
    up: Phaser.Input.Keyboard.Key
    left: Phaser.Input.Keyboard.Key
    down: Phaser.Input.Keyboard.Key
    right: Phaser.Input.Keyboard.Key
    space: Phaser.Input.Keyboard.Key
    f: Phaser.Input.Keyboard.Key
    e: Phaser.Input.Keyboard.Key
    q: Phaser.Input.Keyboard.Key
  }
  private rightQueued = false
  private readonly onContextMenu = (ev: MouseEvent) => ev.preventDefault()
  private readonly onPointerDown = (p: Phaser.Input.Pointer) => {
    if (p.rightButtonDown()) this.rightQueued = true
  }

  constructor(scene: Phaser.Scene) {
    this.scene = scene
    const kb = scene.input.keyboard!
    this.keys = {
      w: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      a: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      s: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      d: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      down: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      space: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      f: kb.addKey(Phaser.Input.Keyboard.KeyCodes.F),
      e: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      q: kb.addKey(Phaser.Input.Keyboard.KeyCodes.Q),
    }
    scene.game.canvas.addEventListener('contextmenu', this.onContextMenu)
    scene.input.on('pointerdown', this.onPointerDown)
  }

  poll(heroX: number, heroY: number): GameInputState {
    let moveX = 0
    let moveY = 0
    if (this.keys.a.isDown || this.keys.left.isDown) moveX -= 1
    if (this.keys.d.isDown || this.keys.right.isDown) moveX += 1
    if (this.keys.w.isDown || this.keys.up.isDown) moveY -= 1
    if (this.keys.s.isDown || this.keys.down.isDown) moveY += 1
    const mLen = Math.hypot(moveX, moveY)
    if (mLen > 0) {
      moveX /= mLen
      moveY /= mLen
    }

    const pointer = this.scene.input.activePointer
    const worldPt = this.scene.cameras.main.getWorldPoint(pointer.x, pointer.y)
    const dx = worldPt.x - heroX
    const dy = worldPt.y - heroY
    const aLen = Math.hypot(dx, dy) || 1

    const soulPressed = this.rightQueued || Phaser.Input.Keyboard.JustDown(this.keys.e)
    this.rightQueued = false

    return {
      moveX,
      moveY,
      aimX: dx / aLen,
      aimY: dy / aLen,
      firing: pointer.isDown && !pointer.rightButtonDown(),
      dashPressed: Phaser.Input.Keyboard.JustDown(this.keys.space),
      counterPressed: Phaser.Input.Keyboard.JustDown(this.keys.f),
      soulPressed,
      ultPressed: Phaser.Input.Keyboard.JustDown(this.keys.q),
    }
  }

  destroy(): void {
    this.scene.game.canvas.removeEventListener('contextmenu', this.onContextMenu)
    this.scene.input.off('pointerdown', this.onPointerDown)
  }
}
