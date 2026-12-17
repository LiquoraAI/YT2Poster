YT2Poster 2.0.20 使用说明
====================

1. 复制 .env.example 为 .env。
2. 在 .env 中填写 DASHSCOPE_API_KEY，生成模型为 DeepSeek V4.1 Flash。
3. macOS / Linux 运行 ./start_server.sh；Windows 双击 start_server.bat。
4. 打开 http://127.0.0.1:5173/yt/。
5. 粘贴 YouTube 链接，选择内容风格和输出语言，点击“生成我的海报”。
6. 系统会自动获取视频字幕。如果视频没有可用字幕，请换一个有字幕的视频。
7. 可复制海报文案，或选择 Liquora 色系后导出 2 倍分辨率 PNG。
8. 历史海报位于页面下方，在当前浏览器保留 7 天。

生产地址：https://go.liquora.ai/yt/
完整架构、配置和部署说明见 README.md。
