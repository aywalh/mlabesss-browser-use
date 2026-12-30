// Draws the README pictures: node docs/src/draw.mjs (needs Playwright, see below)
// The word "tab" comes from the tabs on card index folders, so the page is a stack of them.
// GitHub runs no scripts in pictures; everything that moves is CSS inside the SVG.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
// PLAYWRIGHT: a folder that has playwright or playwright-core installed
const { chromium } = createRequire(process.env.PLAYWRIGHT ? process.env.PLAYWRIGHT + '/package.json' : import.meta.url)('playwright-core');
const here = f => fileURLToPath(new URL(f, import.meta.url)), out = f => here('../' + f);
const FONT = readFileSync(here('InstrumentSans.ttf')).toString('base64');
export const C = { green: '#22b07d', blue: '#4f7dff', red: '#ff5f3d', yellow: '#ffc72e', pink: '#ff8fc7', ink: '#0c1f18', white: '#ffffff' };
const LOGO = /<path[^>]* d="([^"]+)"/.exec(readFileSync(here('../../extension/icons/logo.svg'), 'utf8'))[1];
const style = extra => `<style>@font-face{font-family:F;src:url(data:font/ttf;base64,${FONT});font-weight:400 700;font-stretch:75% 100%}text{font-family:F;font-weight:700;font-stretch:75%;fill:${C.ink}}${extra}</style>`;
const svg = (w, h, alt, css, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${alt}">${style(css)}${body}</svg>\n`;

// A folder: its tab from x to x+w, its edge at y, down to `bottom`.
const T = 38;
function folder(x, w, y, bottom, W = 838, r = 12) {
  const top = y - T, s = 13; // s: how far the sides of the tab lean
  const left = x <= r ? `M0 ${bottom - r}V${top + r}Q0 ${top} ${r} ${top}` : `M0 ${bottom - r}V${y + r}Q0 ${y} ${r} ${y}H${x - 8}Q${x} ${y} ${x + 3} ${y - 8}L${x + s - 3} ${top + 9}Q${x + s} ${top} ${x + s + 10} ${top}`;
  const right = x + w >= W - r ? `H${W - r}Q${W} ${top} ${W} ${top + r}V${bottom - r}Q${W} ${bottom} ${W - r} ${bottom}H${r}Q0 ${bottom} 0 ${bottom - r}Z` : `H${x + w - s - 10}Q${x + w - s} ${top} ${x + w - s + 3} ${top + 9}L${x + w - 3} ${y - 8}Q${x + w} ${y} ${x + w + 8} ${y}H${W - r}Q${W} ${y} ${W} ${y + r}V${bottom - r}Q${W} ${bottom} ${W - r} ${bottom}H${r}Q0 ${bottom} 0 ${bottom - r}Z`;
  return left + right;
}

function hero(small) {
  const W = small ? 420 : 838, H = small ? 412 : 590, step = 43, y0 = small ? 268 : 286, tw = small ? 92 : 176, dx = (W - tw) / 4;
  const pad = small ? 16 : 28, big = small ? 79 : 158;
  const jobs = [
    { c: 'blue', who: 'Claude 1', job: 'Find a flight to Lisbon', said: '€ 84, Friday 07:10' },
    { c: 'red', who: 'Codex 1', job: 'Test the sign-up page', said: '1 bug on small screens' },
    { c: 'yellow', who: 'Claude 2', job: small ? 'Order groceries' : 'Order the usual groceries', said: '14 items in the cart' },
    { c: 'pink', who: 'Codex 2', job: 'Compare 12 apartments', said: 'Table is ready' }
  ];
  const D = 14, UP = 96; // seconds per round, how far a folder is pulled out
  const pc = s => (s / D * 100).toFixed(2) + '%';
  let css = `.big{font-size:${big}px;letter-spacing:${-big * .0355}px}.sub{font-size:25px;font-stretch:88%;font-weight:600;letter-spacing:-.3px}.who{font-size:${small ? 17 : 20}px;letter-spacing:-.1px}.job{font-size:${small ? 24 : 33}px;letter-spacing:-.6px}.said{font-size:22px;font-stretch:85%;font-weight:600}.ck{fill:none;stroke:${C.ink};stroke-width:4.2;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:26;stroke-dashoffset:0}`;
  let body = '';
  jobs.map((j, i) => ({ ...j, i })).reverse().forEach(({ c, who, job, said, i }) => {
    const y = y0 - step * (i + 1), x = dx * (i + 1) - 0, a = [0.4, 3.6, 6.9, 9.6][i], b = a + 3.7;
    css += `.f${i}{animation:f${i} ${D}s infinite}.p${i}{transform-origin:${pad}px 0;animation:p${i} ${D}s infinite}.s${i}{animation:s${i} ${D}s infinite}.c${i}{animation:c${i} ${D}s infinite}`
      + `@keyframes f${i}{0%,${pc(a)}{transform:none;animation-timing-function:cubic-bezier(.2,1.25,.4,1)}${pc(a + .55)},${pc(b)}{transform:translateY(-${UP - i * 14}px);animation-timing-function:cubic-bezier(.6,0,.3,1)}${pc(b + .4)},100%{transform:none}}`
      + `@keyframes p${i}{0%,${pc(a + .6)}{transform:scaleX(0);animation-timing-function:cubic-bezier(.5,0,.3,1)}${pc(a + 2.3)},${pc(b + .4)}{transform:none}${pc(b + .45)},100%{transform:scaleX(0)}}`
      + `@keyframes s${i}{0%,${pc(a + 2.3)}{opacity:0}${pc(a + 2.45)},${pc(b + .4)}{opacity:1}${pc(b + .45)},100%{opacity:0}}`
      + `@keyframes c${i}{0%,${pc(a + 2.3)}{stroke-dashoffset:26}${pc(a + 2.6)},${pc(D - .5)}{stroke-dashoffset:0}100%{stroke-dashoffset:26}}`;
    body += `<g class="f${i}"><path d="${folder(x, tw, y, H - 6, W)}" fill="${C[c]}"/><text class="who" x="${x + (small ? 17 : 27)}" y="${y - 12}">${who}</text>${small ? '' : `<path class="ck c${i}" d="M${x + tw - 45} ${y - 20}l6 6l11 -13"/>`}`
      + `<text class="job" x="${small ? [98, 180, 16, 16][i] : [194, 360, 28, 28][i]}" y="${y + 35}">${job}</text>${small ? '' : `<text class="said s${i}" x="810" y="${y + 34}" text-anchor="end">${said}</text>`}<g transform="translate(0 ${y + 54})"><rect x="${pad}" width="${W - pad * 2}" height="7" rx="3.5" fill="${C.ink}" opacity=".16"/><rect class="p${i}" x="${pad}" width="${W - pad * 2}" height="7" rx="3.5" fill="${C.ink}"/></g></g>`;
  });
  css += `@media(prefers-reduced-motion:reduce){*{animation:none!important}.f0{transform:translateY(-${UP}px)}}`;
  body += `<path d="${folder(0, tw, y0, H, W)}" fill="${C.green}"/><text class="who" x="${pad}" y="${y0 - 12}">You</text><text class="big" x="${pad - big * .04}" y="${y0 + big * (small ? .81 : .823)}">mlabesss</text><text class="big" x="${pad - big * .04}" y="${y0 + big * (small ? 1.66 : 1.684)}">Browser Use</text><path transform="translate(${small ? 352 : 728} ${y0 + (small ? 85 : 178)}) scale(${small ? .36 : .64})" fill="${C.ink}" fill-rule="evenodd" d="${LOGO}"/>`;
  return svg(W, H, 'A stack of folders. The front one says mlabesss Browser Use. Behind it, Claude and Codex pull out folders of their own, one after the other, and finish the job written on them.', css, body);
}
writeFileSync(out('hero.svg'), hero());
writeFileSync(out('hero-small.svg'), hero(true));

// Section headings: the tab moves on to the right, like in a card index.
const heads = [['install', 'Install', 'yellow', 132], ['can', 'What it can do', 'blue', 214], ['tools', 'All tools', 'pink', 146], ['how', 'How it works', 'red', 194], ['credits', 'Credits and license', 'green', 252]];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), page = await browser.newPage({ deviceScaleFactor: 2 });
async function shoot(w, h, alt, css, body, path) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent('<body style="margin:0">' + svg(w, h, alt, 'svg{display:block}' + css, body));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path, omitBackground: true });
}
for (const [i, [file, title, c, w]] of heads.entries()) for (const W of [838, 420]) {
  const x = Math.round((W - w) * i / (heads.length - 1));
  await shoot(W, 62, title, '.t{font-size:27px;letter-spacing:-.4px}', `<path d="${folder(x, w, 40, 62, W, 10)}" fill="${C[c]}"/><text class="t" x="${x + 26}" y="31">${title}</text>`, out(`h-${file}${W < 838 ? '-small' : ''}.png`));
}
// Folders for the recording, side by side and stacked: node draw.mjs FOLDER writes them there.
if (process.argv[2]) for (const small of [false, true]) {
  const w = small ? 420 : 410, h = small ? 312 : 306, card = (name, c, x, y, tab) => `<g transform="translate(${x} ${y})"><path d="${folder(tab, 116, 38, h, w)}" fill="${c}"/><text class="who" x="${tab ? tab + 26 : 20}" y="27">${name}</text></g>`;
  await shoot(small ? 420 : 838, small ? h * 2 + 12 : h, '', '.who{font-size:20px}', card('Claude 1', C.blue, 0, 0, 0) + card('Codex 1', C.green, small ? 0 : 428, small ? h + 12 : 0, w - 116), `${process.argv[2]}/frame${small ? '-small' : ''}.png`);
}
await browser.close();
