import { assert } from 'chai';
import { addStage, Konva } from './test-utils.ts';

// ---------------------------------------------------------------------------
// The table holds four 8x6 seals side by side. Each seal occupies a 12-wide
// cell, with its own top-left corner at (2, 2) inside that cell.
// ---------------------------------------------------------------------------
const CELL_WIDTH = 12;
const SEAL_WIDTH = 8;
const SEAL_HEIGHT = 6;
const TABLE_WIDTH = CELL_WIDTH * 4; // 48
const TABLE_HEIGHT = 10;
const THRESHOLD = 0.5;

const RED: [number, number, number, number] = [255, 0, 0, 255];
const GREEN: [number, number, number, number] = [0, 255, 0, 255];
const TRANSPARENT: [number, number, number, number] = [0, 0, 0, 0];

// centre of each seal in table-image coordinates
const SEAL_CENTERS = [0, 1, 2, 3].map((cell) => ({
  x: cell * CELL_WIDTH + 2 + 3,
  y: 2 + 2,
}));

function createTableImageData() {
  const context = Konva.Util.createCanvasElement().getContext('2d')!;
  const imageData = context.createImageData(TABLE_WIDTH, TABLE_HEIGHT);
  const fills: Array<[number, number, number]> = [
    [255, 0, 0], // pure red seal
    [0, 255, 0], // pure green seal
    [255, 0, 255], // magenta-ground seal
    [102, 51, 51], // dark ink
  ];

  for (let cell = 0; cell < 4; cell++) {
    for (let y = 2; y < 2 + SEAL_HEIGHT; y++) {
      for (let x = 2; x < 2 + SEAL_WIDTH; x++) {
        const px = cell * CELL_WIDTH + x;
        let [r, g, b] = fills[cell];
        if (
          cell === 2 &&
          // right half of the magenta seal stays light magenta
          x >= 2 + SEAL_WIDTH / 2
        ) {
          [r, g, b] = [255, 100, 255];
        }
        imageData.data.set([r, g, b, 255], (y * TABLE_WIDTH + px) * 4);
      }
    }
  }
  return imageData;
}

function tableCanvas(imageData: ImageData) {
  const canvas = Konva.Util.createCanvasElement();
  canvas.width = TABLE_WIDTH;
  canvas.height = TABLE_HEIGHT;
  canvas.getContext('2d')!.putImageData(imageData, 0, 0);
  return canvas;
}

function runClearColors(imageData: ImageData, threshold = THRESHOLD) {
  const node = new Konva.Rect();
  node.threshold(threshold);
  Konva.Filters.ClearColors.call(node, imageData);
  return imageData;
}

function pixelAt(imageData: ImageData, x: number, y: number) {
  return Array.from(
    imageData.data.slice(
      (y * imageData.width + x) * 4,
      (y * imageData.width + x) * 4 + 4
    )
  );
}

// pixels that still render after the filter; the source of truth for both
// hit-testing strategies
function opaqueMaskOf(imageData: ImageData) {
  const mask = new Uint8Array(imageData.width * imageData.height);
  for (let p = 0; p < mask.length; p++) {
    mask[p] = imageData.data[p * 4 + 3] > 0 ? 1 : 0;
  }
  return mask;
}

// strategy 1: every click reads the filtered image again
function hitByReadingPixels(
  imageData: ImageData,
  x: number,
  y: number
): boolean {
  if (x < 0 || y < 0 || x >= imageData.width || y >= imageData.height) {
    return false;
  }
  return imageData.data[(y * imageData.width + x) * 4 + 3] > 0;
}

// strategy 2: collect the still-clickable ranges once, when the filter runs
function collectRanges(mask: Uint8Array, width: number, height: number) {
  const ranges: Array<{ x: number; y: number; width: number; height: number }> =
    [];
  const seen = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      if (!mask[start] || seen[start]) continue;
      let runWidth = 0;
      while (x + runWidth < width && mask[start + runWidth]) {
        seen[start + runWidth] = 1;
        runWidth++;
      }
      // extend the horizontal run down while the rows match exactly
      let runHeight = 1;
      while (
        y + runHeight < height &&
        mask
          .slice(
            (y + runHeight) * width + x,
            (y + runHeight) * width + x + runWidth
          )
          .every((v) => v === 1)
      ) {
        for (let dx = 0; dx < runWidth; dx++) {
          seen[(y + runHeight) * width + x + dx] = 1;
        }
        runHeight++;
      }
      ranges.push({ x, y, width: runWidth, height: runHeight });
      x += runWidth - 1;
    }
  }
  return ranges;
}

function hitByRanges(
  ranges: Array<{ x: number; y: number; width: number; height: number }>,
  x: number,
  y: number
): boolean {
  return ranges.some(
    (r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height
  );
}

describe('Konva.Filters.ClearColors', function () {
  it('leaves pure red and pure green with 48 opaque pixels before filtering', function () {
    const imageData = createTableImageData();
    let redOpaque = 0;
    let greenOpaque = 0;
    for (let y = 2; y < 2 + SEAL_HEIGHT; y++) {
      for (let x = 2; x < 2 + SEAL_WIDTH; x++) {
        if (imageData.data[(y * TABLE_WIDTH + x) * 4 + 3] > 0) redOpaque++;
        const gx = CELL_WIDTH + x;
        if (imageData.data[(y * TABLE_WIDTH + gx) * 4 + 3] > 0) greenOpaque++;
      }
    }
    assert.equal(redOpaque, 48);
    assert.equal(greenOpaque, 48);
  });

  it('turns pure red fully transparent and keeps it unclickable', function () {
    const imageData = runClearColors(createTableImageData());
    for (let y = 2; y < 2 + SEAL_HEIGHT; y++) {
      for (let x = 2; x < 2 + SEAL_WIDTH; x++) {
        assert.deepEqual(pixelAt(imageData, x, y), TRANSPARENT);
      }
    }
    const center = SEAL_CENTERS[0];
    assert.equal(hitByReadingPixels(imageData, center.x, center.y), false);
  });

  it('keeps pure green at 0,255,0,255 and still clickable', function () {
    const imageData = runClearColors(createTableImageData());
    const center = SEAL_CENTERS[1];
    assert.deepEqual(pixelAt(imageData, center.x, center.y), GREEN);
    assert.equal(hitByReadingPixels(imageData, center.x, center.y), true);
  });

  it('clears the magenta ground but keeps light magenta at 255,100,255,255', function () {
    const imageData = runClearColors(createTableImageData());
    // magenta left half of the third seal is transparent ...
    const magentaPoint = { x: 2 * CELL_WIDTH + 2 + 1, y: 2 + 2 };
    assert.deepEqual(
      pixelAt(imageData, magentaPoint.x, magentaPoint.y),
      [0, 0, 0, 0]
    );
    // ... while the light-magenta right half keeps every channel
    const lightPoint = { x: 2 * CELL_WIDTH + 2 + 6, y: 2 + 2 };
    assert.deepEqual(
      pixelAt(imageData, lightPoint.x, lightPoint.y),
      [255, 100, 255, 255]
    );
    assert.equal(
      hitByReadingPixels(imageData, magentaPoint.x, magentaPoint.y),
      false
    );
    assert.equal(
      hitByReadingPixels(imageData, lightPoint.x, lightPoint.y),
      true
    );
  });

  it('presses the dark ink to pure black through the per-channel fallback', function () {
    const imageData = runClearColors(createTableImageData());
    const center = SEAL_CENTERS[3];
    assert.deepEqual(pixelAt(imageData, center.x, center.y), [0, 0, 0, 255]);
    assert.equal(hitByReadingPixels(imageData, center.x, center.y), true);
  });

  it('keeps the four seals distinguishable: green and light magenta never collapse', function () {
    const imageData = runClearColors(createTableImageData());
    const green = pixelAt(imageData, SEAL_CENTERS[1].x, SEAL_CENTERS[1].y);
    const lightMagenta = pixelAt(imageData, 2 * CELL_WIDTH + 2 + 6, 2 + 2);
    assert.deepEqual(green, [0, 255, 0, 255]);
    assert.deepEqual(lightMagenta, [255, 100, 255, 255]);
  });

  it('ignores already transparent padding instead of keying it again', function () {
    const imageData = runClearColors(createTableImageData());
    assert.deepEqual(pixelAt(imageData, 0, 0), [0, 0, 0, 0]);
    assert.deepEqual(
      pixelAt(imageData, TABLE_WIDTH - 1, TABLE_HEIGHT - 1),
      [0, 0, 0, 0]
    );
  });

  it('both hit-testing strategies agree on every table pixel', function () {
    const imageData = runClearColors(createTableImageData());
    const ranges = collectRanges(
      opaqueMaskOf(imageData),
      TABLE_WIDTH,
      TABLE_HEIGHT
    );
    for (let y = 0; y < TABLE_HEIGHT; y++) {
      for (let x = 0; x < TABLE_WIDTH; x++) {
        assert.equal(
          hitByReadingPixels(imageData, x, y),
          hitByRanges(ranges, x, y),
          `strategies disagree at ${x},${y}`
        );
      }
    }
  });

  it('re-collected ranges stop matching the red and magenta seats', function () {
    const imageData = runClearColors(createTableImageData());
    const ranges = collectRanges(
      opaqueMaskOf(imageData),
      TABLE_WIDTH,
      TABLE_HEIGHT
    );
    assert.equal(
      hitByRanges(ranges, SEAL_CENTERS[0].x, SEAL_CENTERS[0].y),
      false,
      'red seat misses'
    );
    assert.equal(
      hitByRanges(ranges, 2 * CELL_WIDTH + 2 + 1, 2 + 2),
      false,
      'magenta ground misses'
    );
    assert.equal(
      hitByRanges(ranges, SEAL_CENTERS[1].x, SEAL_CENTERS[1].y),
      true,
      'green seal hits'
    );
    assert.equal(
      hitByRanges(ranges, SEAL_CENTERS[3].x, SEAL_CENTERS[3].y),
      true,
      'ink hits'
    );
  });

  it('stale ranges keep hitting a yielded seat; re-collecting removes the lag', function () {
    // ranges collected from the table BEFORE the filter
    const staleRanges = collectRanges(
      opaqueMaskOf(createTableImageData()),
      TABLE_WIDTH,
      TABLE_HEIGHT
    );
    // the filter then runs (a threshold change re-runs it) and red yields
    const filtered = runClearColors(createTableImageData());
    const red = SEAL_CENTERS[0];

    // reading pixels on every click tracks the new image with no lag
    assert.equal(hitByReadingPixels(filtered, red.x, red.y), false);
    // ranges that were not re-collected still describe the old rectangle
    assert.equal(hitByRanges(staleRanges, red.x, red.y), true);

    // re-collect from the filtered image and the lag is gone
    const freshRanges = collectRanges(
      opaqueMaskOf(filtered),
      TABLE_WIDTH,
      TABLE_HEIGHT
    );
    assert.equal(hitByRanges(freshRanges, red.x, red.y), false);
    // the seals still in use remain clickable after the re-collection
    assert.equal(
      hitByRanges(freshRanges, SEAL_CENTERS[1].x, SEAL_CENTERS[1].y),
      true
    );
    assert.equal(
      hitByRanges(freshRanges, SEAL_CENTERS[3].x, SEAL_CENTERS[3].y),
      true
    );
  });

  it('documents the four ways pixels and ranges can drift out of sync', function () {
    // 1. ranges only: image still pure red, so the seat stays visible
    const rangesOnly = createTableImageData();
    assert.deepEqual(
      pixelAt(rangesOnly, SEAL_CENTERS[0].x, SEAL_CENTERS[0].y),
      RED
    );
    const emptyRanges = collectRanges(
      new Uint8Array(TABLE_WIDTH * TABLE_HEIGHT),
      TABLE_WIDTH,
      TABLE_HEIGHT
    );
    // the visible red pixel reads as opaque even though ranges say "gone"
    assert.equal(
      hitByReadingPixels(rangesOnly, SEAL_CENTERS[0].x, SEAL_CENTERS[0].y),
      true
    );
    assert.equal(
      hitByRanges(emptyRanges, SEAL_CENTERS[0].x, SEAL_CENTERS[0].y),
      false
    );

    // 2. pixels only: red is transparent but the pre-filter rectangle remains
    const pixelsOnly = runClearColors(createTableImageData());
    const oldRectangle = { x: 2, y: 2, width: SEAL_WIDTH, height: SEAL_HEIGHT };
    assert.equal(
      hitByReadingPixels(pixelsOnly, SEAL_CENTERS[0].x, SEAL_CENTERS[0].y),
      false
    );
    assert.equal(
      hitByRanges([oldRectangle], SEAL_CENTERS[0].x, SEAL_CENTERS[0].y),
      true
    );

    // 3. both kept: a yielded seal's stale range overlaps the ink and, being
    //    resolved first, hides the ink's pure black from clicks
    const filtered = runClearColors(createTableImageData());
    const inkCenter = SEAL_CENTERS[3];
    assert.equal(
      hitByReadingPixels(filtered, inkCenter.x, inkCenter.y),
      true,
      'the ink itself is still opaque'
    );
    // the red seal used to sit on top of the ink seat; its old rectangle was
    // collected before the filter and never re-collected
    const staleRedRange = {
      x: inkCenter.x - 1,
      y: inkCenter.y - 1,
      width: 3,
      height: 3,
    };
    assert.equal(
      hitByRanges([staleRedRange], inkCenter.x, inkCenter.y),
      true,
      'the stale range intercepts the click before the ink is consulted'
    );

    // 4. neither: red remains 255,0,0,255 and remains clickable
    const untouched = createTableImageData();
    assert.deepEqual(
      pixelAt(untouched, SEAL_CENTERS[0].x, SEAL_CENTERS[0].y),
      RED
    );
    assert.equal(
      hitByReadingPixels(untouched, SEAL_CENTERS[0].x, SEAL_CENTERS[0].y),
      true
    );
  });

  it('integrates with cache(), filters() and stage hit testing end to end', function () {
    const stage = addStage({ width: TABLE_WIDTH, height: TABLE_HEIGHT });
    const layer = new Konva.Layer();
    const canvas = tableCanvas(createTableImageData());
    const table = new Konva.Image({
      image: canvas,
      width: TABLE_WIDTH,
      height: TABLE_HEIGHT,
    });

    layer.add(table);
    stage.add(layer);

    // cache first, filter second, as the workflow requires
    table.cache({ x: 0, y: 0, width: TABLE_WIDTH, height: TABLE_HEIGHT });
    table.filters([Konva.Filters.ClearColors]);
    table.threshold(THRESHOLD);
    layer.draw();

    const filteredCanvas = table._getCachedSceneCanvas();
    const filteredContext = filteredCanvas.getContext();
    const expectPixel = (x: number, y: number, expected: number[]) => {
      assert.deepEqual(
        Array.from(filteredContext.getImageData(x, y, 1, 1).data),
        expected
      );
    };

    // reading order: red, green, light magenta, ink - channels and hit together
    const red = SEAL_CENTERS[0];
    expectPixel(red.x, red.y, [0, 0, 0, 0]);
    // before the filtered alpha is baked into the hit graph, the cached hit
    // canvas still spans the pre-filter rectangle: the "stale range" failure
    assert.equal(stage.getIntersection({ x: red.x, y: red.y }), table);

    // bake the filtered alpha into the hit graph once; clicks afterwards never
    // re-read pixels yet still miss the yielded seats
    table.drawHitFromCache(127);
    layer.draw();
    assert.equal(stage.getIntersection({ x: red.x, y: red.y }), null);

    const green = SEAL_CENTERS[1];
    expectPixel(green.x, green.y, [0, 255, 0, 255]);
    assert.equal(stage.getIntersection({ x: green.x, y: green.y }), table);

    const lightMagenta = { x: 2 * CELL_WIDTH + 2 + 6, y: 2 + 2 };
    expectPixel(lightMagenta.x, lightMagenta.y, [255, 100, 255, 255]);
    assert.equal(
      stage.getIntersection({ x: lightMagenta.x, y: lightMagenta.y }),
      table
    );

    const ink = SEAL_CENTERS[3];
    expectPixel(ink.x, ink.y, [0, 0, 0, 255]);
    assert.equal(stage.getIntersection({ x: ink.x, y: ink.y }), table);

    // clicking the blank padding counts as the yielded seat giving way
    assert.equal(stage.getIntersection({ x: 0, y: 0 }), null);

    // the magenta ground is also gone while its light-magenta half remains
    const magenta = { x: 2 * CELL_WIDTH + 2 + 1, y: 2 + 2 };
    expectPixel(magenta.x, magenta.y, [0, 0, 0, 0]);
    assert.equal(stage.getIntersection({ x: magenta.x, y: magenta.y }), null);

    stage.destroy();
  });

  it('re-runs the filter when the threshold changes after caching', function () {
    const stage = addStage({ width: TABLE_WIDTH, height: TABLE_HEIGHT });
    const layer = new Konva.Layer();
    const table = new Konva.Image({
      image: tableCanvas(createTableImageData()),
      width: TABLE_WIDTH,
      height: TABLE_HEIGHT,
    });
    layer.add(table);
    stage.add(layer);
    table.cache({ x: 0, y: 0, width: TABLE_WIDTH, height: TABLE_HEIGHT });
    table.filters([Konva.Filters.ClearColors]);
    table.threshold(THRESHOLD);
    layer.draw();
    assert.equal(table._filterUpToDate, true);

    // level 53.55: red 102 survives the per-channel fallback while green and
    // blue (51) drop, whereas the keyed red stays transparent at any threshold
    table.threshold(0.21);
    assert.equal(table._filterUpToDate, false);
    layer.draw();
    assert.equal(table._filterUpToDate, true);

    const context = table._getCachedSceneCanvas().getContext();
    const red = SEAL_CENTERS[0];
    assert.deepEqual(
      Array.from(context.getImageData(red.x, red.y, 1, 1).data),
      [0, 0, 0, 0]
    );
    const ink = SEAL_CENTERS[3];
    assert.deepEqual(
      Array.from(context.getImageData(ink.x, ink.y, 1, 1).data),
      [255, 0, 0, 255]
    );

    // back at 0.5 every ink channel (102, 51, 51) is below the 127.5 level,
    // so the same ink presses down to pure black
    table.threshold(THRESHOLD);
    layer.draw();
    assert.deepEqual(
      Array.from(context.getImageData(ink.x, ink.y, 1, 1).data),
      [0, 0, 0, 255]
    );

    stage.destroy();
  });
});
