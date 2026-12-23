import Phaser from 'phaser'
import { resolveGameInput, type AimMode, type GameInputState } from './inputResolver'

export type { GameInputState }

export class DesktopInputAdapter {
  private readonly scene: Phaser.Scene
  private readonly keys: {
    up: Phaser.Input.Keyboard.Key
    left: Phaser.Input.Keyboard.Key
    down: Phaser.Input.Keyboard.Key
    right: Phaser.Input.Keyboard.Key
    space: Phaser.Input.Keyboard.Key
    f: Phaser.Input.Keyboard.Key
    e: Phaser.Input.Keyboard.Key
    q: Phaser.Input.Keyboard.Key
    r: Phaser.Input.Keyboard.Key
  }
  private rightQueued = false
  private suppressMouseUntilRelease = false
  private facing = { x: 1, y: 0 }
  private aimMode: AimMode = 'keyboard'
  private lastPointerX: number | null = null
  private lastPointerY: number | null = null
  private readonly onContextMenu = (ev: MouseEvent) => ev.preventDefault()
  private readonly onPointerDown = (p: Phaser.Input.Pointer) => {
    this.aimMode = 'mouse'
    if (p.rightButtonDown()) this.rightQueued = true
  }
  private readonly onPointerMove = (p: Phaser.Input.Pointer) => {
    if (this.lastPointerX === null || this.lastPointerY === null) {
      this.lastPointerX = p.x
      this.lastPointerY = p.y
      return
    }
    if (Math.hypot(p.x - this.lastPointerX, p.y - this.lastPointerY) >= 4) {
      this.aimMode = 'mouse'
      this.lastPointerX = p.x
      this.lastPointerY = p.y
    }
  }

  constructor(scene: Phaser.Scene) {
    this.scene = scene
    const kb = scene.input.keyboard!
    this.keys = {
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      down: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      space: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      f: kb.addKey(Phaser.Input.Keyboard.KeyCodes.F),
      e: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      q: kb.addKey(Phaser.Input.Keyboard.KeyCodes.Q),
      r: kb.addKey(Phaser.Input.Keyboard.KeyCodes.R),
    }
    scene.game.canvas.addEventListener('contextmenu', this.onContextMenu)
    scene.input.on('pointerdown', this.onPointerDown)
    scene.input.on('pointermove', this.onPointerMove)
  }

  reset(): void {
    for (const key of Object.values(this.keys)) {
      key.reset()
    }
    this.rightQueued = false
    this.suppressMouseUntilRelease = this.scene.input.activePointer.isDown
  }

  poll(
    heroX: number,
    heroY: number,
    nearestTarget: { x: number; y: number } | null = null,
    heroAimY = heroY
  ): GameInputState {
    const pointer = this.scene.input.activePointer
    const worldPt = this.scene.cameras.main.getWorldPoint(pointer.x, pointer.y)
    const mouseRightQueued = this.rightQueued
    this.rightQueued = false
    if (this.suppressMouseUntilRelease && !pointer.isDown) {
      this.suppressMouseUntilRelease = false
    }
    const effectivePointerDown = this.suppressMouseUntilRelease ? false : pointer.isDown

    const res = resolveGameInput(
      {
        up: this.keys.up.isDown,
        down: this.keys.down.isDown,
        left: this.keys.left.isDown,
        right: this.keys.right.isDown,
        qDown: this.keys.q.isDown,
        ePressed: Phaser.Input.Keyboard.JustDown(this.keys.e),
        rPressed: Phaser.Input.Keyboard.JustDown(this.keys.r),
        fPressed: Phaser.Input.Keyboard.JustDown(this.keys.f),
        spacePressed: Phaser.Input.Keyboard.JustDown(this.keys.space),
        pointerDown: effectivePointerDown,
        mouseLeftDown: effectivePointerDown && !pointer.rightButtonDown(),
        mouseRightQueued,
        aimMode: this.aimMode,
        heroX,
        heroY,
        heroAimY,
        mouseWorldX: worldPt.x,
        mouseWorldY: worldPt.y,
        nearestTarget,
      },
      this.facing
    )
    this.facing = res.facing
    this.aimMode = res.nextAimMode
    return res.state
  }

  get isFHeld(): boolean {
    return this.keys.f.isDown
  }

  destroy(): void {
    this.scene.game?.canvas?.removeEventListener('contextmenu', this.onContextMenu)
    this.scene.input?.off('pointerdown', this.onPointerDown)
    this.scene.input?.off('pointermove', this.onPointerMove)
  }
}
