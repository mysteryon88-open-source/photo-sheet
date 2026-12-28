# Photo Sheet

Create print-ready photo sheets directly in your browser. Arrange images, choose the paper and exact photo size or grid, then export to PNG, JPG, or PDF.

> Photos never leave your device. Photo Sheet has no server, uploads, tracking, runtime dependencies, or installation step.

## Highlights

- Works locally and remains fully offline.
- Accepts JPG, PNG, WEBP, and BMP images.
- Supports common photo-paper sizes plus A4 and A3, in portrait or landscape orientation.
- Builds automatic layouts, exact-size photo layouts, or custom grids with adjustable margins and spacing.
- Fits as many exact-size photos as possible on the selected paper and centres the occupied grid.
- Repeats a single photo across the grid or arranges any number of different photos that fit on the sheet.
- Reorders photos directly on the sheet by dragging.
- Rotates, flips, removes, and adds photos from the sheet context menu.
- Adds optional crop marks.
- Exports print-ready PNG, JPG, and single-page PDF files with the selected physical size and DPI.
- Prints directly from the browser.
- On narrow screens, **View sheet ↓** brings the preview into view and moves keyboard focus to it.

## Quick start

1. Download or clone the repository.
2. Open `index.html` in a modern browser.

That is all.

## How to use

1. Choose or drop one or more photos onto the sheet.
2. Select the paper size, orientation, and DPI.
3. Use the automatic layout, enter the desired printed cell width and height, or switch to a custom grid. In cell-size mode, choose whether to fit each photo entirely or fill the cell with cropping.
4. Adjust the margins, spacing, and crop marks.
5. Drag photos on the sheet to change their print order.
6. Right-click a photo to rotate, flip, or remove it.
7. Choose PNG, JPG, or PDF and save the result, or print at **100% / Actual size**.

With one selected image, a custom grid fills every cell with a copy of that image. With multiple images, unused custom-grid cells remain empty.

### Keyboard controls

- `Tab` / `Shift` + `Tab` — select the next or previous cell while the sheet has focus.
- Arrow keys — move the crop in Cover mode.
- `Alt` + `Left` / `Right` — move the selected photo.
- `Shift` + `F10` — open the context menu.
- `Escape` — close the context menu and return focus to the sheet.

## Tests

Run `npm test` to check the offline bundle and run the unit tests. For the separate offline browser checks, run `node tests/browser.mjs` with Chrome installed and the `playwright` package available to Node.

The browser checks inspect the PNG from the download link in memory, including its dimensions, density and both photo copies. Run `node tests/browser.mjs --download` to also let Chrome write the file and compare the completed download byte for byte. This reads the browser’s file directly and avoids a second copy. Slow storage can delay the disk check after the sheet is ready.

## Limits

- PDF export currently creates one page.
- Up to three photos decode at once. A new selection waits for any running decodes to finish and skips the remaining photos in the previous queue.
- Above 240 megapixels the preview stays editable. Lower the DPI or select a smaller paper size to enable saving and printing.
- Very large paper and DPI combinations use a reduced-resolution preview while saving and printing still render at the selected DPI. Full-resolution output can take longer or fail if the browser runs out of memory.
