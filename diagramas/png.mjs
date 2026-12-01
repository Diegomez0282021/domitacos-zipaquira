import { chromium } from "playwright-core";
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const OUT = dirname(fileURLToPath(import.meta.url));
const svgs = readdirSync(OUT).filter((f) => f.endsWith(".svg"));

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ deviceScaleFactor: 1.5 });
for (const file of svgs) {
  const svg = readFileSync(join(OUT, file), "utf8");
  const w = Number(/width="(\d+(?:\.\d+)?)"/.exec(svg)[1]);
  const h = Number(/height="(\d+(?:\.\d+)?)"/.exec(svg)[1]);
  await page.setViewportSize({ width: w, height: h });
  await page.goto(pathToFileURL(join(OUT, file)).href);
  await page.screenshot({ path: join(OUT, file.replace(/\.svg$/, ".png")) });
  console.log("png", file, `${w}x${h}`);
}
await browser.close();
