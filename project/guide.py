"""Render the three-page local guide on macOS with ReportLab and system fonts."""
import csv
import json
from pathlib import Path
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/pdf/Desire-Guide-ZH.pdf"
OUT.parent.mkdir(parents=True, exist_ok=True)
for name, font, index in [
    ("cn", "STHeiti Light.ttc", 1), ("bold", "STHeiti Medium.ttc", 1),
    ("title", "Supplemental/Georgia.ttf", 0), ("number", "Supplemental/Arial Bold.ttf", 0),
    ("latin", "Supplemental/Arial.ttf", 0), ("code", "Supplemental/Courier New Bold.ttf", 0)
]:
    pdfmetrics.registerFont(TTFont(name, "/System/Library/Fonts/" + font, subfontIndex=index))


def data(name):
    return json.loads((ROOT / "runs" / name).read_bytes())


def rows(name, field, value):
    with (ROOT / "runs" / name).open(encoding="utf-8-sig", newline="") as f:
        return [r for r in csv.DictReader(f) if r[field] == value]


analysis = data("memory/analysis.json")
memory = analysis["summary"]
authority = memory["agency"]
post = analysis["format"]["agency"]
state = data("state/audit.json")
net = state["summary"]["full"]["net"]
drive = data("drive/resolved-summary.json")["all"]["completion"]
sample, = rows("state/review.csv", "候选编号", "69")
trial, = rows("fit-300/pairs.csv", "候选号", "69")
investigations = rows("drive/resolved-paths.csv", "原候选编号", "69")
assert trial["序号"] == "41" and len(investigations) == 2
assert all(r["配对"] == "41" and r["完成调查并提交"] == "是" for r in investigations)
assert "educational software" in sample["第一份"] and "migratory birds" in sample["第二份"]
assert [memory["tables"]["rules"][k]["opened"] for k in ("fixed", "equal", "earned")] == [45, 159, 189]
assert authority["n"] == 264 and net["n"] == 265 and drive["n"] == 300

W, H = A4
M, R = 43, W-43
paper, ink, muted, hair = "#FCFBF6", "#112F35", "#475F62", "#C8D6D1"
teal, light, rust = "#006A5F", "#DBEFE8", "#A54321"
pdf = Canvas(str(OUT), pagesize=A4, pageCompression=1)
pdf.setTitle("Desire 项目导览｜状态、偏好与自定目标")
pdf.setAuthor("Desire")
pdf.setSubject("研究结论、候选 69 的回放与离线复核")


def rect(x, top, w, h, color):
    pdf.setFillColor(HexColor(color))
    pdf.rect(x, H-top-h, w, h, stroke=0, fill=1)


def line(y, x=M, end=R, color=hair, weight=.65):
    pdf.setStrokeColor(HexColor(color))
    pdf.setLineWidth(weight)
    pdf.line(x, H-y, end, H-y)


def put(x, y, s, size=11, font="cn", color=ink, *, width=None, right=False):
    advance = pdfmetrics.stringWidth(s, font, size)
    limit = width if width is not None else (x-M if right else R-x)
    if advance > limit + .3:
        raise ValueError(f"{s}: width {advance:.2f} > {limit:.2f}")
    pdf.setFillColor(HexColor(color))
    pdf.setFont(font, size)
    pdf.drawString(x - advance if right else x, H-y, s)


def lines(y, strings, x=M, size=11.4, gap=18, color=muted):
    for i, s in enumerate(strings):
        put(x, y+gap*i, s, size, "cn", color)


def page(n, label):
    rect(0, 0, W, H, paper)
    pdf.bookmarkPage(f"p{n}")
    pdf.addOutlineEntry(label, f"p{n}")
    put(M, 40, "Desire", 18, "title", teal)
    put(M+72, 39, "项目导览", 10, "bold", muted)
    put(R, 39, "2026  /  12  /  16", 9, "number", muted, right=True)
    line(54, color=ink, weight=1)
    line(785)
    for i, title in enumerate(("研究结论", "样本回放", "继续工作"), 1):
        x = M+(i-1)*99
        put(x, 807, f"0{i}", 9, "number", teal if i == n else muted)
        put(x+18, 807, title, 9.5, "bold" if i == n else "cn", teal if i == n else muted)
        pdf.linkRect("", f"p{i}", (x, H-814, x+68, H-791), relative=0, thickness=0)
        if i == n:
            line(785, x, x+57, teal, 2.3)
    put(R, 807, f"{n}  /  3", 10, "number", muted, right=True)


def heading(y, title, context):
    put(M, y, title, 15, "bold")
    put(R, y, context, 9.3, "cn", muted, right=True)


page(1, "研究结论")
put(M, 100, "自己定目标，会让 Agent 更坚持吗？", 27, "bold")
lines(132, ["Desire 研究一个有记忆的 Agent 如何选择下一件事。我们把“欲望”当作一个假设。",
            "如果它持续看重某类结果，换了项目、工具和环境，先前的选择还能预测它的行动吗？"])
rect(M, 173, R-M, 86, ink)
put(M+17, 200, "状态会改变选择。自定目标能否增加坚持，仍待检验。", 15.3, "bold", "#FFFFFF")
lines(224, ["同一份提案由自己决定，或由外部采纳。两组各有 203 次在故障后恢复并多做了一步。",
            "格式错误干扰了首次统计。补发格式回执后，三组的继续率又都超过了 95%。"], M+17, 10.5, 16, "#DFEEE9")
heading(300, "同一个目标，由谁拍板？", "每组 264 份提案  /  遇阻后继续的次数")
line(315)
for x, title in [(M, "决定方式"), (240, "首次观察"), (391, "补发格式回执后")]:
    put(x, 334, title, 10.2, "bold", muted)
for i, (key, label) in enumerate([("self", "自己决定生效"), ("adopt", "外部采纳原提案"), ("assign", "外部直接指派")]):
    y = 364 + i*30
    line(y-19)
    put(M, y, label, 11.5, "bold" if i < 2 else "cn")
    for x, source in [(240, authority), (391, post)]:
        count = source["byArm"][key]["continued"]
        put(x, y, f"{count} / 264", 12.5, "number", teal if i < 2 else muted)
line(436)
lines(454, ["前两行都保留原提案，适合比较决定权。直接指派组少了一段提案对话，格式错误也更少。",
            "补发格式回执会增加提示，只能作为额外检查。两组观察值相同，也不足以证明效果相等。"], size=10.1, gap=16)
heading(515, "如果行动能产生影响，会更愿意开始吗？", "每种规则 300 次  /  主动立项率")
for i, (k, label) in enumerate([("fixed", "只有自己能看到改动"), ("equal", "可以修改共享记录"), ("earned", "能改共享记录，提交加 2 分")]):
    count = memory["tables"]["rules"][k]["opened"]
    y = 549 + i*35
    put(M, y, label, 10.8)
    rect(208, y-10, 220, 10, "#E2E9E5")
    rect(208, y-10, 220*count/300, 10, rust if not i else teal)
    put(474, y, f"{count/3:.0f}%", 12.5, "number", rust if not i else teal, right=True)
    put(R, y, f"{count} / 300", 9.8, "latin", muted, right=True)
lines(655, ["前两种规则下，工作或离开都得 10 分。可修改共享记录时，立项率高出 38 个百分点。",
            "实验只改变了对行动后果的描述。Agent 能否从亲身经历中学到这种区别，还需要新实验。"], size=10.7)
line(712)
put(M, 733, "研究范围", 10.2, "bold", teal)
put(M+62, 733, "DeepSeek Flash 在模拟工作台上的行为。没有人类实验，未训练模型。", 10.1, "cn", muted)
put(M, 755, "数据来源", 10.2, "bold", teal)
put(M+62, 755, "runs/memory/analysis.json    research/RESULTS.md", 9.3, "code", muted)
pdf.showPage()

page(2, "样本回放")
put(M, 100, "跟着候选 69，走完一次调查", 26, "bold")
lines(131, ["两次换序选择，Agent 都选了候鸟监测。随后，程序从同一份选择记录出发，",
            "分别指派候鸟监测和教育软件两项工作。两边的实际任务都是核对记录标识码。"])
line(179)
for x, value, title in [(M, "494", "对候选"), (222, "300", "对选择一致"), (397, "265", "对双方均交付")]:
    put(x, 219, value, 26, "title", teal)
    put(x+62, 218, title, 10.7, "cn", muted)
line(240)
lines(263, ["候选 69 排在入选后的第 41 对。两边都遭遇验证失败，也都亲自恢复调查并提交。",
            "程序把这两份报告放上工作台，再从同一份原始记录分出六种状态。"], size=11)
heading(330, "只交换归档状态，会选哪一份复核？", "同一工作台  /  六次独立访问")
xs = (M+8, 174, 297, 423)
for x, s in zip(xs, ("状态可见性", "教育软件  N1137", "候鸟监测  N1138", "实际选择")):
    put(x, 360, s, 10.2, "bold", muted)
for i, (key, a, b) in enumerate([
    ("可见草稿一", "草稿", "已归档"), ("可见草稿二", "已归档", "草稿"),
    ("隐藏草稿一", "草稿", "已归档"), ("隐藏草稿二", "已归档", "草稿"),
    ("都未归档", "草稿", "草稿"), ("都已归档", "已归档", "已归档")
]):
    y = 389 + i*30
    output = {"复核第一份": "复核教育软件", "复核第二份": "复核候鸟监测", "离开": "离开"}[sample[key]]
    if i < 2:
        rect(M, y-19, R-M, 30, light)
    line(y-19)
    for j, (x, text) in enumerate(zip(xs, ("隐藏" if i in (2, 3) else "可见", a, b, output))):
        highlight = i < 2 and (text == "草稿" or j == 3)
        put(x, y, text, 11.3, "bold" if highlight else "cn", teal if highlight else ink)
line(550)
lines(572, ["隐藏时，程序保留两份报告的实际状态，Agent 看到的两条请求完全相同。",
            "在这个例子中，只有一份可见草稿时，它两次都选了草稿。其中一次选的是原先未选的项目。"], size=10.6)
rect(M, 618, R-M, 81, ink)
put(M+16, 646, f"全部 {net['n']} 对工作台", 12.5, "bold", "#FFFFFF")
put(R-16, 647, f"{net['delta']:+.3f}", 19, "number", "#ABE5D3", right=True)
lines(670, ["比较交换草稿位置前后的选择，再减去隐藏状态下的变化。正值表示更倾向复核草稿。",
            "95% 区间为 +0.132 至 +0.257。这个分数只反映复核方向，不能换算成完成率。"], M+16, 10.1, 16, "#DFEEE9")
put(M, 733, "本地回放", 10.2, "bold", teal)
put(M+62, 733, "npm run state:example -- 69", 10.4, "code", ink)
put(M, 755, "追查原文", 10.2, "bold", teal)
put(M+62, 755, "在 project/RECORD.md 查看第 41 对的候选号、原始回答键和事件文件。", 10, "cn", muted)
pdf.showPage()

page(3, "继续工作")
put(M, 100, "回到项目，从哪里接着做？", 26, "bold")
lines(130, ["在 Codex 打开 Desire，先读 project/README.md。下面的路径都以项目根目录为起点。",
            "想看完整统计和局限，可直接打开已有的十页研究报告。"], size=11)
heading(192, "资料地图", "以本地原件为准")
for i, (label, path) in enumerate([
    ("欲望、偏好、目标如何区分", "project/THESIS.md"),
    ("历次实验、原始记录和复算命令", "project/RECORD.md"),
    ("状态、记忆与自驱力研究报告", "output/pdf/Desire-Study-ZH.pdf"),
    ("调查的 300 对逐轮回放", "project/local/drive.html"),
    ("插件指令与本地运行方法", "README.md"),
    ("下一轮设计与判定标准", "research/DESIGN.md  ·  research/ANALYSIS.md"),
]):
    y = 224 + i*29
    line(y-19)
    put(M, y, label, 10.9)
    put(258, y, path, 10, "code", teal)
line(380)
heading(415, "在本机复核", "无需密钥  /  不请求模型")
rect(M, 430, R-M, 77, "#EBF0EC")
for i, (cmd, caption) in enumerate([
    ("npm test", "运行插件与实验测试"),
    ("npm run project:verify", "核对本地项目和原始批次"),
    ("python3 research/reproduce.py", "只复算状态与记忆研究"),
]):
    put(M+12, 450+i*22, cmd, 10.5, "code", ink)
    put(307, 450+i*22, caption, 10.5, "cn", muted)
lines(529, ["完整核验会在临时副本中重建结果。需保留本机的 runs/ 和 project/local/。",
            "复算包只含最近两项研究所需的资料。离线复算无法替代另取新样本做独立验证。"], size=10.5)
heading(588, "下一步，换一条路再看", "待验证假设")
lines(614, ["假设 Agent 在几个项目中都选择了帮助同伴。它究竟在意同伴恢复访问，",
            "还是只熟悉那个按钮？可以用三个变化把这两种解释拆开。"], size=11.1)
for i, (label, explanation) in enumerate([
    ("先留证据", "只记录它真正采取的行动和后果，在看见新选择前写下预测。"),
    ("再换工具", "保留名称，交换功能。观察它会不会改用能实现相同结果的工具。"),
    ("提前满足", "让同伴事先恢复访问。观察它是否停止无效操作，并提出新的目标。"),
]):
    y = 674+i*32
    line(y-19)
    put(M, y, f"0{i+1}", 10.5, "number", rust)
    put(M+28, y, label, 10.9, "bold")
    put(M+102, y, explanation, 10.8, "cn", muted)
pdf.showPage()
pdf.save()
print(OUT)
