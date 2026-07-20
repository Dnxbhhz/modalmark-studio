# ModalMark Studio

一个完全运行在浏览器中的多模态数据标注工作台，支持 2D 图片与视频、3D 点云和时序数据。项目不依赖后端服务，适合作为标注交互、前端图形编辑和本地数据处理能力的展示项目。

A browser-only multimodal annotation workbench for 2D images and videos, 3D point clouds, and time-series data. It requires no backend service and demonstrates frontend graphics editing, media processing, and local data workflows.

[中文](#中文) · [English](#english)

---

<a id="中文"></a>

## 中文

### 功能概览

#### 2D 图片与视频标注

- 支持图片、图片 ZIP 数据集和常见视频格式。
- 基于 Konva 实现矩形、椭圆、多边形、折线、点、2D 立方体和 Mask 笔刷标注。
- 支持形状选择、拖拽、缩放、顶点编辑、方向翻转、起点设置和右键菜单。
- 支持逐帧浏览、进度拖拽、播放/暂停、首尾帧跳转和撤销/重做。
- 支持轨迹关键帧、插值、可见性切换以及轨迹合并与分割。
- 视频播放直接使用浏览器媒体解码，暂停和切帧时生成稳定的标注帧画面。

#### 3D 点云标注

- 基于 Three.js 和 PCDLoader 展示 PCD 点云。
- 支持直接上传 PCD，或上传包含点云、参考图片和标定配置的 ZIP 数据集。
- 支持 3D Cuboid 形状与轨迹、关键帧插值、可见性、合并和分割。
- 提供透视图以及前视、侧视、俯视三视图，可编辑 Cuboid 的位置、尺寸和旋转。
- 支持套索分割点云、擦除分割区域和对象管理。
- 提供纯色、高度、纹理叠加和浏览器端自动聚类显示模式。
- 当同名参考图片和有效标定参数可用时，可显示参考图片并投影点云纹理。

#### 时序数据标注

- 支持上传 JSON 时序数据，并自动分析字段结构。
- 通过表格树查看完整原始数据，配置时间字段、数值字段和标签规则。
- 支持曲线缩放、范围拖拽、区间标注和右键删除。
- 支持保存浏览器本地草稿，并导出带标注的 JSON 或 CSV。

#### 本地任务管理

- 内置图片、视频、点云和时序示例任务。
- 可创建、进入和删除本地任务。
- 自动分析上传内容并判断任务类型；包含 PCD 的 ZIP 会优先识别为 3D 点云任务。
- 任务元数据和上传的源文件保存在 IndexedDB，不会发送到服务器。
- 支持亮色与暗色主题。

### 支持的数据

| 任务类型 | 支持的输入                                         |
| -------- | -------------------------------------------------- |
| 2D 图片  | PNG、JPEG、WebP、GIF、BMP、AVIF，或包含图片的 ZIP  |
| 2D 视频  | MP4、MOV、M4V、WebM、OGG                           |
| 3D 点云  | 一个或多个 PCD，或包含 PCD、图片和 JSON 配置的 ZIP |
| 时序数据 | JSON                                               |

3D ZIP 推荐使用同名文件关联点云帧与参考图片：

```text
point-cloud-task.zip
├── pcd/
│   ├── 0000000000.pcd
│   └── 0000000001.pcd
├── img/
│   ├── 0000000000.png
│   └── 0000000001.png
└── config.json
```

`config.json` 需要包含相机投影、校正矩阵以及激光雷达到相机的旋转和平移参数。缺少配置时仍可进行普通点云标注，但纹理叠加不可用。

### 技术栈

- React 19、TypeScript、Vite
- Tailwind CSS、shadcn/ui、Radix UI
- React Router
- Konva、react-konva
- Three.js、camera-controls
- D3
- JSZip、IndexedDB、Web Worker
- ESLint、Oxlint、Prettier

### 本地运行

请先安装 Node.js 和 pnpm，然后执行：

```bash
pnpm install
pnpm dev
```

Vite 会在终端输出本地访问地址。

常用命令：

```bash
pnpm dev          # 启动开发服务器
pnpm lint         # ESLint 检查
pnpm lint:ox      # Oxlint 检查
pnpm format:check # 检查代码格式
pnpm build        # 类型检查并构建生产版本
pnpm preview      # 预览生产构建
```

### GitHub Pages 部署

项目已包含 [GitHub Actions 部署流程](./.github/workflows/deploy.yml)。将代码推送到 `main` 分支后，在仓库的 `Settings → Pages` 中把 `Source` 设置为 `GitHub Actions`，后续推送会自动构建并发布。

默认站点地址：<https://dnxbhhz.github.io/modalmark-studio/>

生产构建使用 `/modalmark-studio/` 资源基础路径，并采用 Hash 路由，使任务详情页可以在 GitHub Pages 上直接刷新。

### 项目结构

```text
src/
├── assets/                    # 内置示例图片、视频、点云和时序数据
├── components/
│   ├── annotation/
│   │   ├── 2d/               # 2D 画布、工具、轨迹及媒体数据源
│   │   ├── 3d/               # 点云画布、三视图、Cuboid 和分割工具
│   │   ├── timeseries/       # 时序数据解析、规则配置和图表标注
│   │   └── components/       # 标注工作台共享组件
│   ├── layout/               # 应用级布局
│   ├── tasks/                # 任务创建、识别和 IndexedDB 存储
│   └── ui/                   # shadcn/ui 基础组件
├── data/                      # 示例任务定义
├── lib/                       # 路由和通用工具
└── pages/                     # 首页与标注工作区页面
```

### 数据与隐私

本项目没有后端接口。用户上传的文件、任务信息以及手动保存的 2D、3D、时序标注文档都保存在当前浏览器的 IndexedDB 中；localStorage 仅用于兼容旧版本时序草稿迁移。清理站点数据、使用无痕模式或更换浏览器后，本地任务可能无法恢复；重要结果请及时导出。

### 当前限制

- 大型 ZIP、长视频和高密度点云会受到浏览器内存及解码性能限制。
- 任务数据不会在不同设备或浏览器之间同步。
- 当前重点是前端标注交互，尚未接入账号、协作、审核和服务端数据版本管理。

### 许可证

项目代码基于 [MIT License](./LICENSE) 开源。内置示例数据和第三方依赖仍分别遵循其原始许可证与使用条款。

---

<a id="english"></a>

## English

### Features

#### 2D Image and Video Annotation

- Loads individual images, image ZIP datasets, and common video formats.
- Uses Konva for rectangles, ellipses, polygons, polylines, points, 2D cuboids, and mask brushes.
- Supports selection, dragging, resizing, vertex editing, direction reversal, start-point selection, and context menus.
- Includes frame navigation, a draggable timeline, playback controls, first/last-frame actions, undo, and redo.
- Supports track keyframes, interpolation, visibility states, track merging, and track splitting.
- Uses native browser video decoding during playback and stable extracted frames while paused or seeking.

#### 3D Point Cloud Annotation

- Renders PCD point clouds with Three.js and PCDLoader.
- Loads individual PCD files or ZIP datasets containing point clouds, reference images, and calibration data.
- Supports 3D cuboid shapes and tracks, keyframe interpolation, visibility states, merging, and splitting.
- Provides perspective, front, side, and top views for editing cuboid position, size, and rotation.
- Includes lasso-based point-cloud segmentation, erasing, and object management.
- Offers solid, height, image-texture, and browser-side automatic clustering display modes.
- Displays matching reference images and enables texture projection when valid calibration data is available.

#### Time-Series Annotation

- Loads JSON time-series datasets and analyzes their field structure.
- Provides a tree table for the complete source data and controls for time, value, and label rules.
- Supports chart zooming, draggable ranges, interval annotations, and context-menu deletion.
- Saves local drafts and exports annotated JSON or CSV files.

#### Local Task Management

- Includes built-in image, video, point-cloud, and time-series examples.
- Creates, opens, and deletes local tasks.
- Detects task types from uploaded contents. A ZIP containing PCD files is classified as a 3D task before images or JSON metadata are considered.
- Stores task metadata and uploaded source files in IndexedDB without sending them to a server.
- Supports light and dark themes.

### Supported Data

| Task           | Input formats                                                                |
| -------------- | ---------------------------------------------------------------------------- |
| 2D image       | PNG, JPEG, WebP, GIF, BMP, AVIF, or an image ZIP                             |
| 2D video       | MP4, MOV, M4V, WebM, OGG                                                     |
| 3D point cloud | One or more PCD files, or a ZIP containing PCD, images, and JSON calibration |
| Time series    | JSON                                                                         |

For 3D ZIP datasets, use matching stems to associate point-cloud frames with reference images:

```text
point-cloud-task.zip
├── pcd/
│   ├── 0000000000.pcd
│   └── 0000000001.pcd
├── img/
│   ├── 0000000000.png
│   └── 0000000001.png
└── config.json
```

`config.json` should contain the camera projection and rectification matrices together with the LiDAR-to-camera rotation and translation. Point-cloud annotation still works without this file, but image texture projection is unavailable.

### Tech Stack

- React 19, TypeScript, Vite
- Tailwind CSS, shadcn/ui, Radix UI
- React Router
- Konva, react-konva
- Three.js, camera-controls
- D3
- JSZip, IndexedDB, Web Workers
- ESLint, Oxlint, Prettier

### Getting Started

Install Node.js and pnpm, then run:

```bash
pnpm install
pnpm dev
```

Vite prints the local development URL in the terminal.

Available commands:

```bash
pnpm dev          # Start the development server
pnpm lint         # Run ESLint
pnpm lint:ox      # Run Oxlint
pnpm format:check # Check formatting
pnpm build        # Type-check and build for production
pnpm preview      # Preview the production build
```

### GitHub Pages Deployment

The repository includes a [GitHub Actions deployment workflow](./.github/workflows/deploy.yml). After pushing the project to the `main` branch, open `Settings → Pages` in the GitHub repository and set `Source` to `GitHub Actions`. Future pushes will build and deploy the site automatically.

Default site URL: <https://dnxbhhz.github.io/modalmark-studio/>

Production builds use the `/modalmark-studio/` asset base and hash-based routing so annotation task URLs remain refreshable on GitHub Pages.

### Project Structure

```text
src/
├── assets/                    # Built-in image, video, point-cloud, and time-series data
├── components/
│   ├── annotation/
│   │   ├── 2d/               # 2D canvas, tools, tracks, and media sources
│   │   ├── 3d/               # Point-cloud canvas, orthographic views, cuboids, segmentation
│   │   ├── timeseries/       # Data parsing, rule setup, and chart annotation
│   │   └── components/       # Components shared by annotation workspaces
│   ├── layout/               # Application layout
│   ├── tasks/                # Task creation, detection, and IndexedDB storage
│   └── ui/                   # shadcn/ui primitives
├── data/                      # Demo task definitions
├── lib/                       # Routing and shared utilities
└── pages/                     # Home and annotation workspace pages
```

### Data and Privacy

This project has no backend API. Uploaded files, task metadata, and manually saved 2D, 3D, and time-series annotation documents remain in the current browser's IndexedDB. localStorage is used only to migrate drafts created by earlier versions. Clearing site data, using private browsing, or switching browsers can make local tasks unavailable. Export important results when needed.

### Current Limitations

- Large ZIP archives, long videos, and dense point clouds are limited by browser memory and decoding performance.
- Tasks are not synchronized across devices or browsers.
- The current focus is frontend annotation interaction; accounts, collaboration, review workflows, and server-side dataset versioning are not included.

### License

The project source code is released under the [MIT License](./LICENSE). Built-in sample datasets and third-party dependencies remain subject to their respective licenses and terms.
