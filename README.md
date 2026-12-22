# UX Review Compare

**把两版界面放进同一个离线 HTML，逐页看变化，把意见留在对应的截图上。**

适合交给 Agent 做改版评审、方案对照和视觉回归，也能单独作为 Python 命令行工具使用。审核人只需浏览器，无需安装 Python、启动服务或登录账号。

[运行示例](#运行示例) · [安装技能](#安装技能) · [接入自己的截图](#接入自己的截图) · [交接审核意见](#交接审核意见) · [故障排查](#故障排查)

![并排复核一张日程界面。左侧可检索页面，中间对比时间列和新增按钮，右侧展示问题、量测与审核意见。](docs/preview.png)

## 运行示例

仓库附带一套虚构的日程界面和 [完整清单](examples/review.json)。使用 Python 3.10 或更高版本，在 macOS 或 Linux 执行以下命令。

```sh
git clone https://github.com/JohnsonSii/ux-review-compare.git
cd ux-review-compare
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python scripts/build.py examples/review.json out/review.html
```

Windows PowerShell 用户在下载仓库后进入仓库根目录，执行以下命令。

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe scripts\build.py examples\review.json out\review.html
```

双击 **`out/review.html`**，会看到 2 个页面、2 个场景、6 组对照。试着完成一次审核。

1. 打开「今日安排」，点「并排」。查看时间从右侧移到左侧后，是否更容易沿同一列查找。
2. 切到「长标题」，检查标题换行。此条件只采集了浅色图，主题切换会自动隐藏。
3. 点「叠图」，拖动分界线，按 **D** 标出变化像素。查看右侧量测，新增按钮高度从 28 增至 44 CSS px。
4. 在「当前对照批注」写下具体问题，给整页标记「需调整」，导出 JSON。打开第二页对照样本，确认画面相同时差异按钮已禁用。

![橙色标出变化的文字和按钮，滑块与分界线同步。](docs/diff.png)

## 安装技能

将整个仓库放进 Agent 支持的技能目录。若已经运行过上面的示例，可在仓库根目录创建链接，让多个入口共享一次更新。

```sh
mkdir -p "$HOME/.agents/skills"
ln -s "$PWD" "$HOME/.agents/skills/ux-review-compare"
```

已有同名入口时请先核对它指向的目录。其他技能目录也可使用同样方式。没有技能发现机制的 Agent 可以直接读取 [SKILL.md](SKILL.md)，需要同时保留 `assets/` 和 `scripts/`。

在支持显式调用的 Agent 中试试这段话。

> 使用 $ux-review-compare 评审这次改版。根据项目和改动选择需要覆盖的场景，说明证据来自哪里。给我一份可离线打开、能逐组批注的 HTML。没有验证的部分请单独说明。

**由执行任务的 Agent 决定采集范围。** 用户指定的范围优先。没有指定时，Agent 根据项目、改动风险和可用证据选择目标端与条件。生成器只消费清单和本地图片，不启动被测项目，也不假设任何设备、分辨率或浏览器内核。

## 接入自己的截图

把两张同尺寸的图片命名为 `before.png` 和 `after.png`，放到 `review.json` 旁边。下面是一份可直接修改的最小清单。

```json
{
  "title": "搜索结果复核",
  "base": "当前版本",
  "head": "设计提案 B",
  "labels": ["现状", "方案"],
  "scope": "搜索结果中的长标题",
  "verification": "对照用户截图和设计稿，尚未验证实际交互。",
  "pages": [{
    "group": "搜索",
    "name": "搜索结果",
    "headline": "长标题与操作入口",
    "why": "标题换行后，操作入口会被挤出可见区域。",
    "fix": "提案为操作入口预留固定空间。",
    "look": "检查第二行末尾与右侧图标之间的距离。",
    "scenes": [{
      "name": "有结果",
      "pairs": [{"before": "before.png", "after": "after.png"}]
    }]
  }]
}
```

```sh
.venv/bin/python scripts/build.py --check review.json
.venv/bin/python scripts/build.py review.json out/review.html
```

图片路径相对 **清单文件** 解析。每组两侧必须等宽等高，以免叠图产生假位移。不同组之间的尺寸可以不同。请保持数据、滚动位置和加载状态一致，只改变要研究的变量。

### 什么时候需要增加条件

一个页面可以有多个场景，每个场景包含一组或多组截图。假设同一画面要比较「访客」和「成员」，可以把上面的 `pairs` 替换为以下数组。

```json
[
  {"dimensions": {"角色": "访客"}, "before": "guest-a.png", "after": "guest-b.png"},
  {"dimensions": {"角色": "成员"}, "before": "member-a.png", "after": "member-b.png"}
]
```

| 可选字段 | 写在哪一层 | 用途 |
| --- | --- | --- |
| `labels` | 根 | 两个不同的短标签，默认「修复前」「修复后」。每个限 1～6 个字母、汉字、数字、下划线或连字符 |
| `priority` | 页面 | 设为 `true` 后优先核对，前六个重点页出现在顶部 |
| `route`、`refs` | 页面 | 路由文本和来源字符串数组，支持搜索 |
| `note` | 场景 | 特殊条件、证据限制或看图提示 |
| `dimensions` | 截图对 | 自定义键值，按清单顺序逐级筛选。值使用文本或数字。保留名为「场景」「截图尺寸」「画面」 |
| `name` | 截图对 | 区分同条件同尺寸下的不同画面，例如首屏与局部 |
| `evidence`、`unit`、`method` | 截图对 | 量测数据、单位及方法，例如 `[["按钮高度",28,44]]`、`"CSS px"`、`"读取按钮布局框高度"` |

只展示实际采集的组合。旧清单中的 `platform` 等价于 `dimensions` 内的「平台」，两者选填一个即可。未提供量测时，报告不会把截图像素推算成触控尺寸。

## 交接审核意见

- **发给审核人**　发送生成的 HTML。截图和脚本已内嵌，打开报告不需要网络。报告包含完整图片与文字，发出前请核对脱敏情况。
- **审核人回传**　整页状态可选待审核、通过或需调整。页面意见记录总评，单组批注绑定场景与条件。点「导出意见」保存 JSON。直接转发原 HTML 不会附带本机意见。
- **接收人继续审核**　在同一份报告中点「导入意见」。报告编号不一致时拒绝导入。已有意见需确认后才会替换，多人的文件请分别保留。导入不会自动合并。
- **版本变化后**　保留原报告和原 JSON。清单或截图改变可能生成新编号。浏览器存储受隐私设置和文件路径影响，交付以导出的文件为准。

| 操作 | 说明 |
| --- | --- |
| 拖动滑块或图中分界线 | 0% 为完整基线，100% 为完整对照版本。并排时基线在左 |
| D | 橙色高亮 RGBA 任一通道不同的像素，不判定体验优劣 |
| G、Shift + 单击 | 显示参考线、固定或取消横线。单位为截图像素 |
| ← / → | 翻页。原图弹窗内切换版本 |
| / | 聚焦目录搜索 |

## 故障排查

| 现象 | 处理方法 |
| --- | --- |
| 找不到 `PIL` | 用运行脚本的同一个 Python 执行 `-m pip install -r requirements.txt` |
| 提示截图尺寸不一致 | 按报错中的页、场景、对照序号定位，在相同条件下重新截图，避免拉伸或裁切 |
| 某个切换项消失 | 查看当前上级选择下是否确实存在多种取值。单一取值只在摘要出现 |
| 文件较大或打开较慢 | 相同图片自动去重。大量长图仍会占用内存，可按模块拆分报告 |
| 重新打开后意见为空 | 核对报告编号与文件路径，导入之前保存的 JSON |

## 开发与验证

构建只依赖 Pillow。以下第一条命令运行生成器测试。交互测试另需 Playwright 和本机 Chrome，在隔离会话里验证阅读器，测试环境不影响被审项目的端选择。

```sh
.venv/bin/python -m unittest discover -s tests
.venv/bin/python -m pip install playwright
.venv/bin/python tests/smoke.py
```

[技能指令](SKILL.md) · [构建脚本](scripts/build.py) · [页面模板](assets/report.html) · [交互逻辑](assets/review.js)
