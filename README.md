# YT2Poster 2.0

将 YouTube 视频转化为可编辑、可分享的内容海报。基于 FastAPI、React、TypeScript 和阿里云百炼 Token Plan，默认使用 **Qwen 3.8 Flash**。

## 功能

- 支持 watch、youtu.be、Shorts、Embed 和 Live 链接
- 自动读取标题、频道与封面，可选通过 YouTube Data API 补充发布时间
- 自动选择多语言人工字幕或自动字幕，支持手动粘贴转录文本
- 长字幕分段提炼后汇总，不静默截断
- Qwen 3.8 Flash 结构化 JSON 输出，支持社媒故事与技术笔记
- 中文或英文输出，标题、摘要和段落均可直接编辑
- 杂志、暖纸、暗夜三套主题，2 倍分辨率 PNG 导出
- API Key 仅保存在服务端，视频封面通过同源代理加载
- 统一 `/yt/` 部署路径、受控错误响应和 AI 接口 Nginx 限流

## 技术结构

```text
server/
  main.py                 FastAPI 入口、API 路由与静态页面服务
  config.py               服务端环境配置
  models.py               Pydantic 请求与响应模型
  services/youtube.py     视频信息、字幕与封面
  services/ai.py          长文本处理与 Qwen 结构化生成
web/
  src/                    React + TypeScript 单页应用
  vite.config.ts          /yt/ 基础路径与开发代理
deploy/
  nginx-yt.conf           go.liquora.ai/yt 反向代理与限流
  yt2poster.service       Linux systemd 服务
```

## 本地运行

要求 Python 3.10+、Node.js 20+ 和 npm。

1. 创建配置文件：

   ```bash
   cp .env.example .env
   ```

2. 在 `.env` 填入 `DASHSCOPE_API_KEY`。不要将该文件提交到 Git。

3. macOS / Linux：

   ```bash
   chmod +x start_server.sh
   ./start_server.sh
   ```

   Windows：双击 `start_server.bat`。

4. 打开 <http://127.0.0.1:5173/yt/>。

也可以手动运行：

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn server.main:app --reload --port 8765

cd web
npm install
npm run dev
```

## 配置

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `DASHSCOPE_API_KEY` | 无 | 阿里云百炼 Token Plan 密钥，必填 |
| `DASHSCOPE_BASE_URL` | 北京 Token Plan OpenAI 兼容端点 | 模型接口 |
| `DASHSCOPE_MODEL` | `qwen3.8-flash` | 生成模型 |
| `YOUTUBE_API_KEY` | 空 | 可选，获取视频发布时间 |
| `PUBLIC_BASE_PATH` | `/yt` | 前端和 API 公共路径 |
| `ALLOWED_ORIGINS` | 生产域名与本地 Vite | CORS 来源 |
| `MAX_TRANSCRIPT_CHARS` | `160000` | 单次最大字幕长度 |

默认模型端点：

```text
https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1
```

## 生产部署

应用目标是 `https://go.liquora.ai/yt/`。

1. 将项目放在 `/opt/yt2poster`，创建 `.env` 并配置生产密钥。
2. 安装后端依赖并构建前端：

   ```bash
   python3.12 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   cd web && npm ci && npm run build
   ```

3. 按实际服务器用户、目录和现有 HTTPS 配置调整 `deploy/yt2poster.service` 与 `deploy/nginx-yt.conf`。
4. 启动 `yt2poster.service`，将 Nginx 的 `limit_req_zone` 放到 `http` 上下文，并把两个 `location` 和重定向规则合并到现有 `go.liquora.ai` HTTPS server。不要新建重复 server 或覆盖现有证书配置。
5. 执行 `nginx -t` 后再 reload，并验证页面、静态资源、健康接口、字幕和 AI 生成。

健康检查：`GET /yt/api/v1/health`。API 文档：`/yt/api/docs`。

## 注意

- 字幕获取依赖 YouTube 的可访问性与服务器网络；受到限制时可使用手动文本模式。
- 视频字幕会发送到阿里云百炼，请仅处理有权使用的视频，并遵守原视频版权及模型服务条款。
- AI 生成内容可能有误，海报保留原视频链接，发布前应人工核对。
