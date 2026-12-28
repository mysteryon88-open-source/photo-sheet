// Run separately with Playwright and Chrome available. The application opens offline.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({ channel: "chrome", timeout: 180000 });
try {
  const session = await browser.newBrowserCDPSession();
  const { processInfo } = await session.send("SystemInfo.getProcessInfo");
  console.log("Node", process.pid, "Chrome", processInfo.find(p => p.type === "browser").id);
  const page = await browser.newPage({ offline: true });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(new URL("../index.html", import.meta.url).href);
  const checks = await page.evaluate(async () => {
    const results = {};
    const stage = document.querySelector(".preview-stage");
    const status = () => document.querySelector("#status").textContent;
    const locked = () => saveFile.disabled && document.querySelector("#print").disabled;
    const ready = () => !saveFile.disabled && !document.querySelector("#print").disabled;
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    async function until(condition) {
      for (let i = 0; i < 500; i++) {
        if (condition()) return;
        await delay(20);
      }
      throw Error("Timeout " + condition + " " + status());
    }
    function send(list, target = files) {
      const dt = new DataTransfer();
      list.forEach(file => dt.items.add(file));
      if (target === files) {
        files.files = dt.files;
        files.dispatchEvent(new Event("change"));
      } else {
        target.dispatchEvent(new DragEvent("drop", { dataTransfer: dt }));
      }
    }
    function set(input, value, type = "input") {
      input.value = value;
      input.dispatchEvent(new Event(type));
    }
    const key = (key, shiftKey = false) => document.activeElement.dispatchEvent(
      new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true })
    );
    const tile = document.createElement("canvas");
    tile.width = tile.height = 64;
    async function photo(color) {
      const ctx = tile.getContext("2d");
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 64, 64);
      return new File([await new Promise(resolve => tile.toBlob(resolve))], color + ".png");
    }
    const red = await photo("red"), blue = await photo("blue");
    const bad = new File(["text"], "bad.txt"), broken = new File(["bad"], "broken.png");
    const pair = async () => { send([red, red]); await until(ready); stage.focus(); };
    await pair();
    const first = stage.ariaLabel;
    key("F10", true);
    key("Escape");
    results.escape = document.activeElement === stage;
    stage.focus();
    key("Tab");
    const second = stage.ariaLabel;
    key("ArrowRight");
    await until(ready);
    results.tab = first !== second && stage.ariaLabel === second;
    key("Tab", true);
    results.shiftTab = stage.ariaLabel === first;
    key("F10", true);
    document.activeElement.click();
    await until(ready);
    results.action = document.activeElement === stage;
    for (const [field, range] of [[marginValue, margin], [gapValue, gap]]) {
      set(field, "5.2");
      const typing = field.value;
      field.dispatchEvent(new Event("change"));
      results[field.id] = typing === "5.2" && field.value === range.value && field.value === "5";
    }
    await until(ready);

    const decode = window.createImageBitmap;
    // Hold the first three decoders across another selection or Clear.
    for (const action of ["replace", "fail", "clear"]) {
      await pair();
      const started = [], held = [];
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      window.createImageBitmap = async (file, options) => {
        started.push(file.name);
        const bitmap = await decode(file, options);
        if (file.name === blue.name) {
          held.push(bitmap);
          await gate;
        }
        return bitmap;
      };
      send([blue, blue, blue, blue]);
      await until(() => held.length === 3);
      if (action === "replace") {
        send([new File([red], "superseded.png")]);
        send([red, red, red]);
      } else if (action === "fail") {
        send([new File([red.slice(0, 32)], "truncated.png")]);
      } else {
        send([red]);
        stage.dispatchEvent(new MouseEvent("contextmenu"));
        document.querySelector("[data-action=clearCanvas]").click();
      }
      await delay(120);
      results[action + "Waits"] = locked() && started.length === 3;
      release();
      await until(() => held.every(bitmap => !bitmap.width));
      if (action !== "clear") await until(ready);
      results[action + "Retired"] = held.length === 3 && !started.includes("superseded.png");
      if (action === "clear") results.queueCleared = preview.hidden && locked() && !status();
      if (action === "replace") results.latestBatch = started.length === 6 && stage.ariaLabel.includes("из 3");
      if (action === "fail") results.keptPrevious = started.includes("truncated.png") && stage.ariaLabel.includes("из 2") && status().includes("Не удалось");
      window.createImageBitmap = decode;
    }
    await pair();

    for (const action of ["dpi", "delete", "unsupported"]) {
      await pair();
      let release, replacement;
      window.createImageBitmap = async (...args) => {
        await new Promise(resolve => { release = resolve; });
        replacement = await decode(...args);
        return replacement;
      };
      send([blue]);
      await until(() => release);
      if (action === "dpi") set(dpi, "150", "change");
      if (action === "delete") key("Delete");
      if (action === "unsupported") send([bad], stage);
      await delay(160);
      await new Promise(requestAnimationFrame);
      results[action + "Locked"] = locked();
      window.createImageBitmap = decode;
      release();
      const pixel = () => preview.getContext("2d").getImageData(preview.width / 2, preview.height / 2, 1, 1).data;
      await until(() => replacement?.width === 0 || (ready() && pixel()[2] === 255));
      results[action + "Replaced"] = ready() && pixel()[2] === 255;
    }

    await pair();
    set(gridMode, "custom", "change");
    set(columns, 1);
    set(rows, 1);
    await until(() => !statusActions.hidden);
    const header = await red.slice(0, 32).arrayBuffer();
    new DataView(header).setUint32(16, 5000000);
    for (const file of [bad, broken, new File([header], "huge.png")]) {
      send([file], drop);
      await until(() => document.querySelector("#status").role === "alert");
      results[file.name] = !statusActions.hidden && locked();
    }
    set(gap, 0);
    set(columns, 101);
    await until(() => preview.hidden || ready());
    results.invalidGrid = preview.hidden && statusActions.hidden && locked();
    set(columns, 1);
    await until(() => !statusActions.hidden);
    send([broken], drop);
    await until(() => document.querySelector("#status").role === "alert");
    if (!statusActions.hidden) {
      trimPhotos.click();
      await until(ready);
    }
    results.trim = ready() && stage.ariaLabel.includes("1 из 1");
    set(gridMode, "auto", "change");
    await until(ready);

    const raf = window.requestAnimationFrame;
    let resume;
    window.requestAnimationFrame = callback => { resume = callback; };
    send([broken]);
    await until(() => resume);
    stage.dispatchEvent(new MouseEvent("contextmenu"));
    document.querySelector("[data-action=clearCanvas]").click();
    window.requestAnimationFrame = raf;
    resume();
    await delay(0);
    results.clear = preview.hidden && !status() && locked();

    await pair();
    for (const button of [saveFile, document.querySelector("#print")]) {
      const close = ImageBitmap.prototype.close;
      let closed = 0;
      ImageBitmap.prototype.close = function () { closed++; close.call(this); };
      window.print = () => window.dispatchEvent(new Event("afterprint"));
      HTMLAnchorElement.prototype.click = () => {};
      stage.focus();
      button.click();
      key("Delete");
      send([blue]);
      stage.dispatchEvent(new MouseEvent("contextmenu"));
      document.querySelector("[data-action=clearCanvas]").click();
      await until(ready);
      results[button.id] = !closed && stage.ariaLabel.includes("из 2");
      ImageBitmap.prototype.close = close;
    }
    const printButton = document.querySelector("#print");
    window.print = () => {};
    printButton.click();
    await until(ready);
    results.beforeAfterprint = printImage.hasAttribute("src") && pageStyle.textContent.includes("@page");
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = callback => callback(null);
    printButton.click();
    await until(ready);
    HTMLCanvasElement.prototype.toBlob = encode;
    results.failedRetry = !printImage.hasAttribute("src") && !pageStyle.textContent &&
      !document.documentElement.style.getPropertyValue("--print-width") &&
      !document.documentElement.style.getPropertyValue("--print-height") && status().includes("напечатать");
    set(paper, "a3", "change");
    set(dpi, "600", "change");
    await until(ready);
    // Fail before allocating a large output canvas.
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = () => { throw Error("canvas unavailable"); };
    printButton.click();
    await until(ready);
    results.largePrint = status().includes("напечатать") && status().includes("300 DPI");
    saveFile.click();
    await until(ready);
    results.largeSave = status().includes("сохранить") && status().includes("300 DPI");
    HTMLCanvasElement.prototype.getContext = getContext;
    const setWidth = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "width");
    let largeCanvas = false;
    Object.defineProperty(HTMLCanvasElement.prototype, "width", {
      ...setWidth, set(value) {
        if (value > 15000) largeCanvas = true;
        setWidth.set.call(this, value);
      }
    });
    set(dpi, "1200", "change");
    await until(() => ready() || status().includes("600 DPI"));
    results.tooLarge = locked() && status().includes("600 DPI") && !preview.hidden;
    saveFile.click();
    printButton.click();
    await new Promise(requestAnimationFrame);
    send([broken]);
    await until(() => status().includes("Не удалось"));
    results.limitAfterFailure = locked() && status().includes("600 DPI");
    send([bad]);
    results.limitAfterInvalid = locked() && status().includes("JPG") && status().includes("600 DPI");
    results.noAllocation = !largeCanvas;
    Object.defineProperty(HTMLCanvasElement.prototype, "width", setWidth);
    set(dpi, "150", "change");
    await until(ready);
    results.lowerDpi = !status().includes("600 DPI");
    return results;
  });
  await page.focus(".preview-stage");
  await page.keyboard.press("Shift+F10");
  await page.click("#marginValue");
  checks.outside = await page.evaluate(() => photoMenu.hidden && document.activeElement === marginValue);
  await page.reload();
  const jump = page.locator("#goToSheet");
  const stage = page.locator(".preview-stage");
  const ready = () => page.waitForFunction(() => !saveFile.disabled);
  await page.setViewportSize({ width: 390, height: 844 });
  checks.emptyJump = !await jump.isVisible();
  const sample = await page.evaluate(() => document.createElement("canvas").toDataURL().split(",")[1]);
  const file = { name: "test.png", mimeType: "image/png", buffer: Buffer.from(sample, "base64") };
  await page.setInputFiles("#files", file);
  await ready();
  await page.selectOption("#gridMode", "custom");
  await page.fill("#columns", "2");
  await page.fill("#rows", "1");
  await ready();
  await page.evaluate(() => scrollTo(0, 0));
  await page.selectOption("#orientation", "portrait");
  await ready();
  checks.noJump = await page.evaluate(() => scrollY === 0);
  checks.jump = await jump.isVisible();
  if (checks.jump) await jump.click();
  checks.sheetFocus = await stage.evaluate(el => {
    const rect = preview.getBoundingClientRect();
    return document.activeElement === el && rect.top >= 0 && rect.bottom <= innerHeight;
  });
  await page.selectOption("#orientation", "landscape");
  await ready();
  await stage.evaluate(el => el.scrollIntoView({ block: "center" }));
  const box = await page.locator("#preview").boundingBox();
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2, { button: "right" });
  checks.copyMenu = await page.evaluate(() => {
    const menu = photoMenu.getBoundingClientRect();
    const cell = selectionOutline.getBoundingClientRect();
    const output = document.querySelector(".export-actions").getBoundingClientRect();
    const clear = rect => menu.bottom <= rect.top || menu.top >= rect.bottom ||
      menu.right <= rect.left || menu.left >= rect.right;
    return !photoMenu.hidden && cell.left > innerWidth / 2 && clear(cell) && clear(output);
  });
  await page.keyboard.press("Escape");
  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await page.click("#theme");
    await page.click("#help");
    checks["close" + theme] = await page.evaluate(() => {
      helpDialog.scrollTop = helpDialog.scrollHeight;
      const rect = helpClose.getBoundingClientRect();
      return helpDialog.scrollTop > 0 && helpClose.contains(document.elementFromPoint(rect.x + 12, rect.y + 12));
    });
    await page.click("#helpClose");
  }
  await page.setViewportSize({ width: 600, height: 320 });
  await stage.focus();
  await page.keyboard.press("Shift+F10");
  checks.shortMenu = await page.evaluate(() => {
    const rect = photoMenu.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= innerHeight && photoMenu.scrollHeight > photoMenu.clientHeight;
  });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  checks.desktopJump = !await jump.isVisible();
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  checks.shortcuts = /Tab.*Shift.*Tab/.test(readme) && /arrow.*crop/i.test(readme);
  console.table(checks);
  assert.deepEqual(errors, []);
  assert.deepEqual(Object.keys(checks).filter(key => !checks[key]), []);
  await checkPngSave(browser, process.argv.includes("--download"));
} finally {
  await browser.close();
}

async function checkPngSave(browser, disk) {
  const page = await browser.newPage({
    offline: true, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ru-RU"
  });
  await page.goto(new URL("../index.html", import.meta.url).href);
  const ready = () => page.waitForFunction(() => !saveFile.disabled && !document.querySelector("#print").disabled);
  const sample = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 300;
    canvas.height = 180;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ca3020";
    ctx.fillRect(0, 0, 300, 180);
    ctx.fillStyle = "white";
    ctx.fillRect(30, 20, 45, 46);
    ctx.fillRect(105, 20, 18, 26);
    return canvas.toDataURL().split(",")[1];
  });
  const file = { name: "sample.png", mimeType: "image/png", buffer: Buffer.from(sample, "base64") };
  await page.setInputFiles("#files", file);
  await ready();
  await page.selectOption("#gridMode", "custom");
  await page.fill("#columns", "2");
  await page.fill("#rows", "1");
  await ready();
  await page.tap("#language");
  await page.selectOption("#paper", "a3");
  await page.selectOption("#dpi", "1200");
  await page.waitForSelector(".status-rich-error");
  await page.setInputFiles("#files", { ...file, buffer: file.buffer.subarray(0, 32) });
  await page.waitForFunction(() => document.querySelector("#status").textContent.includes("Could not build"));
  assert.match(await page.textContent("#status"), /600 DPI/);
  assert.ok(await page.isDisabled("#saveFile"));
  assert.ok(await page.isDisabled("#print"));
  await page.selectOption("#dpi", "150");
  await ready();

  // Capture the actual link before the app revokes its object URL.
  await page.evaluate(writeFile => {
    window.pngLinks = [];
    document.addEventListener("click", event => {
      const link = event.target.closest("a[download]");
      if (!link) return;
      if (!writeFile) event.preventDefault();
      pngLinks.push({ name: link.download, busy: saveFile.disabled, blob: fetch(link.href).then(r => r.blob()) });
    });
  }, disk);
  const [download] = await Promise.all([
    disk && page.waitForEvent("download", { timeout: 240000 }),
    page.tap("#saveFile")
  ]);
  await ready();
  assert.equal(await page.evaluate(() => pngLinks.length), 1);
  const result = await page.evaluate(async () => {
    const [link] = pngLinks;
    const blob = await link.blob;
    const image = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    canvas.width = canvas.height = 1;
    const colors = [620, 1860].map(x => {
      ctx.drawImage(image, -x, -877);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    });
    image.close();
    const reader = new FileReader();
    const data = await new Promise((resolve, reject) => {
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    return { name: link.name, busy: link.busy, colors, data };
  });
  assert.equal(result.name, "a3_2-copies_150dpi.png");
  assert.ok(result.busy);
  assert.deepEqual(result.colors, [[202, 48, 32, 255], [202, 48, 32, 255]]);
  assert.match(result.data, /^data:image\/png;base64,/);
  const png = Buffer.from(result.data.split(",")[1], "base64");
  assert.equal(png.readUInt32BE(16), 2480);
  assert.equal(png.readUInt32BE(20), 1754);
  const phys = png.indexOf("pHYs");
  assert.ok(phys > 0);
  assert.deepEqual([png.readUInt32BE(phys + 4), png.readUInt32BE(phys + 8), png[phys + 12]], [5906, 5906, 1]);
  if (disk) {
    assert.equal(download.suggestedFilename(), result.name);
    assert.ok(png.equals(await readFile(await download.path())));
  }
  console.log("PNG save verified", disk ? "on disk" : "in memory", png.length);
}
