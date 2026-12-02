export const W = 480
export const H = 720
export const STORY_H = 200
export const TOTAL_H = STORY_H + H
export const SLOT_COUNT = 7
export const SLOT_W = W / SLOT_COUNT
export const FLOOR_Y = 640
export const DROP_Y = 90
export const BALL_R = 9
export const PEG_R = 5
export const BUMPER_R = 18
export const STEP_MS = 1000 / 60
export const PHYSICS_SUBSTEPS = 3
export const GRAVITY_Y = 0.65
export const MAX_BALL_SPEED = 14
export const PEG_GLOW_FRAMES = 12
export const GATE_THICKNESS = 6
export const GATE_GLOW_FRAMES = 20
export const PEG_PITCH_BASE_HZ = 392
export const PEG_PITCH_MAX_STEPS = 24
export const STUCK_NUDGE_FRAMES = 300
export const STUCK_SPEED = 0.6
export const STUCK_FRAMES = 45
export const PEG_GHOST_FRAMES = 40
export const SLOWMO_ZONE_Y = FLOOR_Y - 90
export const SLOWMO_TIME_SCALE = 0.3
export const SLOWMO_ZOOM = 1.35
export const SLOWMO_EASE = 0.12
export const MAX_BALL_FRAMES = 1500

export const BOSS_SWAY_AMPLITUDE = 30
export const BOSS_SWAY_SPEED = 0.03

export const ENEMY_ATTACK_DELAY_FRAMES = 28
// Most hero balls (not split copies) on the board at once. The player can drop again as soon as one lands.
export const MAX_BALLS_IN_PLAY = 5
export const ENRAGE_STEP = 0.5
export const CLEAR_HEAL = 8
// Enemy drops (src/duel.ts). Enemy hit = foe.damage × enemy bin value × ENEMY_DROP_SCALE.
export const ENEMY_DROP_SCALE = 0.21
// Max drop-point error, in slot widths, for a foe with aim 0.
export const ENEMY_AIM_SPREAD = 3.5

export const PEG_NUDGE_REACH = 28
export const PEG_SHOVE_REACH = 110
export const PEG_PICK_RADIUS = 22
export const PEG_EDIT_MIN_Y = 120
export const PEG_EDIT_MAX_Y = FLOOR_Y - 45
export const PEG_EDIT_MARGIN_X = 16
export const WINDMILL_LENGTH = 40
export const WINDMILL_THICKNESS = 6
export const WINDMILL_SPEED = 0.06
export const STICKY_DAMPING = 0.15
export const SUPER_BOUNCE_RESTITUTION = 1.3
export const WELL_RADIUS = 85
// Peak well pull as a multiple of gravity. Lowered from 1.6 so a well next to the x10 slot is not a sure thing.
export const WELL_PULL = 1.0

export const SHOP_OFFER_COUNT = 4
export const SHOP_PRICE_GROWTH = 0.25
export const WIN_BANK_MULTIPLIER = 1.5
export const META_KEY = 'plinko-wars-meta'
