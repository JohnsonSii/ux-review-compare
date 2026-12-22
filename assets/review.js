"use strict";
const $ = (s) => document.querySelector(s),
  all = (s) => Array.from(document.querySelectorAll(s)),
  info = JSON.parse($("#db").textContent),
  png = JSON.parse($("#png").textContent),
  pages = info.pages,
  sum = info.stats,
  groups = new Set(pages.map((o) => o.group));
$("#png").remove();
$("#db").remove();
const ico = {
  menu: "M3 5h18 M3 12h18 M3 19h18",
  book: "M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15",
  restore: "M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5",
  diff: "M4 5h16v14H4zM12 5v14m0-4 8-8m-6 12 6-6",
  save: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
  grid: "M3 4h18v16H3zM7 2v20m10-20v20",
  back: "m15 5-7 7 7 7",
  next: "m9 5 7 7-7 7",
  zoom: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
  close: "m5 5 14 14M5 19 19 5",
};
for (const el of all("[data-icon]"))
  el.insertAdjacentHTML(
    "afterbegin",
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="' +
      ico[el.dataset.icon] +
      '"/></svg>',
  );
const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (v) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[v],
    ),
  n2 = (v) => String(v).padStart(2, "0"),
  fmt = (v) => v.toLocaleString("zh-CN"),
  tag = (txt, cls = "") =>
    '<span class="tag ' + cls + '">' + esc(txt) + "</span>";
const levels = { A: "优先核对", B: "布局细节", C: "复核保留" },
  flag = { none: "待审核", done: "通过", redo: "需调整" };
const [, , initialFrame] = location.hash.slice(1).split("/");
function conditions(f) {
  return [
    ...Object.entries(f.dimensions).map(([k, v]) => k + " " + v),
    f.w + " × " + f.h + " px",
    f.name,
  ].filter(Boolean);
}
const contextLabel = () => [scene.name, ...conditions(view)].join(" · ");
$("#navTitle").textContent = info.title;
$("#foot").textContent = info.title + "　/　" + info.date;
const quick = pages.filter((p) => p.level === "A").slice(0, 6);
$(".quick").hidden = !quick.length;
$(".quick").innerHTML =
  '<span class="small">先看这几处</span>' +
  quick
    .map((p) => '<button data-go="' + p.no + '">' + esc(p.name) + "</button>")
    .join("");

let sel,
  scene,
  view,
  available = [],
  mode = "wipe",
  guide = false,
  highlight = false,
  edge = 20,
  split = 50,
  openImg = "b",
  imgZoom = 1,
  marks = {},
  live = true,
  toastTimer,
  modified = false;
const key = "ux-review-" + info.id;
try {
  marks = JSON.parse(localStorage.getItem(key) || "{}");
  if (!marks || typeof marks !== "object" || Array.isArray(marks)) marks = {};
} catch {
  live = false;
}
const mark = (p) => marks[p.no]?.status || "none";
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(marks));
    live = true;
  } catch {
    live = false;
  }
  $("#saveState").textContent = live ? "本地已保存" : "本次有效";
  $("#saveTip").textContent = live
    ? "意见只存在此浏览器，请导出后留存。"
    : "浏览器未启用本地保存，关闭前请导出意见。";
  $("#saveTip").classList.toggle("save-off", !live);
  modified = true;
}
function toast(msg) {
  $("#popup").hidden = false;
  $("#popup").textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#popup").hidden = true), 2400);
}
function pngUrl(sha) {
  return "data:image/png;base64," + png[sha];
}
function getList() {
  const filter = $("#result").value,
    g = $("#groups").value,
    q = $("#search").value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return pages.filter(
    (p) =>
      (!g || p.group === g) &&
      (!filter ||
        (filter === "diff"
          ? p.diff
          : filter === "same"
            ? !p.diff
            : filter === "A"
              ? p.level === "A"
              : mark(p) === filter)) &&
      q.every((t) => p.index.includes(t)),
  );
}
for (const p of pages)
  p.index = [
    n2(p.no),
    p.name,
    p.group,
    p.route,
    p.headline,
    p.why,
    p.fix,
    p.look,
    ...p.states.flatMap((t) => [t.name, ...t.images.flatMap(conditions)]),
    ...p.refs,
  ]
    .join(" ")
    .toLowerCase();
for (const g of groups) $("#groups").add(new Option(g, g));
$("#stat").textContent =
  pages.length +
  " 页　·　" +
  sum.groups +
  " 个场景　·　" +
  sum.pictures +
  " 组对照";

function drawNav(reveal = false) {
  const offset = $("#list").scrollTop;
  $("#matches").textContent =
    "目录　" + available.length + " / " + pages.length;
  $("#list").innerHTML =
    available
      .map(
        (p) =>
          '<button data-page="' +
          p.no +
          '" aria-current="' +
          (p === sel ? "page" : "false") +
          '" class="' +
          (p === sel ? "selected" : "") +
          '" title="' +
          esc(p.name + "　" + p.route) +
          '"><span class="mono">' +
          n2(p.no) +
          "</span><span>" +
          esc(p.name) +
          "</span>" +
          (mark(p) === "none"
            ? '<i class="dot ' + (p.diff ? "diff " : "") + p.level + '"></i>'
            : '<b class="' +
              mark(p) +
              '">' +
              (mark(p) === "done" ? "✓" : "!") +
              "</b>") +
          "</button>",
      )
      .join("") || '<div class="empty">没有匹配的页面</div>';
  $("#list").scrollTop = offset;
  const active = $("#list .selected");
  if (reveal && active) {
    const r = active.getBoundingClientRect(),
      p = $("#list").getBoundingClientRect();
    if (r.top < p.top || r.bottom > p.bottom)
      $("#list").scrollTop +=
        r.top - p.top - Math.floor((p.height * 0.43) / r.height) * r.height;
  }
  const reviewed = pages.filter((p) => mark(p) !== "none").length;
  $("#count").textContent = "已审 " + reviewed + " / " + pages.length;
  $("#todo").textContent =
    "需调整 " + pages.filter((p) => mark(p) === "redo").length;
  $("#progress").style.width = (100 * reviewed) / pages.length + "%";
  const i = available.indexOf(sel);
  $("#prev").disabled = i <= 0;
  $("#next").disabled = i < 0 || i >= available.length - 1;
  $("#position").textContent = n2(i + 1) + " / " + n2(available.length);
}
function closeMenu() {
  document.body.classList.remove("openNav");
  $("#navBtn").setAttribute("aria-expanded", "false");
  $("#rail").inert = matchMedia("(max-width:980px)").matches;
}
function showMenu() {
  document.body.classList.add("openNav");
  $("#navBtn").setAttribute("aria-expanded", "true");
  $("#rail").inert = false;
  drawNav(true);
}
function clearFilters() {
  for (const id of ["search", "groups", "result"]) $("#" + id).value = "";
  available = getList();
}
function choose(id, k, scroll = true, keep = false) {
  const p = pages[id - 1];
  if (!p) return;
  if (!available.includes(p)) clearFilters();
  sel = p;
  selectScene(p.states.find((x) => x.k === k) || p.states[0]);
  $("#content").hidden = false;
  $("#noMatch").hidden = true;
  document.title = n2(sel.no) + " " + sel.name + " · " + info.title;
  if (!keep) closeMenu();
  drawNav(!keep);
  $("#pageTitle").innerHTML =
    '<div class="pageid"><strong>' +
    n2(p.no) +
    "</strong> / " +
    esc(p.group) +
    "　" +
    tag(levels[p.level], p.level === "A" ? "priority" : "") +
    tag(p.diff ? "有变化" : "画面相同", p.diff ? "green" : "") +
    "</div><h1>" +
    esc(p.name) +
    "</h1>";
  $("#lead").textContent = p.headline;
  $("#memo").value = marks[p.no]?.note || "";
  $("#saveState").textContent = marks[p.no] ? "已记录" : "";
  $("#saveTip").textContent = live
    ? "意见仅保留在此浏览器，可导出后留存。"
    : "请在关闭前导出意见，本次记录无法自动保存。";
  for (const el of all("[data-mark]")) press(el, mark(p) === el.dataset.mark);
  if (scroll) window.scrollTo(0, 0);
  loadScene();
}
function press(el, v) {
  el.classList.toggle("on", v);
  el.setAttribute("aria-pressed", String(v));
}
// 快速翻页时合并地址更新，避免浏览器限流后刷新回到旧页。
let routeTimer = 0,
  lastRoute = -Infinity;
function writeRoute() {
  clearTimeout(routeTimer);
  routeTimer = 0;
  if (!sel || !scene) return;
  const hash = "#" + sel.no + "/" + scene.k + "/" + view.k;
  if (location.hash === hash) return;
  lastRoute = performance.now();
  try {
    history.replaceState(null, "", hash);
  } catch {
    location.replace(hash);
  }
}
function queueRoute() {
  if (routeTimer) return;
  const wait = 150 - (performance.now() - lastRoute);
  if (wait <= 0) writeRoute();
  else routeTimer = setTimeout(writeRoute, wait);
}
window.addEventListener("pagehide", () => {
  if (routeTimer) writeRoute();
});
// 只从实际截图对逐级筛选，切换上层条件时尽量沿用原选择。
function axes(sc) {
  const keys = new Set(sc.images.flatMap((f) => Object.keys(f.dimensions)));
  return [
    ...Array.from(keys, (k) => [
      k,
      (f) => (Object.hasOwn(f.dimensions, k) ? f.dimensions[k] : null),
    ]),
    ["截图尺寸", (f) => f.w + " × " + f.h + " px"],
    ["画面", (f) => f.name || null],
  ];
}
function closestFrame(candidates) {
  if (!view)
    return candidates.find((f) => f.k === initialFrame) || candidates[0];
  for (const [, get] of axes(scene)) {
    const matches = candidates.filter((f) => get(f) === get(view));
    if (matches.length) candidates = matches;
  }
  return candidates[0];
}
function selectScene(sc) {
  scene = sc;
  view = closestFrame(sc.images);
}
function choices(root, label, values, current, change) {
  if (values.length < 2) return;
  const row = document.createElement("div");
  row.className = "states";
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", label);
  const title = document.createElement("span");
  title.className = "small";
  title.textContent = label;
  row.append(title);
  const apply = (index) => {
    change(values[index]);
    loadScene();
    const updated = Array.from(root.children).find(
      (el) => el.getAttribute("aria-label") === label,
    );
    updated?.querySelector("select,button.on")?.focus({ preventScroll: true });
  };
  if (values.length > 4 || values.some((v) => v?.length > 18)) {
    const field = document.createElement("select");
    field.setAttribute("aria-label", label);
    values.forEach((v, i) =>
      field.add(new Option(v ?? "未标注", String(i), false, current === v)),
    );
    field.onchange = () => apply(field.selectedIndex);
    row.append(field);
  } else {
    values.forEach((v, i) => {
      const button = document.createElement("button");
      button.textContent = v ?? "未标注";
      press(button, v === current);
      button.onclick = () => apply(i);
      row.append(button);
    });
  }
  root.append(row);
}
function renderChoices() {
  const root = $("#states");
  root.replaceChildren();
  choices(
    root,
    "场景",
    sel.states.map((s) => s.name),
    scene.name,
    (name) => selectScene(sel.states.find((s) => s.name === name)),
  );
  let pool = scene.images;
  for (const [label, get] of axes(scene)) {
    const candidates = pool;
    const values = Array.from(new Set(candidates.map(get)));
    choices(root, label, values, get(view), (value) => {
      view = closestFrame(candidates.filter((f) => get(f) === value));
    });
    pool = candidates.filter((f) => get(f) === get(view));
  }
  $("#current").textContent = contextLabel();
}
function noteKey(sc, f) {
  return sc.k + "/" + f.k;
}
function renderNotes() {
  const notes = marks[sel.no]?.pairs || {};
  $("#noteContext").textContent = contextLabel();
  $("#pairMemo").value = notes[noteKey(scene, view)] || "";
  $("#otherNotes").replaceChildren();
  $("#noteCount").textContent = Object.keys(notes).length + " 条";
  for (const sc of sel.states)
    for (const f of sc.images) {
      if (f === view || !notes[noteKey(sc, f)]) continue;
      const btn = document.createElement("button");
      btn.textContent = "查看 · " + [sc.name, ...conditions(f)].join(" · ");
      btn.onclick = () => {
        scene = sc;
        view = f;
        loadScene();
        $("#current").scrollIntoView({ block: "center" });
      };
      $("#otherNotes").append(btn);
    }
}
$("#pairMemo").oninput = (e) => {
  const record = (marks[sel.no] ??= { status: "none", note: "" });
  const notes = (record.pairs ??= {});
  const id = noteKey(scene, view);
  if (e.target.value) notes[id] = e.target.value;
  else delete notes[id];
  $("#noteCount").textContent = Object.keys(notes).length + " 条";
  save();
};
function loadScene() {
  const p = sel,
    sc = scene;
  renderChoices();
  renderNotes();
  queueRoute();
  all("[data-go]").forEach((el) =>
    el.classList.toggle("active", el.dataset.go === String(p.no)),
  );
  const sceneNote = sc.note;
  $("#finding").innerHTML =
    '<span class="eyebrow">' +
    (p.diff ? "本页看点" : "复核范围") +
    "</span><h2>" +
    esc(p.headline) +
    "</h2><p>" +
    esc(p.why) +
    "</p><h3>" +
    (p.level === "C" ? "复核结论" : "本次处理") +
    "</h3><p>" +
    esc(p.fix) +
    '</p><div class="divider-row"></div><h3>看图提示</h3><p>' +
    esc(p.look) +
    "</p>" +
    (sceneNote ? '<div class="caption">' + esc(sceneNote) + "</div>" : "");
  drawFrame();
}
function renderEvidence() {
  const ev = view.evidence;
  $("#geometry").innerHTML = ev.length
    ? '<div class="flex space"><h3>实际量测</h3><small>' +
      esc(view.unit) +
      '</small></div><div class="data-row"><div class="sub">坐标或长度</div><div class="sub">修复前</div><div class="sub">修复后</div>' +
      ev
        .map((r) => r.map((x) => "<div>" + esc(x) + "</div>").join(""))
        .join("") +
      '</div><div class="caption">' +
      esc(view.method) +
      "</div>"
    : "<h3>本场景</h3><p>" +
      esc(contextLabel()) +
      '</p><div class="caption">未提供独立量测，参考线按截图像素显示。</div>';
  $("#proofs").innerHTML =
    '<details class="panel"><summary>截图与来源　<span class="small grow">' +
    esc(sel.route) +
    "</span></summary><p>修复前　" +
    esc(info.base) +
    "<br>修复后　" +
    esc(info.head) +
    '</p><p class="soft">' +
    esc(info.scope) +
    '</p><ul class="files">' +
    sel.refs.map((r) => "<li><code>" + esc(r) + "</code></li>").join("") +
    "</ul></details>";
}

// 从左端起计，滑块、图中分界线和修复后可见宽度共用同一个百分比。
function splitAt(value) {
  split = Math.round(Math.max(0, Math.min(100, Number(value))) * 10) / 10;
  const before = Math.round((100 - split) * 10) / 10;
  const range = $("#split");
  if (!range) return;
  const shot = $("#canvas .shot"),
    frame = shot.querySelector(".frame");
  const only = split === 0 ? "a" : split === 100 ? "b" : "";
  if (only) shot.dataset.only = only;
  else delete shot.dataset.only;
  shot.style.setProperty("--cut", split + "%");
  range.value = String(split);
  const desc =
    only === "a"
      ? "完整显示修复前"
      : only === "b"
        ? "完整显示修复后"
        : "左侧修复后 " + split + "%，右侧修复前 " + before + "%";
  range.setAttribute("aria-valuetext", desc);
  $("#share").value = split + "%";
  $("#beforeShare").value = before + "%";
  frame.dataset.big = split < 50 ? "a" : "b";
  frame.setAttribute(
    "aria-label",
    desc +
      "。可拖动分界线，或按回车查看" +
      (frame.dataset.big === "a" ? "修复前" : "修复后") +
      "原图",
  );
}
let guideView;
function horizontal() {
  const input = $("#rowVal"),
    val = input.valueAsNumber;
  const pinned = guide && Number.isFinite(val) && val >= 0 && val < view.h;
  document.body.classList.toggle("pinned", pinned);
  if (pinned)
    document.documentElement.style.setProperty(
      "--pin",
      (100 * val) / view.h + "%",
    );
}
function guides() {
  if (guideView !== view) {
    guideView = view;
    $("#rowVal").value = "";
  }
  $("#rowVal").max = view.h - 1;
  horizontal();
  edge = Math.min(150, Math.max(0, Number($("#edgeVal").value) || 0));
  document.documentElement.style.setProperty(
    "--edge",
    (edge * 100) / view.w + "%",
  );
  document.body.classList.toggle("lines", guide);
  $("#linesBtn").setAttribute("aria-pressed", String(guide));
  $("#edgeBox").hidden = !guide;
}
function drawFrame() {
  renderEvidence();
  const f = view,
    sc = scene;
  all("[data-mode]").forEach((el) => press(el, el.dataset.mode === mode));
  const shot = (v, wipe = false) => {
    const label = v === "a" ? "修复前" : "修复后";
    const caption = wipe
      ? '<span class="green after"><i class="dots"></i>修复后<output id="share" for="split" aria-live="off"></output></span><span class="before">修复前<output id="beforeShare" for="split" aria-live="off"></output><i class="dots" style="margin:0 0 0 7px"></i></span>'
      : '<span class="' +
        (v === "b" ? "green" : "") +
        '"><i class="dots"></i>' +
        label +
        "</span><small>" +
        f.w +
        " × " +
        f.h +
        "</small>";
    const slider = wipe
      ? '<div class="scrub"><input min="0" max="100" step="0.1" type="range" id="split" value="' +
        split +
        '" aria-label="修复后占比" title="向右拖动，从左侧展开修复后画面"></div>'
      : "";
    const overlay = wipe
      ? '<img class="topper" width="' +
        f.w +
        '" height="' +
        f.h +
        '" src="' +
        pngUrl(f.b) +
        '" alt="修复后" draggable="false"><span class="divider" aria-hidden="true"><b>↔</b></span>'
      : "";
    return (
      '<figure class="shot" style="--max:' +
      f.w +
      "px;--ratio:" +
      f.w / f.h +
      '"><figcaption>' +
      caption +
      "</figcaption>" +
      slider +
      '<button class="frame" aria-label="' +
      (wipe ? "拖动对比，也可使用上方滑块" : "放大" + label + "截图") +
      '" data-big="' +
      v +
      '"><img width="' +
      f.w +
      '" height="' +
      f.h +
      '" src="' +
      pngUrl(f[v]) +
      '" alt="' +
      esc(sel.name + " " + sc.name + " " + label) +
      '" draggable="false">' +
      overlay +
      '<span class="guide"></span><span class="line"></span></button></figure>'
    );
  };
  const root = $("#canvas");
  root.classList.toggle("wipe", mode === "wipe");
  root.innerHTML =
    '<div class="row">' +
    (mode === "side"
      ? shot("a") + shot("b")
      : shot(mode === "wipe" ? "a" : mode, mode === "wipe")) +
    "</div>";
  drawHighlight();
  const note = f.d
    ? "变化像素 " +
      fmt(f.d) +
      " · " +
      ((100 * f.d) / (f.w * f.h)).toFixed(2) +
      "%"
    : "两张图像素相同";
  $("#figInfo").innerHTML =
    "<span>" + esc(contextLabel()) + "</span><span>" + esc(note) + "</span>";
  guides();
  splitAt(split);
  if ($("#split")) $("#split").oninput = (e) => splitAt(e.target.value);
  let drag = false;
  for (const el of all("#canvas .frame")) {
    const dragTo = (e) => {
      const r = el.getBoundingClientRect();
      splitAt(((e.clientX - r.left) / r.width) * 100);
    };
    el.onpointerdown = (e) => {
      if (e.shiftKey && guide) return;
      if (mode === "wipe") {
        drag = true;
        el.setPointerCapture(e.pointerId);
        dragTo(e);
      }
    };
    el.onpointermove = (e) => {
      if (drag && mode === "wipe") dragTo(e);
      if (guide) {
        const r = el.getBoundingClientRect(),
          y = (100 * (e.clientY - r.top)) / r.height;
        for (const shot of all("#canvas .frame")) {
          shot.classList.add("hover");
          shot.style.setProperty("--pos", y + "%");
        }
      }
    };
    el.onpointerup = el.onpointercancel = () => (drag = false);
    el.onpointerleave = () =>
      all("#canvas .frame").forEach((i) => i.classList.remove("hover"));
    el.onclick = (e) => {
      if (guide && e.shiftKey && e.detail > 0) {
        const r = el.getBoundingClientRect(),
          y = Math.min(
            view.h - 1,
            Math.max(0, Math.round((view.h * (e.clientY - r.top)) / r.height)),
          );
        $("#rowVal").value = $("#rowVal").value === String(y) ? "" : String(y);
        horizontal();
        return;
      }
      if (mode !== "wipe" || e.detail === 0) zoom(el.dataset.big);
    };
  }
}
function drawHighlight() {
  const enabled = highlight && Boolean(view.mask);
  $("#highlight").disabled = !view.mask;
  $("#highlight").setAttribute("aria-pressed", String(enabled));
  all("#canvas .diff-mask").forEach((el) => el.remove());
  if (!enabled) return;
  for (const frame of all("#canvas .frame")) {
    const mask = document.createElement("span");
    mask.className = "diff-mask";
    mask.style.maskImage = "url(" + pngUrl(view.mask) + ")";
    frame.append(mask);
  }
}
$("#highlight").onclick = () => {
  highlight = !highlight;
  drawHighlight();
  if (highlight) toast("橙色标出两张截图的变化像素");
};
function zoom(v, z = 1) {
  openImg = v;
  imgZoom = z;
  const dialog = $("#big"),
    pic = $("#zoomImg"),
    holder = $("#zoomFrame");
  if (!dialog.open) {
    dialog.showModal();
    $("#zoomArea").scrollTo(0, 0);
  }
  $("#zoomTitle").textContent = sel.name + " · " + contextLabel();
  all("[data-version]").forEach((el) => press(el, el.dataset.version === v));
  for (const [id, l] of [
    ["#one", 1],
    ["#two", 2],
    ["#fit", 0],
  ])
    $(id).setAttribute("aria-pressed", String(z === l));
  holder.style.width = z === 0 ? "100%" : view.w * z + "px";
  pic.src = pngUrl(view[v]);
  pic.width = view.w;
  pic.height = view.h;
  pic.style.width = "100%";
  dialog.style.setProperty("--topsize", $("#bigTop").offsetHeight + "px");
}
function next(dir) {
  const p = available[available.indexOf(sel) + dir];
  if (p) choose(p.no);
}
function filter() {
  available = getList();
  $("#content").hidden = !available.length;
  $("#noMatch").hidden = !!available.length;
  if (!available.length) {
    drawNav();
    return;
  }
  if (!available.includes(sel)) choose(available[0].no, null, true, true);
  else drawNav(true);
}
$("#search").oninput = filter;
$("#result").onchange = filter;
$("#groups").onchange = filter;
$("#reset").onclick = $("#showAll").onclick = () => {
  clearFilters();
  filter();
};
$("#next").onclick = () => next(1);
$("#prev").onclick = () => next(-1);
$("#navBtn").onclick = () =>
  document.body.classList.contains("openNav") ? closeMenu() : showMenu();
$("#veil").onclick = closeMenu;
matchMedia("(max-width:980px)").addEventListener("change", closeMenu);
$("#linesBtn").onclick = () => {
  guide = !guide;
  guides();
};
$("#edgeVal").oninput = guides;
$("#rowVal").oninput = horizontal;
$("#zoomBtn").onclick = () =>
  zoom(
    mode === "wipe"
      ? $("#canvas .frame").dataset.big
      : mode === "a"
        ? "a"
        : "b",
  );
$("#one").onclick = () => zoom(openImg, 1);
$("#two").onclick = () => zoom(openImg, 2);
$("#fit").onclick = () => zoom(openImg, 0);
$("#method").onclick = () => {
  $("#intro").showModal();
  $("#intro").scrollTop = 0;
};
for (const d of all("dialog")) {
  d.querySelector(".close").onclick = () => d.close();
  d.onclose = () => (document.body.style.overflow = "");
  d.addEventListener("click", (e) => {
    if (
      e.target === d &&
      d.id === "intro" &&
      !d.contains(document.elementFromPoint(e.clientX, e.clientY))
    )
      d.close();
  });
}

document.addEventListener("click", (e) => {
  const el = e.target.closest("button");
  if (!el || el.disabled) return;
  const x = el.dataset;
  if (x.page) {
    choose(+x.page);
    return;
  }
  if (x.go) {
    $("#intro").close();
    const [n, k] = x.go.split("/");
    choose(+n, k);
    return;
  }
  if (x.mode) {
    mode = x.mode;
    drawFrame();
    return;
  }
  if (x.version) {
    zoom(x.version, imgZoom);
    return;
  }
  if (x.mark) {
    marks[sel.no] = {
      ...marks[sel.no],
      status: x.mark,
      note: $("#memo").value,
      scene: contextLabel(),
    };
    save();
    for (const el of all("[data-mark]")) press(el, x.mark === el.dataset.mark);
    const index = available.indexOf(sel);
    available = getList();
    if (available.includes(sel)) drawNav();
    else if (available.length)
      choose(available[Math.min(index, available.length - 1)].no);
    else filter();
  }
});
$("#memo").oninput = (e) => {
  marks[sel.no] = {
    ...marks[sel.no],
    status: mark(sel),
    note: e.target.value,
    scene: contextLabel(),
  };
  save();
};
$("#nextOpen").onclick = () => {
  const pos = available.indexOf(sel),
    p = available
      .slice(pos + 1)
      .concat(available.slice(0, pos))
      .find((p) => mark(p) === "none");
  if (p) choose(p.no);
  else toast("当前清单没有其他待审核页面");
};
function readFeedback(data) {
  if (data?.编号 !== info.id)
    throw Error("报告编号不一致，请选择这份报告导出的 JSON");
  if (!Array.isArray(data.审核) || data.审核.length !== pages.length)
    throw Error("审核页数不匹配");
  const fresh = {};
  const checkText = (t) => typeof t === "string" && t.length <= 2400;
  pages.forEach((p, i) => {
    const row = data.审核[i];
    const status = Object.keys(flag).find((k) => flag[k] === row?.状态);
    if (
      !status ||
      row.页码 !== n2(p.no) ||
      row.页面 !== p.name ||
      !checkText(row.意见) ||
      !Array.isArray(row.对照批注 ?? [])
    )
      throw Error("第 " + p.no + " 页意见格式有误");
    const pairs = {};
    for (const item of row.对照批注 ?? []) {
      const sc = p.states.find((s) => s.k === item?.场景编号);
      const f = sc?.images.find((v) => v.k === item.对照编号);
      if (!f || !checkText(item.意见) || Object.hasOwn(pairs, noteKey(sc, f)))
        throw Error("第 " + p.no + " 页对照批注无效");
      pairs[noteKey(sc, f)] = item.意见;
    }
    if (status !== "none" || row.意见 || Object.keys(pairs).length)
      fresh[p.no] = {
        status,
        note: row.意见,
        scene: typeof row.最近标记场景 === "string" ? row.最近标记场景 : "",
        pairs,
      };
  });
  return fresh;
}
$("#restore").onclick = () => $("#feedbackFile").click();
$("#feedbackFile").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const fresh = readFeedback(JSON.parse(await file.text()));
    if (
      Object.keys(marks).length &&
      !confirm(
        "导入会替换这份报告的本地意见。需要保留现有意见时，请取消并先导出。继续吗？",
      )
    )
      return;
    marks = fresh;
    clearFilters();
    const current = view;
    choose(sel.no, scene.k, false);
    view = current;
    loadScene();
    save();
    toast("已导入 " + Object.keys(marks).length + " 页的意见");
  } catch (error) {
    toast(
      error instanceof SyntaxError
        ? "无法解析意见文件，请选择 JSON"
        : error.message,
    );
  }
};
function pairFeedback(p) {
  return p.states.flatMap((sc) =>
    sc.images.flatMap((f) => {
      const note = marks[p.no]?.pairs?.[noteKey(sc, f)];
      return note
        ? [
            {
              场景编号: sc.k,
              对照编号: f.k,
              场景: sc.name,
              条件: f.dimensions,
              画面: f.name,
              尺寸: [f.w, f.h],
              意见: note,
            },
          ]
        : [];
    }),
  );
}
$("#export").onclick = () => {
  const entries = pages.map((p) => ({
    页码: n2(p.no),
    页面: p.name,
    路由: p.route,
    状态: flag[mark(p)],
    最近标记场景: marks[p.no]?.scene || "",
    意见: marks[p.no]?.note || "",
    对照批注: pairFeedback(p),
  }));
  const file = new Blob(
    [
      JSON.stringify(
        {
          报告: info.title,
          编号: info.id,
          标签: info.labels,
          基线版本: info.base,
          对照版本: info.head,
          导出时间: new Date().toISOString(),
          审核: entries,
        },
        null,
        2,
      ),
    ],
    { type: "application/json;charset=utf-8" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = "审核意见-" + info.id.slice(0, 10) + ".json";
  document.body.append(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 2000);
  modified = false;
  toast("已生成含 " + pages.length + " 页状态的意见文件");
};
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "Escape" && document.body.classList.contains("openNav")) {
    closeMenu();
    return;
  }
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if ($("#big").open) {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      zoom(e.key === "ArrowLeft" ? "a" : "b", imgZoom);
    }
    return;
  }
  if ($("#intro").open) return;
  if (e.key === "/") {
    e.preventDefault();
    if (matchMedia("(max-width:980px)").matches) showMenu();
    $("#search").focus();
    return;
  }
  if (!available.length) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    next(e.key === "ArrowLeft" ? -1 : 1);
  } else if (e.key.toLowerCase() === "d") $("#highlight").click();
  else if (e.key.toLowerCase() === "g") $("#linesBtn").click();
});
function intro() {
  const n = (v, t) =>
    "<div><strong>" + v + "</strong><small>" + esc(t) + "</small></div>";
  $("#story").innerHTML =
    '<div class="eyebrow">' +
    esc(info.date) +
    "</div><h2>" +
    esc(info.title) +
    "</h2><p>" +
    esc(info.scope) +
    "</p>" +
    '<div class="nums">' +
    n(pages.length, "页面") +
    n(sum.visible, "有变化") +
    n(sum.groups, "场景") +
    n(sum.pictures, "同尺寸截图对") +
    "</div>" +
    "<h3>对照版本</h3><p>修复前　" +
    esc(info.base) +
    "<br>修复后　" +
    esc(info.head) +
    "</p>" +
    "<h3>验证与限制</h3><p>" +
    esc(info.verification) +
    "</p><p>按截图原始尺寸逐像素比较，RGBA 任意通道不同即计入变化。像素变化不能单独说明体验改善。参考线单位为截图像素，实际量测单位以各组标注为准。</p>" +
    "<ol>" +
    quick
      .map(
        (p) =>
          "<li><div><strong>" +
          esc(p.headline) +
          "</strong><p>" +
          esc(p.why) +
          '</p><button class="jump" data-go="' +
          p.no +
          '">' +
          esc(p.name) +
          " ↗</button></div></li>",
      )
      .join("") +
    "</ol>" +
    "<h3>操作</h3><p>并排时左侧为修复前，右侧为修复后。叠图时，向右拖动分界线，从左侧展开修复后画面。0% 为完整修复前，100% 为完整修复后。按 D 开关橙色差异高亮。按 G 开启参考线，Shift 点击固定横线。原图支持左右键切换版本。审核状态按页保存。可给单组截图加批注，导出 JSON 后可在同一报告中恢复。</p>";
}
window.addEventListener("beforeunload", (e) => {
  if (!live && modified) {
    e.preventDefault();
    e.returnValue = "";
  }
});
intro();
available = getList();
closeMenu();
const [requested, k0] = location.hash.slice(1).split("/");
choose(pages[+requested - 1] ? +requested : 1, k0);
