# Interactive 3D Christmas Tree

用 Three.js 和 Vite 构建的互动圣诞树。拖动旋转，滚轮或双指缩放。可添加照片、点击相框查看大图，也可选择本地音乐。

照片和自选音乐保存在当前浏览器的 IndexedDB 中，不会上传。更换设备、浏览器或网站来源后需重新添加。

## 本地运行

使用 Node.js 24、npm 和支持 WebGL 2 的浏览器。在项目根目录运行以下命令。

```sh
npm ci
npm run dev
```

打开终端显示的 Local 地址。Windows 也可双击 `start.bat`。首次安装需要联网。开发和预览服务允许局域网访问，请在可信网络中使用。

运行 `npm run build` 生成 `dist/`，再运行 `npm run preview` 预览。请通过 HTTP 访问，避免直接双击 HTML。

## 图片与性能测试

`src/images/` 中的 WebP 图片已预处理，直接构建即可。需要更换整套素材时，在本地准备 `greeting.png`、`winter.png`、`memories.png`（正方形九宫格），使用安装了 Chrome 的电脑运行 `npm run images -- <素材目录>`。此操作会覆盖 11 张 WebP，请先备份。原始图片无需放入 `public/`。

启动开发服务后，在另一个终端运行 `node tests/examples.mjs`，检查示例图加载、失败处理及相册恢复。

## GitHub Pages

1. 确认 `public/` 和 `src/images/` 中的素材可以公开。保留 `vendor/three/` 及其许可证。
2. 在仓库的 Settings → Pages → Build and deployment 中，将 Source 设为 GitHub Actions。
3. 推送到 `main`，或在 Actions 中选择该分支手动运行 Deploy to GitHub Pages。
4. 工作流仅发布 `dist/`。成功后从部署记录打开网站。
