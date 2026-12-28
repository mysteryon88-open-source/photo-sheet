const PAPER_SIZES = {
  "9x13": [90, 130],
  "10x15": [100, 150],
  "13x18": [130, 180],
  "15x21": [150, 210],
  "20x30": [200, 300],
  a4: [210, 297],
  a3: [297, 420]
};
const MIN_PHOTO_SIZE_MM = 5;
const PHOTO_PRESETS = {
  mini: [54, 86, 54, 86],
  wide: [108, 86, 108, 86],
  miniFrame: [54, 86, 46, 62],
  wideFrame: [108, 86, 99, 62]
};

export function resolvePaper(paperId, orientation) {
  const dimensions = PAPER_SIZES[paperId];
  if (!dimensions) throw new Error("INVALID_PAPER");

  const [short, long] = [...dimensions].sort((a, b) => a - b);
  return orientation === "landscape"
    ? { widthMm: long, heightMm: short }
    : { widthMm: short, heightMm: long };
}

export function getPhotoIndexAtPoint(cells, x, y) {
  const cell = cells.find(item => x >= item.x && x <= item.x + item.width && y >= item.y && y <= item.y + item.height);
  return cell?.photoIndex ?? -1;
}

export function getPhotoIndexFromViewportPoint(cells, viewport, canvas, point) {
  const left = viewport.left + canvas.clientLeft;
  const top = viewport.top + canvas.clientTop;
  if (
    canvas.clientWidth <= 0 || canvas.clientHeight <= 0 ||
    point.x < left || point.x > left + canvas.clientWidth ||
    point.y < top || point.y > top + canvas.clientHeight
  ) return -1;

  return getPhotoIndexAtPoint(
    cells,
    (point.x - left) * canvas.width / canvas.clientWidth,
    (point.y - top) * canvas.height / canvas.clientHeight
  );
}

export function buildSheetPlan({
  paper,
  dpi,
  marginMm,
  gapMm,
  gridMode,
  columns,
  rows,
  photoWidthMm,
  photoHeightMm,
  photoFit,
  photoCount,
  allowOverflow = false
}) {
  const scale = Number(dpi) / 25.4;
  const margin = Math.max(0, Number(marginMm));
  const gap = Math.max(0, Number(gapMm));
  const availableWidth = paper.widthMm - margin * 2;
  const availableHeight = paper.heightMm - margin * 2;
  if (
    !Number.isFinite(scale) || scale <= 0 ||
    !Number.isFinite(margin) || !Number.isFinite(gap) ||
    availableWidth <= 0 || availableHeight <= 0 || photoCount < 1
  ) {
    throw new Error("INVALID_LAYOUT");
  }

  let grid;
  let fixedCellWidthMm = null;
  let fixedCellHeightMm = null;
  const preset = Object.hasOwn(PHOTO_PRESETS, gridMode) ? PHOTO_PRESETS[gridMode] : null;
  if (gridMode === "fixed" || preset) {
    fixedCellWidthMm = preset ? preset[0] : Number(photoWidthMm);
    fixedCellHeightMm = preset ? preset[1] : Number(photoHeightMm);
    if (
      !Number.isFinite(fixedCellWidthMm) || fixedCellWidthMm < MIN_PHOTO_SIZE_MM ||
      !Number.isFinite(fixedCellHeightMm) || fixedCellHeightMm < MIN_PHOTO_SIZE_MM
    ) throw new Error("INVALID_PHOTO_SIZE");
    grid = [
      getFittingCellCount(availableWidth, fixedCellWidthMm, gap),
      getFittingCellCount(availableHeight, fixedCellHeightMm, gap)
    ];
  } else if (gridMode === "custom") {
    grid = [toGridSize(columns), toGridSize(rows)];
  } else {
    grid = getAutoGrid(photoCount, availableWidth / availableHeight);
    if ((grid[0] - 1) * gap >= availableWidth || (grid[1] - 1) * gap >= availableHeight) {
      // A positive cell must leave strictly fewer gaps than availableSize / gap.
      const maxColumns = Math.ceil(availableWidth / gap);
      const maxRows = Math.ceil(availableHeight / gap);
      const columns = Math.min(maxColumns, Math.max(grid[0], Math.ceil(photoCount / maxRows)));
      grid = [columns, Math.ceil(photoCount / columns)];
    }
  }

  const [columnCount, rowCount] = grid;
  if (columnCount < 1 || rowCount < 1) throw new Error("CELLS_DO_NOT_FIT");
  const slotCount = columnCount * rowCount;
  if (!allowOverflow && photoCount > 1 && slotCount < photoCount) {
    const error = new Error("GRID_TOO_SMALL");
    error.capacity = slotCount;
    error.selected = photoCount;
    throw error;
  }

  const cellWidthMm = fixedCellWidthMm ?? (availableWidth - (columnCount - 1) * gap) / columnCount;
  const cellHeightMm = fixedCellHeightMm ?? (availableHeight - (rowCount - 1) * gap) / rowCount;
  if (cellWidthMm <= 0 || cellHeightMm <= 0) throw new Error("CELLS_DO_NOT_FIT");
  const occupiedWidthMm = columnCount * cellWidthMm + (columnCount - 1) * gap;
  const occupiedHeightMm = rowCount * cellHeightMm + (rowCount - 1) * gap;
  const startXmm = margin + (availableWidth - occupiedWidthMm) / 2;
  const startYmm = margin + (availableHeight - occupiedHeightMm) / 2;

  const filledCellCount = photoCount === 1 ? slotCount : Math.min(photoCount, slotCount);
  const cells = Array.from({ length: filledCellCount }, (_, index) => {
    const column = index % columnCount;
    const row = Math.floor(index / columnCount);
    const xMm = startXmm + column * (cellWidthMm + gap);
    const yMm = startYmm + row * (cellHeightMm + gap);
    return {
      x: xMm * scale,
      y: yMm * scale,
      width: cellWidthMm * scale,
      height: cellHeightMm * scale,
      photoIndex: photoCount === 1 ? 0 : index
    };
  });

  return {
    widthPx: Math.round(paper.widthMm * scale),
    heightPx: Math.round(paper.heightMm * scale),
    paperWidthMm: paper.widthMm,
    paperHeightMm: paper.heightMm,
    dpi: Number(dpi),
    columns: columnCount,
    rows: rowCount,
    cells,
    scale,
    marginMm: margin,
    gapMm: gap,
    photoFit: photoFit === "contain" ? "contain" : "cover",
    photoFrameMm: preset ? { left: (preset[0] - preset[2]) / 2, top: (preset[0] - preset[2]) / 2, width: preset[2], height: preset[3] } : null,
    overflowCount: Math.max(0, photoCount - slotCount)
  };
}

export function fitSheetPlanToPixels(plan, maxPixels) {
  const width = Number(plan?.widthPx);
  const height = Number(plan?.heightPx);
  const limit = Number(maxPixels);
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0 || !Number.isFinite(limit) || limit <= 0) {
    throw new Error("INVALID_PREVIEW_LIMIT");
  }

  const pixelCount = width * height;
  if (pixelCount <= limit) return plan;

  const factor = Math.sqrt(limit / pixelCount);
  return {
    ...plan,
    widthPx: Math.max(1, Math.floor(width * factor)),
    heightPx: Math.max(1, Math.floor(height * factor)),
    scale: plan.scale * factor,
    cells: plan.cells.map(cell => ({
      ...cell,
      x: cell.x * factor,
      y: cell.y * factor,
      width: cell.width * factor,
      height: cell.height * factor
    }))
  };
}

export function getCutMarkSegments(cells, length, touchingColumns = 0) {
  return cells.flatMap(({ x, y, width, height }, index) => {
    const right = x + width;
    const bottom = y + height;
    const marks = [];
    // At a shared corner, a stroke must clear both cells along its path.
    const last = index === cells.length - 1;
    const leftEdge = !touchingColumns || index % touchingColumns === 0;
    const rightEdge = !touchingColumns || (index + 1) % touchingColumns === 0;
    if (leftEdge) {
      marks.push([x - length, y, x, y], [x - length, bottom, x, bottom]);
    }
    if (rightEdge || (last && index < touchingColumns)) marks.push([right, y, right + length, y]);
    if (rightEdge || last) marks.push([right, bottom, right + length, bottom]);
    if (!touchingColumns || index < touchingColumns) {
      marks.push([x, y - length, x, y], [right, y - length, right, y]);
    }
    const below = index + touchingColumns;
    if (!touchingColumns || below >= cells.length) {
      if (leftEdge || below > cells.length) marks.push([x, bottom, x, bottom + length]);
      marks.push([right, bottom, right, bottom + length]);
    }
    return marks;
  });
}

function getAutoGrid(count, paperAspect) {
  const landscape = paperAspect > 1;
  if (count === 1) return [1, 1];
  if (count === 2) return landscape ? [2, 1] : [1, 2];
  if (count <= 4) return [2, 2];
  if (count <= 6) return landscape ? [3, 2] : [2, 3];
  if (count <= 8) return landscape ? [4, 2] : [2, 4];
  if (count === 9) return [3, 3];
  if (count <= 12) return landscape ? [4, 3] : [3, 4];

  let best = null;
  for (let columnCount = 1; columnCount <= count; columnCount++) {
    const rowCount = Math.ceil(count / columnCount);
    const emptyCount = columnCount * rowCount - count;
    const aspectError = Math.abs(Math.log((columnCount / rowCount) / paperAspect));
    const score = aspectError + emptyCount / count * 0.5;
    if (!best || score < best.score) best = { columns: columnCount, rows: rowCount, score };
  }
  return [best.columns, best.rows];
}

function getFittingCellCount(availableSize, cellSize, gap) {
  const ratio = (availableSize + gap) / (cellSize + gap);
  const nearestInteger = Math.round(ratio);
  return Math.abs(ratio - nearestInteger) <= Math.max(1, Math.abs(ratio)) * 1e-12
    ? nearestInteger
    : Math.floor(ratio);
}

function toGridSize(value) {
  const size = Number(value);
  if (!Number.isInteger(size) || size < 1 || size > 100) throw new Error("INVALID_GRID_SIZE");
  return size;
}
