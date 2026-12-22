"""不依赖浏览器的生成器回归测试。"""

import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from build import build, compile_report


class ReportTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.manifest = self.folder / "review.json"
        self.report = self.folder / "review.html"
        self.data = json.loads((ROOT / "examples/review.json").read_text(encoding="utf-8"))
        self.data["pages"] = self.data["pages"][:1]
        self.scene = self.data["pages"][0]["scenes"][0]
        self.pair = {"before": "a.png", "after": "b.png"}
        self.scene["pairs"] = [self.pair]
        pic = Image.new("RGBA", (4, 3), "white")
        pic.save(self.folder / "a.png")
        pic.putpixel((2, 1), (255, 255, 255, 128))
        pic.save(self.folder / "b.png")

    def write(self):
        self.manifest.write_text(json.dumps(self.data), encoding="utf-8")
        return self.manifest

    def test_alpha_and_report_identity(self):
        info, _ = compile_report(self.write())
        self.assertEqual(info["pages"][0]["states"][0]["images"][0]["d"], 1)
        self.assertEqual(info["id"], compile_report(self.write())[0]["id"])
        self.data["head"] = "另一版"
        self.assertNotEqual(info["id"], compile_report(self.write())[0]["id"])

    def test_custom_labels_and_escaping(self):
        self.data["labels"] = ["现状", "方案"]
        self.scene["note"] = "</script><script>alert(0)</script>"
        build(self.write(), self.report)
        html = self.report.read_text(encoding="utf-8")
        self.assertNotIn(self.scene["note"], html)
        self.assertIn('data-mode="b">方案', html)
        self.assertNotIn("@@PNG@@", html)

    def test_duplicate_conditions(self):
        self.scene["pairs"].append(self.pair)
        with self.assertRaisesRegex(ValueError, "相同的对照条件"):
            compile_report(self.write())

    def test_failed_build_preserves_previous(self):
        self.report.write_text("previous")
        self.pair["after"] = "missing.png"
        with self.assertRaisesRegex(ValueError, "第 1 页 / 场景 1 / 对照 1"):
            build(self.write(), self.report)
        self.assertEqual(self.report.read_text(), "previous")

    def test_duplicate_field(self):
        self.manifest.write_text('{"title":"a","title":"b"}')
        with self.assertRaisesRegex(ValueError, "重复字段"):
            compile_report(self.manifest)

    def test_evidence_requires_source(self):
        self.pair.update(evidence=[["高度", 1, 2]], unit="px")
        with self.assertRaisesRegex(ValueError, "method"):
            compile_report(self.write())
