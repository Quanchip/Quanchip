import { writeFileSync } from "node:fs";
const USER = "your-username";

const get = async (url, headers = {}) => {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

const { current } = await get(
  "https://api.open-meteo.com/v1/forecast?latitude=10.75&longitude=106.67&current=is_day,cloud_cover");
const { items } = await get(
  `https://api.github.com/search/commits?q=author:${USER}&sort=author-date&per_page=6`,
  { Authorization: `Bearer ${process.env.GH_TOKEN}` });

const lines = items.map((c, i) =>
  `<text x="260" y="${70 + i * 20}">${esc(c.commit.message.split("\n")[0].slice(0, 32))}</text>`
).join("");

writeFileSync("room.svg", `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 220">
<style>
  text { font: 12px monospace; fill: #8e8; }
  .cloud { animation: drift 12s linear infinite; }
  .log { animation: scroll 10s linear infinite; }
  @keyframes drift { from { transform: translateX(-50px) } to { transform: translateX(170px) } }
  @keyframes scroll { from { transform: translateY(130px) } to { transform: translateY(-130px) } }
</style>
<rect width="540" height="220" fill="#1e2030"/>
<svg x="30" y="40" width="170" height="120">
  <rect width="170" height="120" fill="${current.is_day ? "#9cc4e8" : "#141a3a"}"/>
  ${current.cloud_cover > 20 ? '<rect class="cloud" y="30" width="50" height="14" fill="#fff"/>' : ""}
</svg>
<rect x="250" y="40" width="260" height="140" fill="#101c36"/>
<clipPath id="tv"><rect x="250" y="40" width="260" height="140"/></clipPath>
<g clip-path="url(#tv)"><g class="log">${lines}</g></g>
</svg>`);
