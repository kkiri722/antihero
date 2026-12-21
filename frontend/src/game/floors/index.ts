import {
  Floor1Controller,
  castBossF1ProcrastinationSeal,
  castBossF1RadialBarrage,
} from './floor1Controller.ts'
import {
  Floor2Controller,
  castBossF2ChainVolley,
  castBossF2PlantStake,
  castBossF2TearFloor,
} from './floor2Controller.ts'
import {
  Floor3Controller,
  castBossF3BlankFogSurge,
  castBossF3CalligraphyStamp,
  castBossF3InkWave,
  castBossF3TentacleErupt,
} from './floor3Controller.ts'
import {
  Floor4Controller,
  castBossF4ActivateMirrorShield,
  castBossF4IllusionOrbs,
  castBossF4ReflectVolley,
  castBossF4SummonDoppelganger,
} from './floor4Controller.ts'
import {
  Floor5Controller,
  castBossF5Blackout,
  castBossF5CompressWalls,
  castBossF5IsolateSoul,
  castBossF5KeyBarrage,
  castBossF5MaceSlam,
  castBossF5SummonShadows,
} from './floor5Controller.ts'
import { Floor6Controller } from './floor6Controller.ts'
import { Floor7Controller } from './floor7Controller.ts'
import type { FloorController } from './FloorController.ts'

export { type FloorController } from './FloorController.ts'

// Standalone boss pattern registries for Floor 6 염라대왕 pattern reuse (BOSS_RULES.md)
export const BOSS_PATTERN_LIBRARY = {
  floor1: {
    radialBarrage: castBossF1RadialBarrage,
    procrastinationSeal: castBossF1ProcrastinationSeal,
  },
  floor2: {
    chainVolley: castBossF2ChainVolley,
    tearFloor: castBossF2TearFloor,
    plantStake: castBossF2PlantStake,
  },
  floor3: {
    inkWave: castBossF3InkWave,
    calligraphyStamp: castBossF3CalligraphyStamp,
    blankFogSurge: castBossF3BlankFogSurge,
    tentacleErupt: castBossF3TentacleErupt,
  },
  floor4: {
    reflectVolley: castBossF4ReflectVolley,
    summonDoppelganger: castBossF4SummonDoppelganger,
    activateMirrorShield: castBossF4ActivateMirrorShield,
    illusionOrbs: castBossF4IllusionOrbs,
  },
  floor5: {
    compressWalls: castBossF5CompressWalls,
    isolateSoul: castBossF5IsolateSoul,
    keyBarrage: castBossF5KeyBarrage,
    maceSlam: castBossF5MaceSlam,
    summonShadows: castBossF5SummonShadows,
    blackout: castBossF5Blackout,
  },
} as const

export function createFloorControllers(): FloorController[] {
  return [
    new Floor1Controller(),
    new Floor2Controller(),
    new Floor3Controller(),
    new Floor4Controller(),
    new Floor5Controller(),
    new Floor6Controller(),
    new Floor7Controller(),
  ]
}
