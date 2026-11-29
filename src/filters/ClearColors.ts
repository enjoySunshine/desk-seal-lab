import type { Filter } from '../Node.ts';

/**
 * Opaque RGB colours that the {@link Konva.Filters.ClearColors} filter turns
 * fully transparent, matched exactly on the RGB of an opaque pixel. A stamp
 * that has yielded its seat keys one of these colours, so its pixels stop
 * rendering and stop participating in hit tests.
 */
export const CLEARED_COLORS: ReadonlyArray<readonly [number, number, number]> =
  [
    [255, 0, 0], // pure red
    [255, 0, 255], // magenta ground
  ];

/**
 * Colours that keep every channel untouched, even though a plain per-channel
 * threshold would change them. These are the seals still in use on the table.
 */
export const PRESERVED_COLORS: ReadonlyArray<
  readonly [number, number, number]
> = [
  [0, 255, 0], // pure green
  [255, 100, 255], // light magenta ground
];

function isColor(
  data: Uint8ClampedArray,
  index: number,
  color: readonly [number, number, number]
) {
  return (
    data[index] === color[0] &&
    data[index + 1] === color[1] &&
    data[index + 2] === color[2]
  );
}

/**
 * ClearColors Filter. Retires the seals that have yielded their seat: their
 * exact colours become fully transparent, so the pixels are invisible and no
 * longer hit-test. The seals still in use keep their original colours, and any
 * remaining opaque pixel keeps or drops each RGB channel against the node's
 * `threshold` (default 0.5), leaving its alpha alone.
 *
 * With the default threshold of 0.5:
 * - pure red `255,0,0,255` and magenta `255,0,255,255` become `0,0,0,0`
 * - pure green `0,255,0,255` stays `0,255,0,255`
 * - light magenta `255,100,255,255` stays `255,100,255,255`
 * - dark ink `102,51,51,255` becomes `0,0,0,255`
 * @function
 * @name ClearColors
 * @memberof Konva.Filters
 * @param {Object} imageData
 * @example
 * node.cache();
 * node.filters([Konva.Filters.ClearColors]);
 * node.threshold(0.5);
 */
export const ClearColors: Filter = function (imageData) {
  const level = this.threshold() * 255;
  const data = imageData.data;

  for (let i = 0; i < data.length; i += 4) {
    // already transparent padding keeps its (zero) alpha
    if (data[i + 3] === 0) {
      continue;
    }

    let cleared = false;
    for (let c = 0; c < CLEARED_COLORS.length; c++) {
      if (isColor(data, i, CLEARED_COLORS[c])) {
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 0;
        cleared = true;
        break;
      }
    }
    if (cleared) {
      continue;
    }

    let preserved = false;
    for (let c = 0; c < PRESERVED_COLORS.length; c++) {
      if (isColor(data, i, PRESERVED_COLORS[c])) {
        preserved = true;
        break;
      }
    }
    if (preserved) {
      continue;
    }

    // every other opaque colour is kept or dropped channel by channel
    for (let channel = 0; channel < 3; channel++) {
      data[i + channel] = data[i + channel] < level ? 0 : 255;
    }
  }

  return imageData;
};
