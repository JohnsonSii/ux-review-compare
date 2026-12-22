"""用合成数据验证自定义条件、响应式布局和审核闭环。

测试依赖已安装的 Chrome 和 Python playwright。生成报告只依赖 Pillow。
"""

from pathlib import Path
import json
import subprocess
import sys

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "out"
OUT.mkdir(exist_ok=True)
BUILD = [sys.executable, str(ROOT / "scripts/build.py"), "demo.json", "demo.html"]
SAMPLE = """
<meta charset="utf-8"><style>
body{background:#f7f7f5;color:#202b2a;font:15px system-ui;margin:32px 20px}
header,article{display:flex;align-items:center;justify-content:space-between}
button{background:#24594b;color:white;border:0;border-radius:50%;width:28px;height:28px;font-size:22px}
.new button{width:44px;height:44px}h1{font-size:26px;margin:0}header{height:56px}
p{color:#65746e}section{background:#fff;padding:0 16px;border-radius:18px}
small{color:#65746e;display:block;margin-top:7px}article{padding:22px 0;border-bottom:1px solid #eee}
article:last-child{border:0}time{color:#285d4f;font-size:14px}
.new article{flex-direction:row-reverse}
.new b{flex:1;padding-left:20px}

.dark{background:#16233a;color:#fff}.dark section{background:#263650}
.dark small,.dark time,.dark p{color:#b8d3da}.dark article{border-color:#40516a}
</style><body><p>10 月 12 日　星期一</p><header><h1>今日安排</h1><button>+</button></header>
<p>上午</p><section>
<article><b>设计周会<small>会议室 3</small></b><time>09:30</time></article>
<article><b>用户访谈<small>线上会议</small></b><time>11:00</time></article></section>
<p>下午</p><section><article><b>原型走查<small>会议室 2</small></b><time>14:00</time></article>
<article><b>整理反馈<small>个人任务</small></b><time>16:30</time></article></section>
"""


def sample(browser):
    # 由本例的日程内容决定测试条件，生产模板不依赖这些取值。
    captures = [
        ("简短", "浅色", 412, 915), ("简短", "浅色", 844, 390),
        ("简短", "深色", 412, 915), ("长标题", "浅色", 412, 915),
        ("长标题", "浅色", 512, 740),
    ]
    pairs = []
    for index, (length, theme, width, height) in enumerate(captures):
        page = browser.new_page(viewport=dict(width=width, height=height))
        page.set_content(SAMPLE)
        pair = {"dimensions": {"内容": length, "主题": theme},
                "unit": "CSS px", "method": "读取按钮及首条时间的 DOM 边界框。"}
        if theme == "深色":
            page.evaluate("document.body.classList.add('dark')")
        if length == "长标题":
            page.evaluate("document.querySelector('b').firstChild.data='设计周会与跨团队协作流程复盘、下季度计划讨论'")
        heights, positions = [], []
        for key in ("before", "after"):
            if key == "after":
                page.evaluate("document.body.classList.add('new')")
            pair[key] = f"case-{index}-{key}.png"
            heights.append(page.locator("button").bounding_box()["height"])
            positions.append(round(page.locator("time").first.bounding_box()["x"], 1))
            page.screenshot(path=OUT / pair[key])
        pair["evidence"] = [["新增按钮高度", *heights], ["首条时间左边界", *positions]]
        pairs.append(pair)
        page.close()
    baseline = pairs[0]["after"]
    return dict(title="日程逐页复核 · 示例", base="示例 A", head="示例 B",
                scope="合成日程示例，核对不同标题长度、主题和可用空间下的布局。",
                verification="使用本地静态样例渲染和 DOM 量测，未验证产品功能。",
                pages=[
                    dict(group="日程", name="今日安排", route="/today", priority=True,
                         headline="时间列与新增按钮", why="查找下一场会议时，视线要反复从标题跳到最右侧。右上角的新增按钮也偏小。",
                         fix="把时间放在每行开头，扩大新增按钮的点击范围。",
                         look="拖动分界线查看时间位置，再切换长标题检查换行。",
                         scenes=[dict(name="日程列表", pairs=pairs)]),
                    dict(group="回归", name="今日安排 · 基准复查", headline="同图对照",
                         why="演示完全相同的输入。", fix="保留原图。", look="变化像素应为零。",
                         scenes=[dict(name="对照样本", pairs=[dict(before=baseline, after=baseline)])])
                ])


def check(browser):
    page = browser.new_page(viewport=dict(width=1654, height=1000))
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((OUT / "demo.html").as_uri())
    assert not errors, errors
    assert "6 组对照" in page.inner_text("#stat")
    page.wait_for_function("document.querySelector('.topper')?.naturalWidth===412")
    page.screenshot(path=OUT / "desktop.png")
    shot = page.locator("#canvas .frame")
    clip = {**shot.bounding_box(), "height": 250}
    original = page.screenshot(clip=clip)
    page.keyboard.press("d")
    assert page.locator(".diff-mask").count() == 1
    assert page.screenshot(clip=clip) != original
    page.keyboard.press("d")
    assert page.screenshot(clip=clip) == original
    page.evaluate("window.scrollTo(0, 0)")
    page.set_viewport_size(dict(width=390, height=844))
    page.locator("#rail").evaluate("el=>Promise.all(el.getAnimations().map(a=>a.finished))")
    page.screenshot(path=OUT / "mobile.png", animations="disabled")
    page.set_viewport_size(dict(width=1654, height=1000))
    box = page.locator("#canvas .frame").bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + 35)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] * .72, box["y"] + 35)
    page.mouse.up()
    assert abs(float(page.input_value("#split")) - 72) < 1
    assert abs(page.locator(".divider").bounding_box()["x"] - box["x"] - box["width"] * .72) < 2
    for pos, version in [(0, "a"), (100, "b")]:
        page.locator("#split").press("Home" if not pos else "End")
        assert page.locator(".shot").get_attribute("data-only") == version
        assert page.is_visible(".topper") == bool(pos)
    page.click('[data-mode="side"]')
    assert page.locator(".shot").count() == 2
    def pick(name):
        page.locator("#states").get_by_role("button", name=name, exact=True).click()

    assert "平台" not in page.inner_text("#states")
    pick("深色")
    assert "主题 深色" in page.inner_text("#current")
    assert "截图尺寸" not in page.inner_text("#states")
    pick("长标题")
    assert "主题" not in page.inner_text("#states")
    assert "深色" not in page.inner_text("#current")
    pick("512 × 740 px")
    assert "512 × 740" in page.inner_text("#figInfo")
    pick("简短")
    pick("844 × 390 px")
    page.wait_for_url("**#1/1/2")
    page.reload()
    assert "844 × 390" in page.inner_text("#current")
    page.click("#linesBtn")
    page.fill("#rowVal", "72")
    assert page.is_visible(".line")
    page.click("#zoomBtn")
    page.click("#two")
    assert page.locator("#zoomImg").bounding_box()["width"] == 1688
    page.keyboard.press("Escape")
    page.click("[data-mark=redo]")
    page.fill("#memo", "复核时间列")
    page.click("#pairNotes summary")
    page.fill("#pairMemo", "检查横向留白")
    pick("深色")
    assert page.input_value("#pairMemo") == ""
    page.fill("#pairMemo", "检查深色对比度")
    page.click("#otherNotes button")
    assert page.input_value("#pairMemo") == "检查横向留白"
    page.wait_for_url("**#1/1/2")
    page.reload()
    assert page.input_value("#memo") == "复核时间列"
    with page.expect_download() as download:
        page.click("#export")
    result = json.loads(download.value.path().read_text())
    assert result["审核"][0]["状态"] == "需调整" and result["审核"][0]["意见"] == "复核时间列"
    assert "844 × 390" in result["审核"][0]["最近标记场景"]
    assert len(result["审核"][0]["对照批注"]) == 2
    page.fill("#memo", "本地未导出")
    def restore(data):
        page.set_input_files("#feedbackFile", {"name": "意见.json", "mimeType": "application/json",
                             "buffer": json.dumps(data).encode()})
    restore({**result, "编号": "其他报告"})
    page.get_by_text("报告编号不一致", exact=False).wait_for()
    assert page.input_value("#memo") == "本地未导出"
    page.once("dialog", lambda dialog: dialog.accept())
    restore(result)
    page.get_by_text("已导入 1 页的意见").wait_for()
    assert page.input_value("#memo") == "复核时间列"
    assert page.input_value("#pairMemo") == "检查横向留白"
    page.fill("#search", "基准")
    assert page.is_disabled("#highlight")
    assert not page.locator("#states").inner_text()
    assert "像素相同" in page.inner_text("#figInfo")
    page.click("#reset")
    page.click("#prev")
    for width in (390, 320, 768, 1024):
        page.set_viewport_size(dict(width=width, height=844))
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), width
        if width == 390:
            page.click("#navBtn")
            page.click('[data-page="1"]')
    assert not errors, errors
    page.close()


def check_preview_width(browser, data):
    """用同一画面的普通和高分辨率截图验证适宽预览。"""
    from copy import deepcopy
    from PIL import Image

    data = deepcopy(data)
    pairs = data["pages"][0]["scenes"][0]["pairs"]
    source = pairs[0]
    pairs.clear()
    sizes = [(786, 1704), (393, 852), (1920, 1080), (786, 5000)]
    for w, h in sizes:
        pair = {}
        for key in ("before", "after"):
            pair[key] = f"preview-{w}-{h}-{key}.png"
            with Image.open(OUT / source[key]) as image:
                image.resize((w, h)).save(OUT / pair[key])
        pairs.append(pair)
    (OUT / "preview.json").write_text(json.dumps(data))
    subprocess.run(BUILD[:-2] + ["preview.json", "preview.html"], cwd=OUT, check=True)
    page = browser.new_page(viewport=dict(width=1512, height=768))
    page.goto((OUT / "preview.html").as_uri())
    frames = page.locator("#canvas .frame")
    first = frames.first.bounding_box()
    assert 240 <= first["width"] <= 320 and first["height"] < 768, first
    assert abs(first["width"] - page.locator(".scrub").bounding_box()["width"]) < 1
    # 把对照工具栏滚到页头下方后，普通竖图应可完整查看。
    page.evaluate("""() => {
        const top = document.querySelector(".compare").getBoundingClientRect().top;
        window.scrollBy(0, top - document.querySelector("#mast").offsetHeight);
    }""")
    for mode in ("side", "a", "b", "wipe"):
        page.click(f'[data-mode="{mode}"]')
        assert frames.count() == (2 if mode == "side" else 1)
        for frame in frames.all():
            box = frame.bounding_box()
            assert abs(box["width"] - first["width"]) < 1
            assert abs(box["height"] - box["width"] * 1704 / 786) < 1
            assert box["y"] + box["height"] <= page.viewport_size["height"]
        if mode == "side":
            page.screenshot(path=OUT / "preview-side.png", animations="disabled")
    page.evaluate("window.scrollTo(0, 0)")
    page.click("#zoomBtn")
    assert page.locator("#zoomImg").bounding_box()["width"] == 786
    page.keyboard.press("Escape")
    for w, h in sizes[1:]:
        page.get_by_role("button", name=f"{w} × {h} px", exact=True).click()
        box = frames.first.bounding_box()
        if w > h:
            assert abs(box["width"] - page.locator("#canvas .row").bounding_box()["width"]) < 1
        elif h == 5000:
            assert 240 <= box["width"] <= first["width"]
        else:
            assert abs(box["width"] - first["width"]) < 1
    page.set_viewport_size(dict(width=375, height=812))
    page.click('[data-mode="side"]')
    assert frames.first.bounding_box()["width"] < 375 / 2
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.close()


def check_custom(browser, data):
    # 任意维度、稀疏组合、旧版 platform、同尺寸多对图及长选项列表。
    page = browser.new_page(viewport=dict(width=320, height=700))
    first = data["pages"][0]
    single = data["pages"][1]["scenes"][0]
    first["scenes"].append(single)
    pairs = first["scenes"][0]["pairs"]
    src = pairs[0]
    pairs[:] = [dict(src, dimensions={"版本分组": f"第 {n} 组", "语言": "中文"}) for n in range(6)]
    pairs.append(dict(src, dimensions={"版本分组": "第 5 组", "语言": "日文"}))
    single["pairs"] = [dict(src, platform=v, dimensions={}) for v in ("自定义环境甲", "自定义环境乙")]
    (OUT / "custom.json").write_text(json.dumps(data))
    subprocess.run(BUILD[:-2] + ["custom.json", "custom.html"], cwd=OUT, check=True)
    page.goto((OUT / "custom.html").as_uri())
    page.select_option("#states select", label="第 5 组")
    page.click("#states button:text-is('日文')")
    assert "语言 日文" in page.inner_text("#current")
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.click("#states button:text-is('对照样本')")
    page.click("#states button:text-is('自定义环境乙')")
    assert "自定义环境乙" in page.inner_text("#current")
    assert "语言" not in page.inner_text("#states")
    page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    data = sample(browser)
    (OUT / "demo.json").write_text(json.dumps(data, ensure_ascii=False, indent=2))
    subprocess.run(BUILD, cwd=OUT, check=True)
    check_preview_width(browser, data)
    check(browser)
    check_custom(browser, data)
    browser.close()
    bad = data["pages"][0]["scenes"][0]["pairs"][0]
    bad["before"] = "case-1-before.png"
    (OUT / "bad.json").write_text(json.dumps(data))
    result = subprocess.run(BUILD[:-2] + ["bad.json", "bad.html"], cwd=OUT, capture_output=True)
    assert result.returncode and "尺寸不一致" in result.stderr.decode()
    print("动态维度、缺省条件、旧版清单、交互与尺寸校验通过")
