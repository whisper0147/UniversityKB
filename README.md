# 大学课程个人知识库（D:\UniversityKB）

这是一套为理工科大学生打造的**本地 Obsidian 写作 + 在线静态知识库网站**一体化工作区。

## 目录结构说明

- `vault/` — **Obsidian 知识库根目录**（直接用 Obsidian 的“打开本地仓库”选择此文件夹即可写作与维护）：
  - `00_首页与导航/` — 知识库总览入口
  - `10_课程体系/` — 按学科纵深分类的课程笔记：
    - `01_数学基础/数学物理方程/` — 申建中、刘峰版前三章完整笔记与附录测验题全解
    - `02_物理与工程基础/电路原理/` — 邱关源《电路（第6版）》第 1–12 章三阶段全套笔记、3,327 条 KaTeX 公式与 129 张原版电路示意图
    - `03_计算机与工具/` — MATLAB 数值求解速记
  - `20_原子概念卡/` — 跨课程复用的数学/物理核心工具卡片（已建立 8 张贯通高数、线代、常微分方程、数理方程与电路原理的双链卡片）
  - `90_模板与归档/` — 新课模板与搭建对话归档
- `resources/` — **重资料仓库**（存放大体积教材 PDF、原生公式 Word 讲义、PPT 与作业原件，不进入网站 Git 仓库）
- `site/` — **在线知识库网站工程**（Vite + Anime.js v5 + KaTeX + 128 维本地混合检索，零 Emoji/零卡通小图标，自动热读取 `vault/` 下的全部 Markdown 与电路图资源）

## 日常使用方式

1. **平时写笔记**：用 Obsidian 打开 `D:\UniversityKB\vault`，新增或修改 `.md` 文件即可。
2. **本地预览网站**：双击 `启动知识库网站.bat`（或在 `D:\UniversityKB\site` 目录运行 `npm.cmd run dev`），浏览器打开 `http://localhost:5173`。在 Obsidian 保存笔记时，网页会自动热更新。
3. **免费部署上线（Cloudflare Pages / GitHub Pages）**：
   - 在 `D:\UniversityKB\site` 运行 `npm.cmd run build`，生成包含全部笔记与电路示意图的纯静态目录 `site/dist/`；
   - 将仓库推送至 GitHub（忽略 `resources/` 和 `node_modules/`），在 Cloudflare Pages 连接仓库，设置构建目录为 `site`、构建命令为 `npm run build`、输出目录为 `site/dist`，即可获得免费全网可访问链接。
