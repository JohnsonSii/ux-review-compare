"""读取本地截图与 JSON 清单，生成独立的逐页复核 HTML。"""

import argparse
import base64
from datetime import date
from hashlib import sha256
from io import BytesIO
import json
import re
from tempfile import NamedTemporaryFile
from pathlib import Path

from PIL import Image, ImageChops

ASSETS = Path(__file__).resolve().parents[1] / "assets"


def optional_text(obj, key):
    value = obj.get(key, "")
    if not isinstance(value, str):
        raise ValueError(f"{key} 必须是文本")
    return value.strip()


def required(obj, key):
    value = obj.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{key} 必须是非空文本")
    return value.strip()


def rows(obj, key):
    value = obj.get(key)
    if not isinstance(value, list) or not value or not all(isinstance(v, dict) for v in value):
        raise ValueError(f"{key} 必须是非空对象数组")
    return value


def unique(items):
    names = [item["name"] for item in items]
    if len(names) != len(set(names)):
        raise ValueError(f"同级名称重复，请区分场景或页面：{names}")


def store_png(image, images):
    buf = BytesIO()
    image.save(buf, format="PNG")
    data = buf.getvalue()
    key = sha256(data).hexdigest()
    if key not in images:
        images[key] = base64.b64encode(data).decode("ascii")
    return key


def picture(path, images):
    with Image.open(path) as source:
        if getattr(source, "is_animated", False) or source.getexif().get(274, 1) != 1:
            raise ValueError(f"请提供方向正常的静态截图：{path}")
        image = source.convert("RGBA")
        image.info.clear()
    # 统一解码再无损编码，移除附带的文件元数据。
    return store_png(image, images), image


def frame(item, index, folder, images):
    dimensions = item.get("dimensions", {})
    if not isinstance(dimensions, dict):
        raise ValueError("dimensions 应为维度名称与取值组成的对象")
    # 兼容原清单，平台和其他条件使用同一套选择逻辑。
    if "platform" in item:
        if "平台" in dimensions:
            raise ValueError("platform 和 dimensions.平台 请只填一个")
        dimensions = {"平台": required(item, "platform"), **dimensions}
    for key, value in dimensions.items():
        if not key.strip() or key != key.strip() or key in {"截图尺寸", "画面", "场景"}:
            raise ValueError(f"自定义维度名为空、有首尾空格或与内置项重名：{key}")
        if not isinstance(value, (str, int, float)) or isinstance(value, bool) or not str(value).strip():
            raise ValueError(f"{key} 需要非空文本或数字")
        dimensions[key] = str(value).strip()
    name = required(item, "name") if "name" in item else ""
    a, before = picture(folder / required(item, "before"), images)
    b, after = picture(folder / required(item, "after"), images)
    if before.size != after.size:
        raise ValueError(f"第 {index} 组截图尺寸不一致 {before.size} / {after.size}，请同尺寸重拍")
    diff = ImageChops.difference(before, after)
    # RGBA 的 getbbox 默认只考虑透明通道，改用各通道最大差值计数。
    red, green, blue, alpha = diff.split()
    delta = ImageChops.lighter(ImageChops.lighter(red, green), ImageChops.lighter(blue, alpha))
    w, h = before.size
    count = w*h - delta.histogram()[0]
    # 二值蒙版保留每个变化像素，着色由阅读器完成。
    mask = store_png(delta.point(lambda v: 255 if v else 0, "1"), images) if count else None
    evidence = item.get("evidence", [])
    if not isinstance(evidence, list) or any(
        not isinstance(row, list) or len(row) != 3
        or not all(isinstance(cell, (str, int, float)) and not isinstance(cell, bool) and str(cell).strip() for cell in row)
        for row in evidence
    ):
        raise ValueError("evidence 需要三列数组，依次为量测项、修复前、修复后")
    return dict(k=str(index), name=name, w=w, h=h,
                dimensions=dimensions,
                a=a, b=b, d=count, mask=mask, evidence=evidence,
                unit=required(item, "unit") if evidence else "",
                method=required(item, "method") if evidence else "")


def unique_fields(pairs):
    result = {}
    for name, value in pairs:
        if name in result:
            raise ValueError(f"JSON 中存在重复字段：{name}")
        result[name] = value
    return result


def compile_report(manifest):
    folder = manifest.parent
    data = json.loads(manifest.read_text(encoding="utf-8-sig"), object_pairs_hook=unique_fields)
    if not isinstance(data, dict):
        raise ValueError("清单顶层必须是 JSON 对象")
    json.dumps(data, allow_nan=False)
    info = {key: required(data, key) for key in ("title", "base", "head", "scope", "verification")}
    labels = data.get("labels", ["修复前", "修复后"])
    if (not isinstance(labels, list) or len(labels) != 2 or labels[0] == labels[1]
            or not all(isinstance(v, str) and re.fullmatch(r"[\w-]{1,6}", v) for v in labels)):
        raise ValueError("labels 需要两个不同的短标签，限 1～6 个汉字、字母、数字、下划线或连字符")
    info["labels"] = labels
    images, pages = {}, []
    total = groups = 0
    for no, entry in enumerate(rows(data, "pages"), 1):
        page = {k: required(entry, k) for k in ("name", "group", "headline", "why", "fix", "look")}
        if not isinstance(entry.get("priority", False), bool):
            raise ValueError(f'第 {no} 页的 priority 必须是布尔值')
        states = []
        for i, scene in enumerate(rows(entry, "scenes"), 1):
            frames = []
            for j, pair in enumerate(rows(scene, "pairs"), 1):
                try:
                    frames.append(frame(pair, j, folder, images))
                except (ValueError, OSError, Image.DecompressionBombError) as exc:
                    raise ValueError(f"第 {no} 页 / 场景 {i} / 对照 {j}：{exc}") from exc
            identities = {(f["name"], f["w"], f["h"], tuple(sorted(f["dimensions"].items())))
                          for f in frames}
            if len(identities) != len(frames):
                raise ValueError(f'{page["name"]} 中有完全相同的对照条件，请用 name 或 dimensions 区分')
            states.append(dict(k=str(i), name=required(scene, "name"),
                               note=optional_text(scene, "note"), images=frames))
            total += len(frames)
        unique(states)
        groups += len(states)
        changed = any(f["d"] for sc in states for f in sc["images"])
        refs = entry.get("refs", [])
        if not isinstance(refs, list) or not all(isinstance(r, str) for r in refs):
            raise ValueError("refs 需要文本数组")
        page.update(no=no, route=optional_text(entry, "route"), refs=refs, states=states,
                    level="A" if entry.get("priority") is True else ("B" if changed else "C"),
                    diff=changed)
        pages.append(page)
    unique(pages)
    info.update(pages=pages, stats=dict(groups=groups, pictures=total,
                                       visible=sum(p["diff"] for p in pages)))
    # 同一清单和画面重复构建时沿用批注，页面重排或版本变更后隔离。
    # 派生显示资源不参与身份计算，旧版 JSON 意见仍可导入。
    masks = [(f, f.pop("mask")) for p in pages for sc in p["states"] for f in sc["images"]]
    info["id"] = sha256(json.dumps(info, sort_keys=True).encode()).hexdigest()
    for f, mask in masks:
        f["mask"] = mask
    info["date"] = date.today().isoformat()
    return info, images


def build(manifest, output):
    if output is None:
        info, _ = compile_report(manifest)
        print(f'校验通过，{len(info["pages"])} 页，{info["stats"]["pictures"]} 组对照')
        return
    if output.suffix.lower() != ".html" or output.resolve() == manifest.resolve():
        raise ValueError("输出请使用独立的 .html 文件")
    info, images = compile_report(manifest)
    template = (ASSETS / "report.html").read_text(encoding="utf-8")
    script = (ASSETS / "review.js").read_text(encoding="utf-8")
    # 最后注入文本，避免用户文案被当作模板指令或结束 script 标签。
    labels = dict(zip(("修复前", "修复后"), info["labels"]))
    layout = re.sub("修复前|修复后", lambda m: labels[m.group()], template.replace("/*@@SCRIPT@@*/", script))
    encoded = json.dumps(info, ensure_ascii=False, allow_nan=False).replace("<", r"\u003c")
    html = (layout
            .replace("@@PNG@@", json.dumps(images)).replace("@@DATA@@", encoded))
    output.parent.mkdir(parents=True, exist_ok=True)
    # 同目录写完再替换，构建中断不会损坏旧报告。
    with NamedTemporaryFile(dir=output.parent, delete=False) as tmp:
        path = Path(tmp.name)
    try:
        path.write_text(html, encoding="utf-8")
        path.replace(output)
    finally:
        path.unlink(missing_ok=True)
    stats = info["stats"]
    print(f'{len(info["pages"])} 页，{stats["groups"]} 个场景，{stats["pictures"]} 组对照 → {output}')


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path, help="本地 JSON 清单")
    parser.add_argument("output", type=Path, nargs="?", help="输出的 .html 路径")
    parser.add_argument("--check", action="store_true", help="校验清单与截图，不写入报告")
    args = parser.parse_args()
    if args.check == (args.output is not None):
        parser.error("请指定输出路径或 --check，二者选一")
    try:
        build(args.manifest, args.output)
    except (ValueError, OSError, AttributeError, Image.DecompressionBombError) as exc:
        parser.error(str(exc))
