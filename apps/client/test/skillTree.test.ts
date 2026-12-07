// The skill window's trees laid out by code (2026-12-07, skill tabs): skillTree.ts, with every job's real `reqSkills`.

import { describe, expect, it } from 'vitest';
import { PC_TREE, PHONE_TREE, cellsOf, layoutTree } from '../src/world/hud/skillTree';
import type { TreeLayout, TreeMetrics } from '../src/world/hud/skillTree';

/** dwReSkill1-2 of every skill the window places (`data/skills.json`, from propSkill.txt), by skill id. */
const NEEDS: Readonly<Record<number, readonly number[]>> = {
  2: [1], 3: [2], 5: [4], 6: [5], 7: [108], 8: [109], 10: [9], 11: [6], 12: [14], 13: [10], 14: [112], 20: [114], 30: [65],
  31: [70], 32: [118], 33: [32], 34: [119], 35: [34], 36: [120], 37: [36], 45: [46], 46: [44], 48: [51], 49: [52], 50: [115],
  51: [45], 52: [44], 53: [49], 64: [121], 65: [64], 69: [121], 70: [69], 104: [44], 105: [113], 107: [121], 108: [111],
  109: [111], 111: [9], 112: [4], 113: [104], 114: [44], 115: [20], 116: [53], 117: [105], 118: [121], 119: [121], 120: [121],
  129: [130], 130: [128], 131: [129], 132: [133], 133: [7], 134: [8], 135: [134], 136: [142], 138: [7], 139: [138], 140: [8],
  141: [140], 142: [143], 143: [137], 144: [149], 146: [49], 147: [146], 148: [145], 149: [48], 150: [147, 148], 151: [144],
  152: [117], 153: [154], 154: [152], 155: [153, 158], 157: [156], 158: [157], 159: [155], 161: [160], 162: [121], 163: [161, 164],
  164: [162], 165: [121], 166: [165], 167: [163, 166], 168: [30], 169: [30], 170: [168], 171: [35], 172: [35], 173: [171],
  174: [37], 175: [37], 176: [174], 177: [33], 178: [33], 179: [177], 180: [31], 181: [31], 182: [180], 183: [170, 176],
  184: [182, 173], 185: [182, 176], 186: [179, 176], 191: [197], 192: [194], 193: [195], 195: [206], 196: [192], 198: [192],
  199: [193], 200: [196], 201: [191], 202: [198], 203: [191], 204: [201], 205: [203], 207: [208], 208: [205], 210: [213],
  211: [209], 212: [210], 213: [199], 214: [207, 211], 215: [216], 216: [202], 218: [217], 219: [200], 220: [221], 221: [219],
  222: [215, 218],
};
const needs = (id: number) => NEEDS[id] ?? [];

/** Each job's skills the window places (`GetSkillPoint`, skillPlaces.ts). */
const TREES: Readonly<Record<string, readonly number[]>> = {
  Vagrant: [1, 2, 3],
  Mercenary: [4, 9, 5, 112, 10, 111, 6, 14, 13, 109, 108, 11, 12, 8, 7],
  Assist: [44, 46, 114, 52, 104, 45, 20, 49, 113, 51, 115, 53, 105, 48, 50, 116, 117],
  Magician: [121, 107, 64, 69, 118, 119, 120, 65, 70, 32, 34, 36, 30, 31, 33, 35, 37],
  Acrobat: [206, 197, 194, 195, 191, 192, 193, 203, 201, 198, 196, 199, 205, 204, 202, 200],
  Knight: [133, 134, 128, 132, 135, 130, 131, 129],
  Blade: [138, 140, 137, 139, 141, 143, 136, 142],
  Ringmaster: [146, 145, 149, 147, 148, 144, 150, 151],
  Billposter: [152, 156, 154, 157, 153, 158, 155, 159],
  Elementor: [168, 174, 180, 171, 177, 170, 176, 182, 173, 179, 183, 185, 184, 186, 169, 175, 181, 172, 178],
  Psykeeper: [160, 162, 165, 161, 164, 166, 163, 167],
  Jester: [208, 209, 213, 207, 211, 210, 214, 212],
  Ranger: [216, 217, 219, 215, 218, 221, 222, 220],
};

type Segment = readonly [readonly [number, number], readonly [number, number]];
const segments = (points: ReadonlyArray<readonly [number, number]>): Segment[] =>
  points.slice(1).map((point, i) => [points[i]!, point] as const);
/** Whether the axis-aligned segment meets the box (`grow` px bigger each way) inside it. */
function throughBox([[x1, y1], [x2, y2]]: Segment, box: { left: number; top: number }, size: number, grow: number): boolean {
  const [lx, hx, ly, hy] = [Math.min(x1, x2), Math.max(x1, x2), Math.min(y1, y2), Math.max(y1, y2)];
  return hx > box.left - grow && lx < box.left + size + grow && hy > box.top - grow && ly < box.top + size + grow;
}
/** Whether two axis-aligned segments meet (touching counts). */
function meet([[a1, b1], [a2, b2]]: Segment, [[c1, d1], [c2, d2]]: Segment): boolean {
  const e = 0.01;
  return Math.max(a1, a2) >= Math.min(c1, c2) - e && Math.max(c1, c2) >= Math.min(a1, a2) - e
    && Math.max(b1, b2) >= Math.min(d1, d2) - e && Math.max(d1, d2) >= Math.min(b1, b2) - e;
}

function checkTree(name: string, tree: TreeLayout, metrics: TreeMetrics): void {
  const ids = TREES[name]!;
  // an arrow for every need inside the tree, none other
  const expected = ids.flatMap((id) => needs(id).filter((need) => ids.includes(need)).map((need) => `${need}>${id}`)).sort();
  expect(tree.links.map((link) => `${link.from}>${link.to}`).sort(), name).toEqual(expected);
  const rim = (5 * metrics.icon) / 40 / 2;
  for (const link of tree.links) {
    for (const segment of segments(link.points)) {
      for (const [id, box] of tree.places) {
        // through no icon: its own two not even by the arrow's width, the others with room to spare
        const ends = id === link.from || id === link.to;
        expect(throughBox(segment, box, metrics.icon, ends ? 0 : rim), `${name} ${link.from}>${link.to} through ${id}`).toBe(false);
      }
    }
    // no two arrows of other skills at both ends touch: nothing reads as a need that is not
    for (const other of tree.links) {
      if (other.from === link.from || other.to === link.to) continue;
      const touch = segments(link.points).some((a) => segments(other.points).some((b) => meet(a, b)));
      expect(touch, `${name} ${link.from}>${link.to} meets ${other.from}>${other.to}`).toBe(false);
    }
  }
}

describe('skillTree (2026-12-07, skill tabs)', () => {
  it("reads GetSkillPoint's places as columns and half rows", () => {
    // the Ringmaster's: Protect, Holy Cross, Gvurtialla in the first column; Geburah Tiphreth half a row down, Merkaba two
    expect(Object.fromEntries(cellsOf(TREES.Ringmaster!))).toEqual({
      146: { col: 0, row: 0 }, 145: { col: 0, row: 1 }, 149: { col: 0, row: 2 }, 147: { col: 1, row: 0 }, 148: { col: 1, row: 1 },
      144: { col: 1, row: 2 }, 150: { col: 2, row: 0.5 }, 151: { col: 2, row: 2 },
    });
    expect(cellsOf([1, 2, 3]).get(3)).toEqual({ col: 2, row: 0 });
    expect(cellsOf([999]).size).toBe(0);
  });

  it('spaces the columns as the room allows, between the least and the most step, the rows evenly', () => {
    const narrow = layoutTree(TREES.Assist!, needs, PC_TREE, 0);
    expect([narrow.step, narrow.width, narrow.height]).toEqual([48, 4 * 48 + 27, 3 * 38 + 27]);
    expect(layoutTree(TREES.Mercenary!, needs, PC_TREE, 220).step).toBe(56);
    expect(layoutTree(TREES.Assist!, needs, PC_TREE, 220).step).toBe(48);
    expect(layoutTree(TREES.Ringmaster!, needs, PHONE_TREE, 300).places.get(150)).toEqual({ left: 2 * 84, top: 27 });
  });

  for (const [metrics, device] of [[PC_TREE, 'PC'], [PHONE_TREE, 'phone']] as const) {
    it(`every job's arrows on the ${device}: one for each need in the tree, through no icon, none joining others`, () => {
      for (const name of Object.keys(TREES)) {
        checkTree(name, layoutTree(TREES[name]!, needs, metrics, 0), metrics);
        checkTree(name, layoutTree(TREES[name]!, needs, metrics, 1000), metrics);
      }
    });
  }

  it("the Elementor's Earthquake reaches Avalanche round the far side of its column (V15's Back_Ele.tga)", () => {
    const tree = layoutTree(TREES.Elementor!, needs, PHONE_TREE, 0);
    const link = tree.links.find((l) => l.from === 176 && l.to === 186)!;
    const avalanche = tree.places.get(186)!;
    // it ends at Avalanche's right side, pointing left
    expect(link.points[link.points.length - 1]).toEqual([avalanche.left + 40 + 2, avalanche.top + 20]);
    expect(link.points[link.points.length - 2]![0]).toBeGreaterThan(avalanche.left + 40);
    // the brackets into Meteo Shower and Sand Storm in two lanes
    const lane = (from: number, to: number) => tree.links.find((l) => l.from === from && l.to === to)!.points[1]![0];
    expect(lane(170, 183)).toBe(lane(176, 183));
    expect(lane(176, 185)).toBe(lane(182, 185));
    expect(lane(176, 185)).toBeGreaterThan(lane(176, 183));
  });

  it('a lone skill, or none, is a tree with no arrows', () => {
    expect(layoutTree([4], needs, PC_TREE)).toMatchObject({ width: 27, height: 27, links: [] });
    expect(layoutTree([], needs, PC_TREE)).toMatchObject({ width: 0, height: 0, links: [] });
  });
});
