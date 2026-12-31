// Usage: node room.mjs [--mock [--weather=clear|cloudy|rain] [--night]]
import { writeFileSync } from "node:fs";

const USER = "Quanchip";
const NAME = "Nguyen Hoang Quan";
const CITY = "Ho Chi Minh City";
const LAT = 10.82;
const LON = 106.63;
const TIMEZONE = "Asia/Ho_Chi_Minh";

const args = process.argv.slice(2);
const MOCK = args.includes("--mock");

// ---------- data ----------

const FALLBACK = {
  weather: { cloudCover: 40, code: 2 },
  commits: [
    { repo: "Quanchip", message: "update my pixel room" },
    { repo: "Jenkins-monitoring-tool", message: "Add .gitignore" },
    { repo: "Jenkins-monitoring-tool", message: "Initial commit" },
    { repo: "Thesis-Fruit-Management-System", message: "feat: create automated backup script" },
    { repo: "Thesis-Fruit-Management-System", message: "docs: add update guide and synchronize database schema" },
    { repo: "Thesis-Fruit-Management-System", message: "fix: refactor socket connection" },
    { repo: "Thesis-Fruit-Management-System", message: "update payment process and delivery options" },
    { repo: "Quanchip", message: "Add GitHub Actions workflow for room updates" },
  ],
  repos: {
    languages: ["JavaScript", "HTML", "Java", "CSS", "Python", "TypeScript", "TeX", "Go", "C++"],
    stars: 4,
  },
};

async function getJson(url, headers = {}) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}

function github(path) {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": USER };
  if (process.env.GH_TOKEN) headers.Authorization = `Bearer ${process.env.GH_TOKEN}`;
  return getJson(`https://api.github.com${path}`, headers);
}

// The sun is up in this city roughly 06:00-18:00 all year, used when the API is down.
const guessIsDay = hour => hour >= 6 && hour < 18;

async function fetchWeather() {
  const { current } = await getJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=is_day,cloud_cover,weather_code`);
  return { isDay: current.is_day === 1, cloudCover: current.cloud_cover, code: current.weather_code };
}

async function fetchCommits() {
  const { items } = await github(
    `/search/commits?q=author:${USER}+is:public&sort=author-date&order=desc&per_page=8`);
  if (!items.length) throw new Error("no commits found");
  return items.map(item => ({ repo: item.repository.name, message: item.commit.message.split("\n")[0] }));
}

async function fetchRepos() {
  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await github(`/users/${USER}/repos?type=owner&per_page=100&page=${page}`);
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  const own = repos.filter(r => !r.fork && !r.private);
  const count = new Map();
  for (const { language } of own) {
    if (language) count.set(language, (count.get(language) ?? 0) + 1);
  }
  return {
    languages: [...count.keys()].sort((a, b) => count.get(b) - count.get(a)),
    stars: own.reduce((sum, r) => sum + r.stargazers_count, 0),
  };
}

async function orFallback(label, load, fallback) {
  try {
    return await load();
  } catch (error) {
    console.warn(`${label}: using fallback data (${error.message})`);
    return fallback;
  }
}

async function loadData(now) {
  if (MOCK) {
    const mode = args.find(a => a.startsWith("--weather="))?.split("=")[1];
    const presets = { clear: { cloudCover: 0, code: 0 }, cloudy: { cloudCover: 80, code: 3 }, rain: { cloudCover: 100, code: 63 } };
    return {
      ...FALLBACK,
      weather: { isDay: !args.includes("--night"), ...(presets[mode] ?? FALLBACK.weather) },
    };
  }
  const [weather, commits, repos] = await Promise.all([
    orFallback("weather", fetchWeather, { ...FALLBACK.weather, isDay: guessIsDay(now.hour) }),
    orFallback("commits", fetchCommits, FALLBACK.commits),
    orFallback("repos", fetchRepos, FALLBACK.repos),
  ]);
  return { weather, commits, repos };
}

function localTime() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const read = type => Number(parts.find(p => p.type === type).value);
  return { hour: read("hour"), minute: read("minute") };
}

// ---------- helpers ----------

const esc = text => text
  .toWellFormed()
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
  .replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

const truncate = (text, max) => {
  const chars = [...text];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : text;
};

const rect = (x, y, width, height, fill, extra = "") =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"${extra && ` ${extra}`}/>`;

// ---------- room ----------

function drawWall() {
  let stripes = "";
  for (let x = 0; x < 1200; x += 87.4) stripes += rect(x.toFixed(1), 0, 43.7, 480, "#1f2434");
  return rect(0, 0, 1200, 610, "#1c2130") + stripes;
}

function drawFloor() {
  let planks = "";
  [519, 551, 583].forEach((y, row) => {
    for (let x = -10 - row * 21; x < 1200; x += 251) planks += rect(x, y, 240, 4, "#33271f");
  });
  return rect(0, 480, 1200, 130, "#3a2c24") + rect(0, 480, 1200, 11, "#563a27") + planks;
}

// ---------- window ----------

const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);

// `x` is where the cloud sits on the first frame; the negative delay puts it there.
function drawCloud(x, y, scale, duration, fill) {
  const from = -20;
  const to = 325;
  const delay = -((x - from) / (to - from)) * duration;
  return `<g class="cloud" style="animation-duration:${duration}s;animation-delay:${delay.toFixed(2)}s">`
    + `<g transform="translate(0 ${y}) scale(${scale})">${rect(12, 0, 37, 12, fill)}${rect(0, 10, 66, 18, fill)}</g></g>`;
}

function drawRain() {
  let drops = "";
  for (let i = 0; i < 40; i++) {
    const x = 60 + ((i * 67) % 254);
    const y = 76 + ((i * 41) % 208);
    drops += rect(x, y, 3, 12, "#b9d4f0", 'opacity="0.75"');
  }
  // two copies, one window-height apart, so the fall loops without a gap
  return `<g class="rain">${drops}<g transform="translate(0 -208)">${drops}</g></g>`;
}

function drawSun() {
  return rect(90, 100, 30, 46, "#f8d75a") + rect(82, 108, 46, 30, "#f8d75a");
}

function drawNightSky() {
  const stars = [[70, 92], [160, 110], [120, 160], [215, 90], [296, 140], [268, 210], [90, 220], [150, 260], [230, 255], [300, 270]];
  const twinkle = stars.map(([x, y], i) =>
    rect(x, y, 5, 5, "#fff7cf", `class="star" style="animation-delay:-${(i * 0.7).toFixed(1)}s"`)).join("");
  const moon = rect(96, 98, 30, 46, "#f4ecc2") + rect(88, 106, 46, 30, "#f4ecc2") + rect(108, 98, 30, 30, "#1b2547");
  return twinkle + moon;
}

function drawWindow({ isDay, cloudCover, code }) {
  const rainy = RAIN_CODES.has(code);
  const cloudy = rainy || cloudCover > 20;
  const overcast = rainy || cloudCover > 70;

  const sky = isDay ? (overcast ? "#7d8a9c" : "#9fb3c8") : (overcast ? "#242b3f" : "#1b2547");
  const cloudFill = isDay ? (rainy ? "#d3d9e2" : "#ffffff") : "#59627d";

  let scene = rect(45, 67, 282, 227, sky);
  if (!overcast) scene += isDay ? drawSun() : drawNightSky();
  if (cloudy) {
    scene += drawCloud(228, 100, 1, 34, cloudFill)
      + drawCloud(240, 197, 1, 46, cloudFill)
      + drawCloud(55, 146, 0.6, 58, cloudFill);
    if (overcast) scene += drawCloud(130, 80, 1.3, 40, cloudFill) + drawCloud(100, 225, 0.9, 52, cloudFill);
  }
  if (rainy) scene += drawRain();

  const label = `${CITY}: ${isDay ? "day" : "night"}, ${rainy ? "rain" : cloudy ? "cloudy" : "clear"}`;
  const frame = [
    [45, 67, 282, 9], [45, 284, 282, 10], [45, 67, 10, 227], [317, 67, 10, 227],
    [181, 67, 10, 227], [45, 175, 282, 11],
  ].map(r => rect(...r, "#11151d")).join("");

  return `<g><title>${esc(label)}</title>`
    + `<g clip-path="url(#glass)">${scene}</g>${frame}`
    + rect(34, 296, 304, 15, "#6b4a32") + "</g>";
}

// ---------- name board ----------

// 5x7 pixel font, one number per row, bit 4 = leftmost column
const FONT = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 14], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 25, 21, 19, 19, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
};

function drawNameBoard(name) {
  const letters = [...name.toUpperCase()];
  const columns = letters.length * 6 - 1;
  const pw = Math.min(4.6, 500 / columns);
  const ph = 5.6;
  const width = columns * pw + 36;
  const left = 587 - width / 2;

  let pixels = "";
  letters.forEach((letter, i) => {
    FONT[letter]?.forEach((bits, row) => {
      for (let col = 0; col < 5; col++) {
        if (bits & (16 >> col)) {
          const x = left + 18 + (i * 6 + col) * pw;
          pixels += rect(x.toFixed(1), (72 + row * ph).toFixed(1), (pw + 0.3).toFixed(1), ph + 0.3, "#2b1f1a");
        }
      }
    });
  });

  return `<g><title>${esc(name)}</title>`
    + rect((left - 5).toFixed(1), 56, (width + 10).toFixed(1), 70, "#11151d")
    + rect(left.toFixed(1), 61, width.toFixed(1), 60, "#f4e9d4")
    + pixels + "</g>";
}

// ---------- desk ----------

const LINE_HEIGHT = 22.8;
const SCREEN = { x: 459, y: 163, width: 305, height: 175 };

function drawMonitor(commits) {
  const lines = [
    { text: "$ git log --oneline", fill: "#d8dee9" },
    ...commits.map(c => ({ text: `${truncate(c.repo, 16)}: ${truncate(c.message, 60)}`, fill: "#7ee787" })),
  ];
  const loopHeight = lines.length * LINE_HEIGHT;
  // enough copies to keep the screen full while the first copy scrolls out
  const copies = 1 + Math.ceil(SCREEN.height / loopHeight);
  const text = Array.from({ length: copies }, () => lines).flat().map((line, i) =>
    `<text x="470" y="${(178 + i * LINE_HEIGHT).toFixed(1)}" fill="${line.fill}">${esc(line.text)}</text>`
  ).join("");

  return rect(448, 153, 327, 196, "#494d54")
    + rect(SCREEN.x, SCREEN.y, SCREEN.width, SCREEN.height, "#0c182f")
    + `<g clip-path="url(#screen)"><g class="log" style="animation-duration:${lines.length * 2}s">${text}</g></g>`
    + rect(525, 349, 174, 12, "#3b4252");
}

function drawDesk() {
  return rect(361, 361, 502, 22, "#6b4a32") + rect(361, 383, 502, 9, "#563a27")
    + rect(383, 392, 16, 88, "#563a27") + rect(825, 392, 16, 88, "#563a27");
}

// Drawn before the monitor so the light never tints the text.
function drawLampLight() {
  return `<polygon class="glow" points="383,213 448,213 501,361 339,361" fill="#f2cc60"/>`;
}

function drawLamp() {
  return rect(404, 213, 12, 148, "#494d54") + rect(383, 186, 65, 27, "#f2cc60");
}

function drawMug() {
  const steam = [0, 1].map(i =>
    rect(805 + i * 12, 300, 5, 10, "#8b93a7", `class="steam" style="animation-delay:-${i * 1.5}s"`)).join("");
  return steam + rect(796, 317, 33, 44, "#d9d2c4") + rect(829, 328, 11, 17, "#d9d2c4");
}

// The backrest stops below the screen (y 338) so it never hides a commit.
function drawChair() {
  return rect(677, 343, 16, 61, "#30363d") + rect(601, 404, 98, 16, "#30363d") + rect(639, 420, 16, 71, "#30363d");
}

function drawPlant() {
  const leaves = [[236, 348, 37, 18], [198, 359, 27, 15], [241, 383, 32, 15], [187, 387, 38, 17]]
    .map(r => rect(...r, "#2da042")).join("");
  return `<g>${rect(225, 338, 11, 88, "#2da042")}${leaves}`
    + `<animateTransform attributeName="transform" type="rotate" values="0 230 426;2 230 426;0 230 426;-2 230 426;0 230 426" dur="6s" repeatCount="indefinite"/></g>`
    + rect(198, 437, 65, 54, "#9a5b3a") + rect(191, 426, 76, 11, "#7d4a30");
}

// ---------- wall decorations ----------

// r land, y star, . empty (the islands are the specks on the right and bottom left)
const VIETNAM = [
  "........r....................",
  ".......rrrrr.................",
  "rrrrrrrrrrrr.................",
  "rrrrrrrryrrr.................",
  ".rrrrryyyyyrrr...............",
  "..rrrrryyyrrrrrr.............",
  "..rrrrryryrrrrr..............",
  "...rr.rrrrrrr................",
  "......rrrrrr.................",
  ".......rrrr..................",
  ".....rrrrr...................",
  ".....rrrrr...................",
  "......rrrr...................",
  "........rr...................",
  "........rrr..................",
  ".........rrr.................",
  "..........rr.................",
  "...........rr................",
  "............rr.............r.",
  "............rrr..........rr..",
  "..............rrr.........r..",
  "..............rrr............",
  "..............rrrr...........",
  "...............rrrr..........",
  "...............rrrr..........",
  "..............rrrrr..........",
  "..............rrrrr..........",
  "...............rrrrr.........",
  "...............rrrrr.........",
  "..............rrrrrr.........",
  "...............rrrrr.........",
  ".............rrrrrr..........",
  "...........rrrrrrrr..........",
  "..........rrrrrrrrr..........",
  "...........rrrrrrr...........",
  "........rrrrrrrr.............",
  "......rrrrrrrr...............",
  "........rrrrr................",
  ".......rrrrr.................",
  ".......rrrr..................",
  ".......rr....................",
  ".......r.....................",
  "......................rr.....",
  ".....................r.r.rr..",
  "....................r....r...",
];

function drawVietnamMap(x, y) {
  let land = "";
  VIETNAM.forEach((cells, row) => {
    [...cells].forEach((cell, col) => {
      if (cell !== ".") land += rect(x + 14 + col * 3, y + 14 + row * 3, 3, 3, cell === "y" ? "#ffde00" : "#da251d");
    });
  });
  return "<g><title>Bản đồ Việt Nam</title>"
    + rect(x, y, 115, 163, "#11151d")
    + rect(x + 3, y + 3, 109, 157, "#8a6240")
    + rect(x + 6, y + 6, 103, 151, "#6b4a32")
    + rect(x + 10, y + 10, 95, 143, "#fbf3df")
    + land + "</g>";
}

const CLOCK_X = 1120;

function drawClock({ hour, minute }) {
  const hand = (angle, width, length) =>
    rect(CLOCK_X - width / 2, 88 - length, width, length, "#2b1f1a", `transform="rotate(${angle} ${CLOCK_X} 88)"`);
  const time = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  return `<g><title>${time} ${esc(TIMEZONE)}</title>`
    + `<circle cx="${CLOCK_X}" cy="88" r="40" fill="#11151d"/><circle cx="${CLOCK_X}" cy="88" r="34" fill="#f4e9d4"/>`
    + hand((hour % 12) * 30 + minute / 2, 7, 18)
    + hand(minute * 6, 4, 28)
    + rect(CLOCK_X - 4, 84, 8, 8, "#2b1f1a") + "</g>";
}

const LANGUAGE_COLORS = {
  JavaScript: "#f1e05a", TypeScript: "#3178c6", HTML: "#e34c26", CSS: "#663399", Python: "#3572a5",
  Java: "#b07219", Go: "#00add8", "C++": "#f34b7d", C: "#555555", "C#": "#178600", TeX: "#3d6117",
  Shell: "#89e051", Dockerfile: "#384d54", HCL: "#844fba", Vue: "#41b883", PHP: "#4f5d95",
  Ruby: "#701516", Rust: "#dea584", Kotlin: "#a97bff", Swift: "#f05138", "Jupyter Notebook": "#da5b0b",
};

function drawShelf(y) {
  return rect(928, y, 239, 9, "#6b4a32") + rect(928, y + 9, 239, 8, "#563a27");
}

function drawBooks(languages) {
  const slot = Math.min(32, 231 / Math.max(languages.length, 1));
  const heights = [60, 49, 54, 64, 54];
  return languages.map((language, i) => {
    const x = (932 + i * slot).toFixed(1);
    const width = (slot - 2).toFixed(1);
    const height = heights[i % heights.length];
    return `<g><title>${esc(language)}</title>`
      + rect(x, 240 - height, width, height, LANGUAGE_COLORS[language] ?? "#8b949e")
      + rect(x, 240 - height + 10, width, 5, "#000", 'opacity="0.25"') + "</g>";
  }).join("");
}

// one cup per star, at most 3
function drawTrophies(stars) {
  const cups = Math.min(3, stars);
  let out = `<g><title>${stars} stars</title>`;
  for (let i = 0; i < cups; i++) {
    const x = 1146 - (cups - 1 - i) * 27;
    out += rect(x, 305, 21, 16, "#e2b340") + rect(x + 6, 321, 9, 12, "#e2b340") + rect(x, 332, 21, 6, "#9e6a03");
  }
  return out + "</g>";
}

// 18x18 grid: y yellow, b blue, w white (capitals are the shaded side), h highlight, k outline, . empty
const VOLLEYBALL = [
  "......kkkkkk......",
  "....kkwwwyyykk....",
  "...kwwwwwwwyyyk...",
  "..khyyyybwwwwwwk..",
  ".khhyyybbbbwwwwbk.",
  ".khyyybbbbBbbbbbk.",
  "kbyyyybbbbBbbbbbbk",
  "kbyyyybbbbBbbbbbyk",
  "kbyyyybbbbBbbbyyyk",
  "kbyyyybbbbByyyyyyk",
  "kbyyyybbbbyyyyyyyk",
  "kbyyyybbbbyyyyyyYk",
  ".kyyyybbbbyyyyyYk.",
  ".kyyyybbbbbbbbbBk.",
  "..kyyybbbbbbbbBk..",
  "...kyyybbbwwWWk...",
  "....kkYbwwWWkk....",
  "......kkkkkk......",
];
const VOLLEYBALL_COLORS = {
  k: "#0b0e14", y: "#ffd21f", Y: "#d9a400", b: "#1d46c4", B: "#12308f", w: "#f4f6fb", W: "#b9c0d0", h: "#fff0a0",
};

function drawVolleyball(x, y) {
  let out = "<g><title>Volleyball</title>";
  VOLLEYBALL.forEach((cells, row) => {
    [...cells].forEach((cell, col) => {
      if (cell !== ".") out += rect(x + col * 3, y + row * 3, 3, 3, VOLLEYBALL_COLORS[cell]);
    });
  });
  return out + "</g>";
}

function drawShelves({ languages, stars }) {
  // the ball is 54px tall, so y = 284 rests it on the lower shelf (338)
  return drawShelf(240) + drawBooks(languages) + drawShelf(338)
    + drawVolleyball(1032, 284) + drawTrophies(stars);
}

// ---------- cat ----------

function drawZ(delay) {
  const pixels = rect(0, 0, 22, 5, "#6e768a") + rect(13, 5, 5, 7, "#6e768a") + rect(8, 12, 5, 7, "#6e768a")
    + rect(4, 19, 5, 6, "#6e768a") + rect(0, 25, 22, 5, "#6e768a");
  return `<g transform="translate(1085 364)"><g class="zzz" style="animation-delay:${delay}s">${pixels}</g></g>`;
}

function drawCat() {
  return drawZ(-1) + drawZ(-3)
    + `<g>${rect(928, 470, 36, 11, "#c47f3a")}`
    + `<animateTransform attributeName="transform" type="rotate" values="0 962 476;16 962 476;0 962 476;-4 962 476;0 962 476" dur="2.4s" repeatCount="indefinite"/></g>`
    + rect(961, 458, 87, 33, "#e8a65d") + rect(1027, 447, 32, 22, "#e8a65d")
    + rect(1027, 436, 10, 11, "#c47f3a") + rect(1048, 436, 11, 11, "#c47f3a")
    + rect(972, 468, 55, 7, "#c47f3a");
}

// ---------- me ----------

const PERSON = {
  hair: "#1c1512", skin: "#e8b58a", skinShade: "#c99068", eye: "#2b1f1a", shirt: "#ffffff", shirtShade: "#cfd6e4",
  jeans: "#24457a", jeansShade: "#1a325a", belt: "#11151d", shoe: "#d8d8de",
};

// Blocks are [x, y, width, height, color] in 6px units, facing right, on a 24x50 unit body.
const HEAD_AND_TORSO = [
  [7, 0, 9, 1, "hair"], [6, 1, 12, 3, "hair"], [5, 3, 5, 6, "hair"],
  [10, 4, 7, 8, "skin"], [9, 4, 8, 1, "hair"],
  [9, 6, 2, 3, "skin"], [10, 7, 1, 2, "skinShade"],
  [14, 6, 1, 2, "eye"], [17, 7, 1, 2, "skin"], [15, 10, 2, 1, "skinShade"],
  [10, 12, 4, 2, "skinShade"],
  [7, 14, 10, 1, "shirt"], [6, 15, 12, 3, "shirt"], [7, 18, 11, 10, "shirt"], [7, 18, 2, 10, "shirtShade"],
  [7, 28, 11, 2, "belt"], [7, 30, 11, 3, "jeans"],
];
const STRIDE = [
  // far leg, then near leg
  [7, 33, 5, 4, "jeansShade"], [6, 37, 5, 4, "jeansShade"], [5, 41, 4, 6, "jeansShade"], [4, 47, 6, 3, "shoe"],
  [12, 33, 6, 4, "jeans"], [13, 37, 5, 4, "jeans"], [15, 41, 4, 6, "jeans"], [15, 47, 7, 3, "shoe"],
  // swinging arm
  [9, 15, 5, 6, "shirtShade"], [11, 21, 3, 4, "skin"], [13, 24, 3, 4, "skin"], [14, 28, 4, 3, "skin"],
];
const PASSING = [
  [9, 33, 7, 14, "jeans"], [11, 35, 1, 12, "jeansShade"], [9, 47, 8, 3, "shoe"],
  [9, 15, 5, 6, "shirtShade"], [10, 21, 3, 8, "skin"], [10, 29, 4, 3, "skin"],
];

const drawBlocks = blocks => blocks.map(([x, y, width, height, color]) =>
  rect((x - 12) * 6, 290 + y * 6, width * 6, height * 6, PERSON[color])).join("");

// Feet at y=590, about 300px tall: big enough to pass in front of the monitor.
function drawMe() {
  return `<g class="walk"><title>${esc(NAME)}</title><g class="turn">`
    + rect(-54, 586, 108, 9, "#000", 'opacity="0.3"')
    + drawBlocks(HEAD_AND_TORSO)
    + `<g class="step-a">${drawBlocks(STRIDE)}</g>`
    + `<g class="step-b">${drawBlocks(PASSING)}</g>`
    + "</g></g>";
}

// ---------- assembly ----------

function drawStyle(loop) {
  return `<style>
  text { font: 14px ui-monospace, Menlo, Consolas, 'DejaVu Sans Mono', monospace; white-space: pre; }
  .cloud { animation: drift linear infinite; }
  .log { animation: scroll linear infinite; }
  .rain { animation: fall 1s linear infinite; }
  .star { animation: twinkle 3s ease-in-out infinite; }
  .glow { opacity: .09; animation: glow 4s ease-in-out infinite; }
  .steam { opacity: 0; animation: steam 3s ease-out infinite; }
  .zzz { opacity: 0; animation: zzz 4s linear infinite; }
  .walk { animation: walk 24s linear infinite; }
  .turn { animation: turn 24s step-end infinite; }
  .step-a { animation: step-a .8s step-end infinite; }
  .step-b { opacity: 0; animation: step-b .8s step-end infinite; }
  @keyframes walk { 0%, 100% { transform: translateX(110px) } 50% { transform: translateX(1100px) } }
  @keyframes turn { 0% { transform: scaleX(1) } 50% { transform: scaleX(-1) } }
  @keyframes step-a { 50% { opacity: 0 } }
  @keyframes step-b { 50% { opacity: 1 } }
  @keyframes drift { from { transform: translateX(-20px) } to { transform: translateX(325px) } }
  @keyframes scroll { to { transform: translateY(-${loop}px) } }
  @keyframes fall { to { transform: translateY(208px) } }
  @keyframes twinkle { 50% { opacity: .25 } }
  @keyframes glow { 50% { opacity: .14 } }
  @keyframes steam { 30% { opacity: .5 } 100% { opacity: 0; transform: translateY(-18px) } }
  @keyframes zzz { 0% { opacity: 0; transform: translate(-6px, 34px) } 25% { opacity: 1 } 100% { opacity: 0; transform: translate(16px, -6px) } }
</style>`;
}

function drawRoom({ weather, commits, repos }, time) {
  // one full pass of the log: the prompt line plus every commit
  const loop = ((commits.length + 1) * LINE_HEIGHT).toFixed(1);
  // later entries paint over earlier ones
  const layers = [
    drawWall(),
    drawFloor(),
    drawWindow(weather),
    drawNameBoard(NAME),
    drawVietnamMap(904, 6),
    drawClock(time),
    drawShelves(repos),
    drawPlant(),
    drawCat(),
    drawLampLight(),
    drawDesk(),
    drawMonitor(commits),
    drawLamp(),
    drawMug(),
    drawChair(),
    drawMe(),
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="610" viewBox="0 0 1200 610">
<title>${esc(`${NAME}'s room`)}</title>
${drawStyle(loop)}
<defs>
  <clipPath id="room"><rect width="1200" height="610" rx="16"/></clipPath>
  <clipPath id="glass"><rect x="55" y="76" width="262" height="208"/></clipPath>
  <clipPath id="screen"><rect x="${SCREEN.x}" y="${SCREEN.y}" width="${SCREEN.width}" height="${SCREEN.height}"/></clipPath>
</defs>
<g clip-path="url(#room)" shape-rendering="crispEdges">
${layers.join("\n")}
</g>
</svg>
`;
}

const time = localTime();
const output = MOCK ? "room.mock.svg" : "room.svg";
writeFileSync(output, drawRoom(await loadData(time), time));
console.log(`wrote ${output}`);
