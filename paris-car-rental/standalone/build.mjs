// 生成独立网站：node paris-car-rental/standalone/build.mjs  →  输出到仓库根目录的 docs/（GitHub Pages 直接用这个文件夹）
// 网站 = 同一份 index.html + 登录/数据库接线（backend.js）+ 配置（config.js）
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, cpSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, ".."), out = join(root, "..", "docs");
mkdirSync(out, { recursive: true });
let html = readFileSync(join(root, "index.html"), "utf8");
const marker = "<script>";
const at = html.indexOf(marker);
if (at < 0 || html.indexOf(marker, at + 1) >= 0) throw new Error("index.html 里应该正好有一个 <script>");
html = html.slice(0, at) + '<script src="config.js"></script>\n<script src="supabase.js"></script>\n<script src="ocr.js"></script>\n<script src="backend.js"></script>\n' + html.slice(at);
writeFileSync(join(out, "index.html"), html);
cpSync(join(here, "ocr"), join(out, "ocr"), { recursive: true });
for (const f of ["backend.js", "supabase.js", "ocr.js"]) copyFileSync(join(here, f), join(out, f));
writeFileSync(join(out, ".nojekyll"), "");
if (!existsSync(join(out, "config.js"))) copyFileSync(join(here, "config.js"), join(out, "config.js")); // 已经填好的配置不覆盖
console.log("已生成 " + out);
