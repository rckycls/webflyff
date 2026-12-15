// Custom (owner 2026-12-14): Christmas Madrigal in the browser. The server says the season (ENVIRONMENTALL, from
// Resource/EnvironmentEffect.txt: December to February is winter); in winter Madrigal has snowy trees and ground,
// falling snow, and these decorations. To take it away again, change that file and restart the World server.
//
// The places were picked by a script from the free ground of Flaris, Saint Morning and Darkon and the fields round them
// (clear of buildings, objects and NPCs). The decorations have no collision.

import type { Decoration } from '@flyffweb/scene';
import { XMAS_MUSIC_FIRST } from '../../audio/soundIds';
import { FROZEN_WORLD } from '../dungeon/frozenKebarasData'; // custom (owner 2026-12-15): Frozen Kebaras

/** `SEASON_WINTER` (Resource/define.h). */
export const SEASON_WINTER = 4;
/** `WI_WORLD_MADRIGAL`: the only world with the Christmas look. */
const MADRIGAL = 1;

export const isChristmas = (season: number, worldId: number): boolean => season === SEASON_WINTER && worldId === MADRIGAL;

/**
 * Night for the music (owner 2026-12-15): 6 in the evening to 6 in the morning in Manila (UTC+8 all year), the same for every
 * player. The web world itself has no day and night: it stays at noon.
 */
export const isManilaNight = (nowMs: number): boolean => {
  const hour = Math.floor(nowMs / 3_600_000 + 8) % 24;
  return hour < 6 || hour >= 18;
};

/**
 * The Christmas playlists' music ids in an audio catalog (tools/make_christmas_music.ts, and any other Xmas file): the
 * `XmasDay*` files by day, the `XmasNight*` ones at night, any other in both. A list with none of its own has them all.
 */
export function christmasTracks(audio: { music: Record<number, { ogg: string }> }): { day: number[]; night: number[] } {
  const all = Object.keys(audio.music).map(Number).filter((id) => id >= XMAS_MUSIC_FIRST);
  const without = (other: string): number[] => {
    const ids = all.filter((id) => !audio.music[id]!.ogg.toLowerCase().includes(`/xmas${other}`));
    return ids.length > 0 ? ids : all;
  };
  return { day: without('night'), night: without('day') };
}
/**
 * Whether a world is drawn in snow (snowy trees and ground, falling snow): Madrigal at Christmas, and the frozen dungeon in
 * every season, which has none of Madrigal's decorations and carols.
 */
export const isWinter = (season: number, worldId: number): boolean =>
  isChristmas(season, worldId) || worldId === FROZEN_WORLD; // custom (owner 2026-12-15): Frozen Kebaras


/** The snowflakes drawn by the Weather option (0 Off, 1 Low, 2 Normal), fewer on a touch screen. */
export const snowflakes = (weather: 0 | 1 | 2, touch: boolean): number =>
  [[0, 0], [900, 350], [2600, 900]][weather]![touch ? 1 : 0]!;

export const CHRISTMAS_DECORATIONS: readonly Decoration[] = [
  ['obj_evexmastree', 6968, 3313, 0, 1.25],
  ['obj_cf_item_redpresentbox', 6971.5, 3313, 87, 1.968],
  ['obj_cf_item_greenpresentbox', 6969.6, 3315.6, 283, 0.942],
  ['obj_cf_item_greenpresentbox', 6967.5, 3315.9, 332, 0.951],
  ['obj_cf_item_redpresentbox', 6966.1, 3316.1, 210, 1.915],
  ['obj_cf_item_greenpresentbox', 6964.1, 3314.2, 276, 0.733],
  ['obj_cf_item_greenpresentbox', 6964.2, 3311.5, 206, 0.819],
  ['obj_cf_item_redpresentbox', 6966.6, 3309.6, 2, 1.922],
  ['obj_cf_item_greenpresentbox', 6968.8, 3310.4, 325, 0.921],
  ['obj_cf_item_greenpresentbox', 6970.8, 3310.9, 190, 1.007],
  ['obj_cf_snowmen04', 6966.8, 3321.6, 6, 0.047],
  ['obj_cf_snowmen06', 6935.7, 3309.7, 91, 0.047],
  ['obj_cf_snowmen04', 6978.4, 3330.4, -27, 0.047],
  ['obj_cf_snowmen06', 6987, 3314.8, -76, 0.047],
  ['obj_cf_snowmen04', 6951.4, 3299.1, 123, 0.047],
  ['obj_cf_snowmen06', 6916.8, 3354.8, 49, 0.047],
  ['obj_cf_snowmen04', 6976.3, 3257, -171, 0.047],
  ['obj_cf_snowmen06', 6930.7, 3274.1, 134, 0.047],
  ['obj_cf_snowtree01', 6941.3, 3331.6, 201, 0.513],
  ['obj_cf_snowtree01', 6953.9, 3315.2, 84, 0.701],
  ['obj_cf_snowtree01', 6997.5, 3385.9, 235, 0.677],
  ['obj_cf_snowtree01', 7001.2, 3297.9, 84, 0.712],
  ['obj_cf_snowtree01', 6989.1, 3243.7, 12, 0.616],
  ['obj_cf_snowtree01', 7014, 3342.2, 140, 0.667],
  ['obj_cf_snowtree01', 6911.2, 3315.2, 24, 0.501],
  ['obj_cf_snowtree01', 6891.8, 3282.9, 270, 0.611],
  ['obj_cf_snowtree01', 7019.1, 3268.4, 264, 0.716],
  ['obj_cf_snowmen04', 6861.5, 3175.2, 142, 0.047],
  ['obj_cf_snowmen06', 6966.6, 3471.5, 1, 0.047],
  ['obj_cf_snowmen04', 7068.2, 3365.7, -61, 0.047],
  ['obj_cf_snowmen06', 7142.3, 3254.5, -108, 0.047],
  ['obj_cf_snowmen04', 6874.5, 3359.9, 62, 0.047],
  ['obj_cf_snowmen06', 6976.5, 3437.8, -4, 0.047],
  ['obj_cf_snowmen04', 6804.3, 3330.3, 83, 0.047],
  ['obj_cf_snowmen06', 7057.6, 3435.1, -36, 0.047],
  ['obj_cf_snowtree01', 6929, 3131.3, 120, 0.562],
  ['obj_cf_snowtree01', 6914.3, 3434.2, 92, 0.783],
  ['obj_cf_snowtree01', 6982.1, 3505.9, 107, 0.627],
  ['obj_cf_snowtree01', 7049, 3151.2, 99, 0.682],
  ['obj_cf_snowtree01', 6954.3, 3179.4, 356, 0.565],
  ['obj_cf_snowtree01', 6874.1, 3446.1, 221, 0.676],
  ['obj_cf_snowtree01', 7123, 3204, 161, 0.758],
  ['obj_cf_snowtree01', 6965.5, 3430.3, 274, 0.796],
  ['obj_cf_snowtree01', 6908.6, 3173.9, 1, 0.581],
  ['obj_cf_snowtree01', 7051, 3180.6, 209, 0.602],
  ['obj_cf_snowtree01', 6850.2, 3354.7, 115, 0.835],
  ['obj_cf_snowtree01', 7077.7, 3161.1, 118, 0.833],
  ['obj_cf_snowtree01', 7137.4, 3338, 204, 0.557],
  ['obj_cf_snowtree01', 7085.3, 3384.7, 263, 0.64],
  ['obj_evexmastree', 8435, 3629, 0, 1.25],
  ['obj_cf_item_redpresentbox', 8438.3, 3629.2, 92, 2.469],
  ['obj_cf_item_greenpresentbox', 8436.8, 3631, 90, 0.788],
  ['obj_cf_item_greenpresentbox', 8434.7, 3631.6, 238, 0.761],
  ['obj_cf_item_redpresentbox', 8432.9, 3631.6, 183, 1.925],
  ['obj_cf_item_greenpresentbox', 8432.3, 3629, 97, 0.768],
  ['obj_cf_item_greenpresentbox', 8431.9, 3627.5, 336, 1.092],
  ['obj_cf_item_redpresentbox', 8433.7, 3625.7, 221, 2.265],
  ['obj_cf_item_greenpresentbox', 8435.8, 3626.3, 185, 0.752],
  ['obj_cf_item_greenpresentbox', 8438.4, 3627.4, 173, 0.832],
  ['obj_cf_snowmen04', 8387.8, 3603.6, 118, 0.047],
  ['obj_cf_snowmen06', 8434.3, 3588.8, 179, 0.047],
  ['obj_cf_snowmen04', 8400.5, 3611.9, 116, 0.047],
  ['obj_cf_snowmen06', 8454.5, 3620.6, -113, 0.047],
  ['obj_cf_snowmen04', 8417.5, 3572.1, 163, 0.047],
  ['obj_cf_snowmen06', 8443.7, 3645.1, -28, 0.047],
  ['obj_cf_snowmen04', 8438.5, 3569.3, -177, 0.047],
  ['obj_cf_snowmen06', 8407.7, 3646.8, 57, 0.047],
  ['obj_cf_snowtree01', 8486.6, 3627.2, 74, 0.617],
  ['obj_cf_snowtree01', 8387.9, 3566.8, 146, 0.72],
  ['obj_cf_snowtree01', 8475.1, 3612.7, 179, 0.728],
  ['obj_cf_snowtree01', 8494.1, 3646.9, 349, 0.507],
  ['obj_cf_snowtree01', 8455.6, 3605.9, 93, 0.602],
  ['obj_cf_snowtree01', 8475.1, 3654.8, 130, 0.549],
  ['obj_cf_snowtree01', 8441, 3593.7, 73, 0.688],
  ['obj_cf_snowtree01', 8405.2, 3672.1, 359, 0.571],
  ['obj_cf_snowtree01', 8393.6, 3611.4, 187, 0.738],
  ['obj_cf_snowmen04', 8334.8, 3665.7, 70, 0.047],
  ['obj_cf_snowmen06', 8590.3, 3519.1, -125, 0.047],
  ['obj_cf_snowmen04', 8509.2, 3760.6, -29, 0.047],
  ['obj_cf_snowmen06', 8538.6, 3547, -128, 0.047],
  ['obj_cf_snowmen04', 8342.5, 3632.7, 88, 0.047],
  ['obj_cf_snowmen06', 8500.7, 3522.2, -148, 0.047],
  ['obj_cf_snowmen04', 8483, 3782.4, -17, 0.047],
  ['obj_cf_snowmen06', 8584.2, 3668.8, -75, 0.047],
  ['obj_cf_snowtree01', 8261.4, 3634.9, 192, 0.605],
  ['obj_cf_snowtree01', 8350.5, 3671.4, 253, 0.683],
  ['obj_cf_snowtree01', 8441.6, 3729.2, 248, 0.658],
  ['obj_cf_snowtree01', 8553.4, 3765.9, 282, 0.566],
  ['obj_cf_snowtree01', 8512.9, 3543.5, 106, 0.709],
  ['obj_cf_snowtree01', 8372.2, 3558.4, 271, 0.793],
  ['obj_cf_snowtree01', 8350.6, 3479.5, 128, 0.647],
  ['obj_cf_snowtree01', 8380.7, 3739.2, 148, 0.595],
  ['obj_cf_snowtree01', 8525.8, 3645.1, 133, 0.596],
  ['obj_cf_snowtree01', 8521.6, 3507.4, 46, 0.606],
  ['obj_cf_snowtree01', 8296.6, 3520.3, 80, 0.75],
  ['obj_cf_snowtree01', 8515.8, 3757.5, 159, 0.832],
  ['obj_cf_snowtree01', 8401.1, 3758.5, 354, 0.554],
  ['obj_cf_snowtree01', 8420.1, 3793.9, 97, 0.898],
  ['obj_evexmastree', 3820, 4450, 0, 1.25],
  ['obj_cf_item_redpresentbox', 3823.5, 4451.3, 294, 2.078],
  ['obj_cf_item_greenpresentbox', 3821.8, 4452.6, 106, 1.046],
  ['obj_cf_item_greenpresentbox', 3820, 4453.3, 299, 0.918],
  ['obj_cf_item_redpresentbox', 3818.2, 4452.3, 92, 2.014],
  ['obj_cf_item_greenpresentbox', 3817.3, 4450.6, 319, 0.846],
  ['obj_cf_item_greenpresentbox', 3816.4, 4448.1, 92, 1.033],
  ['obj_cf_item_redpresentbox', 3818.6, 4447.2, 44, 1.865],
  ['obj_cf_item_greenpresentbox', 3821, 4447.4, 75, 0.806],
  ['obj_cf_item_greenpresentbox', 3823.8, 4448.6, 19, 0.746],
  ['obj_cf_snowmen04', 3808.5, 4440.5, 130, 0.047],
  ['obj_cf_snowmen06', 3857.6, 4442, -102, 0.047],
  ['obj_cf_snowmen04', 3818.1, 4460.9, 10, 0.047],
  ['obj_cf_snowmen06', 3877.3, 4479.3, -63, 0.047],
  ['obj_cf_snowmen04', 3869.4, 4467, -71, 0.047],
  ['obj_cf_snowmen06', 3825.1, 4489.7, -7, 0.047],
  ['obj_cf_snowmen04', 3830.9, 4448.6, -97, 0.047],
  ['obj_cf_snowmen06', 3769.1, 4429.1, 112, 0.047],
  ['obj_cf_snowtree01', 3832, 4525.9, 312, 0.664],
  ['obj_cf_snowtree01', 3788.2, 4473.1, 130, 0.633],
  ['obj_cf_snowtree01', 3767.6, 4442.8, 28, 0.742],
  ['obj_cf_snowtree01', 3813.8, 4425.2, 94, 0.744],
  ['obj_cf_snowtree01', 3860.7, 4430.9, 297, 0.633],
  ['obj_cf_snowtree01', 3808.7, 4462.4, 236, 0.652],
  ['obj_cf_snowtree01', 3818.7, 4494, 357, 0.591],
  ['obj_cf_snowtree01', 3755.6, 4493.6, 159, 0.505],
  ['obj_cf_snowtree01', 3773.3, 4465.1, 334, 0.712],
  ['obj_cf_snowmen04', 3951.1, 4575.8, -46, 0.047],
  ['obj_cf_snowmen06', 3917.4, 4446.6, -92, 0.047],
  ['obj_cf_snowmen04', 3953.4, 4435.2, -96, 0.047],
  ['obj_cf_snowmen06', 3966, 4469.9, -82, 0.047],
  ['obj_cf_snowmen04', 3691.4, 4546, 53, 0.047],
  ['obj_cf_snowmen06', 3781.2, 4350.1, 159, 0.047],
  ['obj_cf_snowmen04', 3732.9, 4409.5, 115, 0.047],
  ['obj_cf_snowmen06', 3812.5, 4318.5, 177, 0.047],
  ['obj_cf_snowtree01', 3999.4, 4395.2, 80, 0.712],
  ['obj_cf_snowtree01', 3818.2, 4359.4, 61, 0.586],
  ['obj_cf_snowtree01', 3961, 4473.7, 65, 0.61],
  ['obj_cf_snowtree01', 3893.7, 4366.8, 30, 0.876],
  ['obj_cf_snowtree01', 3970.8, 4380.7, 353, 0.684],
  ['obj_cf_snowtree01', 3697.8, 4347.6, 112, 0.864],
  ['obj_cf_snowtree01', 3829.3, 4323.5, 175, 0.859],
  ['obj_cf_snowtree01', 3858.8, 4322.2, 62, 0.716],
  ['obj_cf_snowtree01', 3708.2, 4569.9, 240, 0.755],
  ['obj_cf_snowtree01', 3943, 4437.8, 120, 0.764],
  ['obj_cf_snowtree01', 3923.3, 4377.8, 146, 0.618],
  ['obj_cf_snowtree01', 3932.3, 4589.6, 9, 0.587],
  ['obj_cf_snowtree01', 3832, 4616.2, 88, 0.717],
  ['obj_cf_snowtree01', 3737.3, 4396.6, 266, 0.763],
];
