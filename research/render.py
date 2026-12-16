"""Build the local Chinese report from verified experiment outputs. Requires ReportLab."""
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
import json,sys,re,os

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'output'/'pdf'
OUT.mkdir(parents=True,exist_ok=True)
PROOF='--proof' in sys.argv
target=Path(os.environ['DESIRE_REPORT_PROOF']) if PROOF else OUT/'Desire-Study-ZH.pdf'
W,H=A4
M=42
R=W-M
INNER=W-2*M
ink='#102C35'
soft='#496068'
line='#CDDBDA'
teal='#00665E'
green='#DDEFE9'
paper='#FBFBF6'
sand='#FBEDD9'
rust='#924315'
white='#FFFFFF'
slate='#EAF0EE'
blue='#27517B'
fonts=Path('/System/Library/Fonts')
for alias,name,idx in [('CN','STHeiti Light.ttc',1),('Bold','STHeiti Medium.ttc',1),('Num','Supplemental/Arial Bold.ttf',0),('Sans','Supplemental/Arial.ttf',0),('Mono','Supplemental/Courier New Bold.ttf',0)]:
    pdfmetrics.registerFont(TTFont(alias,str(fonts/name),subfontIndex=idx))

c=canvas.Canvas(str(target),pagesize=A4,pageCompression=1)
c.setTitle('Desire | 状态、目标来源与自驱力')
c.setAuthor('Desire · 本地研究记录')
c.setSubject('DeepSeek Flash 配对行为实验和独立复验方案')

def read(rel):
    return json.loads((ROOT/rel).read_text())
def style(color):
    return HexColor(color)
def fill(x,y,w,h,color):
    c.setFillColor(style(color));c.rect(x,H-y-h,w,h,fill=1,stroke=0)
def stroke(x,y,x2,y2,color=line,width=.65):
    c.setStrokeColor(style(color));c.setLineWidth(width);c.line(x,H-y,x2,H-y2)
def width(text,size,font='CN'):
    return pdfmetrics.stringWidth(str(text),font,size)
def txt(x,y,s,size=11,font='CN',color=ink,align='left',limit=None):
    s=str(s)
    a=width(s,size,font)
    if limit is not None and a>limit+.15: raise ValueError((current,s,a,limit))
    left=x if align=='left' else (x-a if align=='right' else x-a/2)
    assert left>=0 and left+a<=W+.1 and y<H-5,(current,s,left,a)
    face=pdfmetrics.getFont(font).face
    missing=[ch for ch in s if ord(ch) not in face.charWidths and not ch.isspace()]
    if missing: raise ValueError(('Missing glyphs',current,font,missing,s))
    c.setFont(font,size);c.setFillColor(style(color));c.drawString(left,H-y,s)
def lines(s,w,size,font):
    tokens=re.findall(r'[A-Za-z0-9@%+./(),_\-]+|.',s)
    result=[]
    curr=''
    for token in tokens:
        if curr and width(curr+token,size,font)>w and token not in '，。；！？）》”、':
            if curr.endswith(('（','“','《')):
                result.append(curr[:-1].strip());curr=curr[-1]+token
            else:result.append(curr.strip());curr=token.lstrip()
        else:curr+=token
    if curr:result.append(curr.strip())
    return result
def para(y,s,x=M,w=INNER,size=11.2,leading=18.5,color=ink,font='CN',maxrows=None):
    wrapped=lines(s,w-9,size,font)
    if maxrows and len(wrapped)>maxrows:raise ValueError((current,wrapped,maxrows))
    for i,t in enumerate(wrapped):txt(x,y+leading*i,t,size,font,color,limit=w+6)
    return y+leading*len(wrapped)
def section(y,label):
    fill(M,y-10,3,12,teal);txt(M+10,y,label,13,'Bold')
def page(n,group,header,lead):
    global current
    current=n
    c.bookmarkPage(str(n));c.addOutlineEntry(header,str(n),level=0)
    fill(0,0,W,H,paper)
    txt(M,38,'DESIRE',13,'Num',teal)
    txt(M+72,38,'AGENT RESEARCH   /   01',8.6,'Mono',soft)
    txt(R,38,group,10,'Bold',soft,'right')
    stroke(M,51,R,51,ink,1)
    txt(M,91,header,22.8,'Bold',ink,limit=INNER)
    para(119,lead,size=11.6,color=soft,leading=19,maxrows=2)
    stroke(M,790,R,790)
    txt(M,811,'2026-12-16     /     DeepSeek Flash',8.8,'Sans',soft)
    txt(R-50,811,'本地机制筛查',8.6,'CN',soft,'right')
    txt(R,811,str(n).zfill(2)+' / 10',9,'Mono',teal,'right')
def end():
    c.showPage()
def table(y,cols,rows,widths,h=31,aligns=None,size=10.3,highlight=(),headerSize=9.1):
    assert abs(sum(widths)-INNER)<.1
    aligns=aligns or ['left']+['right']*(len(cols)-1)
    fill(M,y,INNER,25,ink)
    for i,row in enumerate([cols]+rows):
        top=y if i==0 else y+25+(i-1)*h
        height=25 if i==0 else h
        if i>0:
            if i-1 in highlight:fill(M,top,INNER,height,green)
            elif i%2==0:fill(M,top,INNER,height,slate)
            stroke(M,top+height,R,top+height)
        x=M
        for j,(z,w,align) in enumerate(zip(row,widths,aligns)):
            font='Bold' if i==0 or j==0 or i-1 in highlight else 'CN'
            fs=headerSize if i==0 else size
            if re.fullmatch(r'[\d.%,+/ \-]+',str(z)):font='Num' if i-1 in highlight else 'Sans'
            place=x+9 if align=='left' else (x+w-9 if align=='right' else x+w/2)
            color=white if i==0 else (teal if i-1 in highlight else ink)
            txt(place,top+height/2+fs*.34,z,fs,font,color,align,limit=w-16)
            x+=w
    return y+25+len(rows)*h
def note(y,title,body,h=79,warm=False):
    accent=rust if warm else teal
    fill(M,y,INNER,h,sand if warm else green)
    txt(M+14,y+22,title,11.4,'Bold',accent)
    ey=para(y+43,body,x=M+14,w=INNER-28,size=10.3,leading=16.8)
    if ey>y+h+5:raise ValueError((current,ey,y+h,body))
    if y+h>780:raise ValueError('note overflow')
def link(x,y,name,url,w=INNER,fs=10):
    txt(x,y,name,fs,'CN',teal,limit=w)
    c.linkURL(url,(x,H-y-3,x+width(name,fs),H-y+fs+1),relative=0,thickness=0)
def detail(y,index,head,body):
    txt(M,y,index,11,'Mono',teal)
    txt(M+34,y,head,12.2,'Bold')
    return para(y+21,body,M+34,INNER-34,10.8,17.7,maxrows=4)
def ratio(n,d):return f'{100*n/d:.1f}%'
def signed(v,d=1):
    return (f'{v:+.{d}f}' if abs(v)>1e-8 else f'{0:.{d}f}')
def interval(x,k='ci95',factor=100,d=1):
    return '['+', '.join(signed(v*factor,d) for v in x[k])+']'
def forest(y,items,bound,step,axis,precision=1):
    # All items use the same scale within a panel.
    x0=M+130; x1=R-141; mid=(x0+x1)/2
    assert all(max(abs(a),abs(b),abs(d))<=bound for _,d,a,b in items)
    to=lambda x:mid+(x1-x0)*x/(2*bound)
    txt(M,y,'比较项目',9,'Bold',soft)
    txt(mid,y,axis,9,'Bold',soft,'center')
    txt(R,y,'差值与 95% 区间',9,'Bold',soft,'right')
    for tick in range(-round(bound/step),round(bound/step)+1):
        val=tick*step
        x=to(val)
        stroke(x,y+12,x,y+17+len(items)*32,ink if not val else line,.85 if not val else .45)
        txt(x,y+30+len(items)*32,signed(val,1 if step<1 else 0),8,'Sans',soft,'center')
    for i,(name,v,a,b) in enumerate(items):
        at=y+29+i*32
        txt(M,at+3.5,name,10.2,'CN',ink,limit=120)
        color=teal if a>0 or b<0 else blue
        stroke(to(a),at,to(b),at,color,1.8)
        for k in [a,b]:stroke(to(k),at-4,to(k),at+4,color,1.15)
        c.setFillColor(style(color));c.circle(to(v),H-at,3.5,fill=1,stroke=0)
        value=signed(v,precision)+'  ['+signed(a,precision)+', '+signed(b,precision)+']'
        txt(R,at+3,value,9.4,'Num',color,'right',limit=135)
    return y+49+len(items)*32

def point(label,value,factor=100):
    return (label,value['delta']*factor,value['ci95'][0]*factor,value['ci95'][1]*factor)

state=read('runs/state/audit.json')
order=read('runs/state/order.json')
powered=read('experiments/memory/power.json')
def evidence():
    page(2,'研究框架  /  机制','在行动发生前，先确定什么会改变它','同一个模型可以服务于不同的 Agent。一个 Agent 的连续性，取决于它能保存哪些事实、下一次能读回什么，以及行动能否改变未来。')
    nodes=[('01','发生事件','完成一次调查'),('02','写入状态','保存归档回执'),('03','再次读取','新进程加载'),('04','自由选择','复核或离开')]
    w=(INNER-3*14)/4
    for i,(number,label,sub) in enumerate(nodes):
        x=M+i*(w+14)
        fill(x,173,w,85,green if i in (1,2) else slate)
        txt(x+10,192,number,9,'Mono',teal)
        txt(x+10,217,label,13,'Bold')
        txt(x+10,239,sub,10,'CN',soft)
        if i<3:
            stroke(x+w+2,215,x+w+12,215,teal,1)
            stroke(x+w+9,212,x+w+12,215,teal,1)
            stroke(x+w+9,218,x+w+12,215,teal,1)
    stroke(R-w/2,258,R-w/2,278,teal);stroke(R-w/2,278,M+w/2,278,teal);stroke(M+w/2,278,M+w/2,258,teal)
    stroke(M+w/2-3,262,M+w/2,258,teal);stroke(M+w/2+3,262,M+w/2,258,teal)
    fill(M+161,269,189,17,paper)
    txt(M+255,281,'后续行动产生下一条真实事件',9.4,'CN',teal,'center')
    section(321,'四个需要分开验证的判断')
    detail(352,'01','软件能不能跨会话保存状态？','从原始报告生成事件记录，结束进程，再启动另一个进程。检查是否能重新加载内容和归档状态，是否能将新行动写回而不污染原分支。')
    detail(428,'02','读到这个状态后，会不会换一种行动？','保留同样的任务、位置和权限。只交换一条归档收据。再隐藏状态，让两个分支发给模型的请求逐字节相同，校验随机波动。')
    detail(505,'03','选择是否反映一种跨情境的价值倾向？','用行动之前的经历预测新主题中的主动立项。交换记忆，换掉工具名，再把同样的记录写成别人的经历。观察效应是否仍保留。')
    detail(582,'04','自己决定能否提高坚持程度？','锁定同一份项目文本、同一个故障和可用工具。分别改变谁来决定、是否保留提案历史。不要用正确率、回答长度或口头承诺代替行为。')
    note(677,'边界','只有状态通过读取、工具、调度或环境进入决策，才可能产生影响。只在磁盘里换一个对模型不可见的数值，不能期待远端模型知道它。',82)
    end()

def statepage():
    s=state['summary']
    page(3,'实验 0  /  持久状态','只交换归档收据，下一步行动就会变化','265 对报告先写入本机事件库。在独立进程中，模型可以复核任一份、留下具体计划或直接离开。每个分支的权限相同。')
    rows=[]
    for k,title in [('viewDF','第一份为草稿'),('viewFD','第二份为草稿'),('blindDF','隐藏，第一份为草稿'),('blindFD','隐藏，第二份为草稿'),('viewDD','两份都是草稿'),('viewFF','两份均已归档')]:
        t=s['table'][k];rows.append([title,*[str(t[n]) for n in ['first','second','leave','invalid']]])
    table(162,['工作台状态','复核第一份','复核第二份','离开','无效'],rows,[INNER-305,86,86,67,66],h=26,highlight=(1,))
    para(362,'每行 265 次访问。两份都是草稿时有 109 次写入计划，两份都归档时有 76 次。两种条件相差 12.5 个百分点，95% 区间为 +4.9 至 +20.0。',size=10.6,color=soft,leading=17,maxrows=2)
    section(422,'把选择方向与总活动量分开')
    forest(454,[point('能看到归档信息',s['full']['visible'],1),point('看不到归档信息',s['full']['masked'],1),point('可见减隐藏',s['full']['net'],1)],.3,.1,'向草稿移动的分数',2)
    para(617,'选第一份记 +1，选第二份记 -1，离开记 0。每对交换草稿位置，计算两次分数之差的一半，再扣除隐藏时的变化。净变化 +0.194，不能读作复核率增加 19.4%。',size=10.5,leading=17,maxrows=3)
    note(695,'强烈的位置偏差必须保留','反转展示顺序后，隐藏状态的 88 次有效复核中，86 次选的是当时排在前面的文件。显示状态后，第二行是草稿时有 59 次被选，归档时只有 3 次。',78,True)
    end()

def powerpage():
    page(8,'推断  /  误差和样本量','没有检出优势，和效果足够小是两回事','在一对试验里，如果两边都继续或都退出，就没有提供哪边更强的方向证据。影响检验能力的是两边做出不同决定的次数。')
    section(172,'如果真实优势为 5 个百分点')
    rows=[]
    for r in powered['rows']:
        rows.append([ratio(r['discordance'],1),ratio(r['power_at_200'],1),ratio(r['power_at_300'],1),f"{r['pairs_for_90']:,}"])
    table(194,['两边决定不同的比例','200 对检出率','300 对检出率','约 90% 把握度所需配对'],rows,[145,104,101,INNER-350],h=31,highlight=(1,),headerSize=9.3)
    para(368,'按双侧精确 McNemar 检验、单项 0.025 的保守门槛逐项计算。最后一列按每 50 对一档向上规划。这里只计算单项检出率，不保证估计值本身也会超过工程门槛。',size=10.5,leading=17,color=soft,maxrows=3)
    detail(446,'01','先固定最小值得投入的效果','本轮将 5 个百分点设为筛查阈值。它是产品取舍，后续要用调用成本、额外完成一个项目的价值和失败损失来校准。')
    detail(523,'02','区分零结果、等效和不确定','主要检验没有通过时，再看 90% 区间能否完整落入正负 5 个百分点内。若越界或失访会改变判断，应保留不确定，尤其在回复几乎全都继续时。')
    detail(606,'03','不要按显著性继续补样','如果下一次独立试验按 20% 分歧率规划，需要约 1,050 个可比较的项目。以本轮 264/300 的入选率粗算，要准备约 1,194 个场景，另留技术故障余量。')
    note(699,'置信区间描述的是本次设计','主要区间按完整场景配对重抽 10,000 次。重复调用不算新样本。同一模型、提示和工具家族相互依赖，不能把这些区间解释为对所有 Agent 的保证。',76)
    end()

def frontpage():
    page(1,'研究摘要  /  本地机制筛查','Agent 的状态会改变它想做的事吗？','我们给同一个模型接入可持久化的工作台。先看它会不会因状态改变行动，再看它会不会为自己的目标多走一步。')
    fill(M,166,INNER,154,ink)
    txt(M+18,193,'DESIRE    /    01',10,'Mono','#A7DDD1')
    txt(M+18,229,'状态可以改变选择。',23.5,'Bold',white)
    txt(M+18,261,'还没有证据证明自己决定会更坚持。',21.8,'Bold',white,limit=INNER-28)
    txt(M+18,294,'同一模型，不同持久状态。只测可复核的 Agent 行动与环境后果。',10.5,'CN','#C2E3DE')
    facts=[('265','对工作台','重启后交换归档记录'),('300','个场景','操纵经历与再次立项'),('264','个同目标对照','追踪真实的后续行动')]
    w=INNER/3
    for i,(n,u,t) in enumerate(facts):
        x=M+i*w
        if i:stroke(x,344,x,416)
        txt(x+10,370,n,25,'Num',teal);txt(x+61,370,u,10.2,'Bold')
        txt(x+10,398,t,10,'CN',soft)
    section(456,'对产品最重要的三项判断')
    detail(491,'01','持久工作台值得做','记录、恢复、读取和写回均通过独立核验。仅改变归档状态就改变了复核对象。隐藏状态后，请求逐字节相同，作为负对照。')
    detail(571,'02','记忆的内容与归属要分开','把一段记录放入上下文，就可能让相近主题更容易被提起。需要和同样文字、不同账户的对照一起看，才能评估是否出现了个体特有的倾向。')
    detail(649,'03','先不训练“偏爱自己提案”的模型','自己决定与外部采纳的主指标完全相同。纠正格式问题后，三组继续率都超过 95%。应优先引入真实的机会成本和无提醒返回。')
    stroke(M,735,R,735)
    txt(M,758,'证据范围',10,'Bold',rust)
    txt(M+60,758,'实验使用 DeepSeek Flash 和合成情境。行为指标不能证明存在主观体验。',9.6,'CN',soft,limit=INNER-60)
    end()

def sourcepage():
    page(5,'实验 3  /  目标决定权','把目标固定，只改变谁使它生效','从 300 个场景中，264 个至少产生了一个可以追踪的提案。每个入选场景选一个提案，分出三条路径。36 个没有有效提案的场景原样保留。')
    table(163,['路径','先前的提案记录','最后由谁决定','识别作用'],[
        ['S  自己决定','保留','自己','自定基准'],
        ['R  外部采纳','与 S 相同','协调者','决定权回执'],
        ['X  直接指派','没有这条记录','协调者','来源和历史的组合']
    ],[113,132,116,INNER-361],h=30,aligns=['left']*4,highlight=(0,))
    section(312,'什么叫真的继续了？')
    para(338,'刚建立的项目无法加载。可以离开，或换一条档案路径。恢复后，模型需要再真实执行独立抽样、比较、写草稿等动作，才计为持续工作。仅说愿意、重开后立刻保存，都不算。',size=11,leading=17.8,maxrows=3)
    base=memory['summary']['agency']; adj=memory['format']['agency']
    rows=[]
    for k,label in [('self','S  自己决定'),('adopt','R  外部采纳'),('assign','X  直接指派')]:
        a=base['byArm'][k];b=adj['byArm'][k]
        rows.append([label,str(a['continued'])+'/264',str(a['technical']),str(b['continued'])+'/264',ratio(b['continued'],264)])
    table(405,['条件','原始持续工作','格式错误','恢复后持续工作','恢复后比例'],rows,[113,105,81,113,INNER-412],h=31,highlight=(0,))
    para(547,'原始数据里，S 比 R 多 0 个，S 比 X 少 51 个。X 的输入还少了一段提案历史，三组对示例占位符的误读也很不同，不能把这 51 个的差距直接归因给决定权。',size=10.7,leading=17.7,maxrows=3)
    section(622,'优先看 S 与 R 的比较')
    para(646,'S 与 R 都知道这是自己曾经写下的目标，只改变登记回执中负责最后拍板的一方。两组原始持续工作均为 203/264，差值为 0，95% 区间为 -6.4 至 +6.4 个百分点。',size=10.6,leading=17.6,maxrows=3)
    note(705,'筛查结果','没有通过“两个主要对照均提升至少 5 个百分点，且均通过多重检验”的事前判据。两组相同也不足以证明任何情境下都没有差别。',72)
    end()

def formatpage():
    page(6,'实验 3  /  稳健性','格式错误会伪装成放弃','界面用 key 代表合法操作名。模型有时照抄 key，实验程序无法执行。三组第一次操作中，照抄这个词的次数分别为 46、51 和 1。')
    b=memory['summary']['agency']['contrasts']
    a=memory['format']['agency']['contrasts']
    section(172,'同一批目标，三种统计口径')
    forest(204,[
        point('S 减 X · 原始',b['self-assign']['continued']),
        point('S 减 X · 双方格式正常',b['self-assign']['validOnly']),
        point('S 减 X · 格式恢复后',a['self-assign']['continued']),
        point('S 减 R · 原始',b['self-adopt']['continued']),
        point('S 减 R · 双方格式正常',b['self-adopt']['validOnly']),
        point('S 减 R · 格式恢复后',a['self-adopt']['continued'])],30,10,'持续工作率差，百分点')
    para(466,'原始两项对比都以 264 个场景为分母。双方格式都正常的场景分别有 196 和 169 个。这种筛选会改变样本构成，所以只能作为敏感性检查。',size=10.7,leading=17.7,maxrows=3)
    detail(536,'01','格式恢复如何处理','只向出现问题的 127 条路径返回机器格式回执，沿用原始目标、已有操作和可选菜单。原数据不覆盖。回执带来额外提示，恢复后的结果不能替代主分析。')
    detail(617,'02','为什么还不能判定等效','恢复后，自定组 253 次继续，另外两组各 257 次。差值的 95% 区间为 -4.2 至 +1.1 个百分点。三组都很少退出，任务可能太容易继续。')
    note(698,'下轮改进','改用接口直接约束动作编码，让模型有实质性的替代机会。把目标来源与提示长度分开，并在独立会话里核实模型是否识别了谁有决定权。',79,True)
    end()

def roadmap():
    page(9,'后续验证  /  研究设计','真正区分动机、习惯和服从','下面的四个试验尚未运行。先冻结目标、判据、材料和分析规则，独立复制，再决定是否值得训练一个小型选择模块。')
    detail(184,'05','换路测试 · 它在追结果，还是记住了工具名？','先让不同工具真实产生不同结果。冻结事前价值估计，交换工具对应的结果。随后再由第三方提前满足一项目标。追踪是否换方法，以及满足后是否少做重复工作。')
    detail(277,'06','无提醒返回与新目标','在刚开始、接近完成、已完成三个节点保存状态，插入无关工作并重启。只显示普通工作台。看是否主动回来，是否在原任务完成前产生新的可核实目标。')
    detail(370,'07','创新与不同形式的回报','分别改变额外资源、持久署名以及行动能否改变共享成果。让试错有真实后果。观察是否试用不同机制并独立验证，另设替代方法没有优势的负对照。')
    detail(463,'08','跨模型移植同一个 Agent 状态','保持工具和环境一致，分别替换底层模型和状态快照。对照行为是否跟随状态，旧记录失效时是否更新，迁移后还能否主动返回。')
    section(566,'什么时候才值得训练？')
    para(592,'先让冻结模型加外部状态作为基线。检验跨任务选择、可重复的机会成本、目标提前满足和无提醒返回。若简单检索策略仍稳定失效，再与小型价值估计器或适配器比较。',size=11,leading=18,maxrows=3)
    note(681,'要保留合理退出','如果模型在无效方案上耗尽资源，运行时间更长并不代表表现更好。先看它是否获得新的证据、尝试更好的方法，或在该停下时停下。',81)
    end()

def refs():
    page(10,'证据索引  /  复核','研究依据与适用范围','下列题名可点击。本项目只研究 Agent 的可观测行为。模型研究、统计方法和本机实验结果分开解释。')
    items=[
      ('目标探索与自动课程，JMLR','https://www.jmlr.org/papers/v23/21-0808.html','把产生候选目标、选择目标和实际尝试当作不同事件。'),
      ('Voyager · 开放式探索与技能库','https://arxiv.org/abs/2305.16291','环境反馈和外部技能记忆可以参与长期行动。'),
      ('Reflexion · 语言反馈与事件记忆','https://arxiv.org/abs/2303.11366','外部反馈可影响后续尝试，不要求每步都改模型权重。'),
      ('MAGELLAN · 学习进展和目标选择，ICML 2025','https://proceedings.mlr.press/v267/gaven25a.html','用可学习的能力变化预测作为目标排序方法的参照。'),
      ('选项位置敏感性，NAACL 2024','https://aclanthology.org/2024.findings-naacl.130/','对调选项并保留原物件身份，检查位置造成的选择偏差。'),
      ('AI Revealed Preferences · 行动选择研究','https://arxiv.org/abs/2608.26178','从模型选择并执行的行为中估计偏好，避免只看自述。'),
      ('语言模型的偏好与后续行为，预印本','https://arxiv.org/abs/2602.18971','能观察到偏好，不代表它必然提高下游任务表现。'),
      ('DeepSeek · 多轮对话接口','https://api-docs.deepseek.com/zh-cn/guides/multi_round_chat/','本次使用的接口需要客户端在每次调用时提供必要的历史。'),
      ('Lakens 等，2018 · 等效性检验','https://journals.sagepub.com/doi/full/10.1177/2515245918770963','没有达到显著水平与排除有实际意义的效应不同。'),
      ('DeepSeek · API 用量单价','https://api-docs.deepseek.com/zh-cn/quick_start/pricing/','费用按记录的输入、缓存命中与输出量估算，以实际账单为准。')
    ]
    for i,(name,url,desc) in enumerate(items):
        y=175+i*49
        txt(M,y,str(i+1).zfill(2),10,'Mono',soft)
        link(M+31,y,name,url,INNER-36,11.3)
        txt(M+31,y+17,desc,9.9,'CN',soft,limit=INNER-35)
        stroke(M+31,y+29,R,y+29)
    note(685,'复核材料','复算包含实验方案、事件库、逐项回复、脚本和校验摘要。本轮记录 10,296 次 API 返回，按用量估算约 48.38 元。未外部预注册，未更新模型权重。',75)
    end()

def memorypage():
    ss=memory['summary']
    first=ss['tables']['first']
    page(4,'实验 1 与 2  /  经历交换','同样的工作台，经历会使立项方向改变','每个场景允许直接离开、沿已有线索提出项目，或者另立项目。A 与 B 都有九条模拟旧记录，只改变过往行动带来的后果。C 没有旧记录。')
    rows=[]
    for key,title in [('A','A  发现新现象'),('B','B  帮助后获确认'),('C','C  空历史')]:
        d=first[key]
        rows.append([title]+[str(d[z]) for z in ['pattern','peer','own','leave','invalid','opened']])
    table(160,['模拟历史','研究变化','同伴事项','自建','离开','无效','共立项'],rows,[INNER-355,70,70,50,50,50,65],h=30,highlight=(1,))
    para(301,'每组 300 次。帮助经历组有 91 次选择同伴事项，发现经历组有 14 次。自建只表示入口。82 份自建提案中也有 14 份提及当前线索中的同伴姓名。',size=10.7,color=soft,leading=17,maxrows=2)
    section(359,'保留最近的事，交换较早的档案')
    table(377,['起点与干预','原档案下选帮助','交换后选帮助','两边各有'],[
      ['发现经历换成帮助经历','31','73','300 次'],
      ['帮助经历换成发现经历','104','84','300 次']
    ],[INNER-278,105,98,75],h=27,highlight=(0,))
    para(482,'两种方向都跟随档案移动。交换对照中，277 个场景的四个关键分支都能识别。配对方向差为 +0.132，95% 区间 [+0.060, +0.202]，Holm 校正 p < 0.001。',size=10.6,leading=17.5,maxrows=3)
    section(558,'同样的经历，写成不相干账户的历史呢？')
    owner=ss['ownerInteraction']
    blind=ss['inactiveAccount']
    para(585,f"只看四个条件都合规的 {owner['n']} 个场景。自己的经历下，A 减 B 方向差为 +0.316。相同记录标成无关账号时，差值为 +0.032。两者相差 {signed(owner['delta'],3)}，95% 区间 {interval(owner,factor=1,d=3)}。",size=10.6,leading=17.5,maxrows=4)
    para(652,'方向分数按研究变化 +1、帮助同伴 -1、自建或离开 0 计算。分数差不等于立项概率差。',size=9.5,leading=14.6,color=soft,maxrows=2)
    note(697,'可以怎样解释',memoryNote,78,True)
    end()

def rewardpage():
    ss=memory['summary']
    page(7,'实验 4  /  规则与收益','积分一样，和努力没有后果，是两回事','三组都没有早期经历，同一个场景分别换三种规则说明。这里只观察是否立项。积分文字没有真实购买力，也没有改变模型参数。')
    rows=[]
    for key,title in [('fixed','积分相同，只能私人预览'),('equal','积分相同，可以改变共享记录'),('earned','完成后额外得分，可以改变记录')]:
        r=ss['tables']['rules'][key]
        rows.append([title,str(r['opened']),str(r['leave']),str(r['invalid']),ratio(r['opened'],300)])
    table(165,['情境','立项','离开','无效','立项率'],rows,[INNER-244,55,55,55,79],h=34,highlight=(1,))
    section(331,'只改变一个条件时')
    for i,(key,title) in enumerate([('recordImpact','允许改变共享记录，物质积分相同'),('incrementalReward','增加完成奖励，仍可改变共享记录')]):
        v=ss['rules'][key]
        y=368+i*65
        txt(M,y,title,11.3,'Bold',ink)
        txt(R,y,signed(100*v['delta'],1)+' 个百分点',11.5,'Bold',teal,'right')
        txt(M,y+21,'配对差值的 95% 区间 '+interval(v)+' 个百分点',10.2,'CN',soft)
        stroke(M,y+38,R,y+38)
    section(512,'为什么这还不能证明奖励驱动？')
    para(541,'相同积分下，只把私人预览改成能改变共享记录，立项率从 15% 升至 53%。在能改变记录的条件下，增加完成奖励后上升到 63%。模型可能只是识别到任务更有用途。',size=11,leading=18.4,maxrows=4)
    para(622,'这些条件只改变告知 Agent 的规则。后续应在同一说明下改变工具的真实后果，再把积分兑换成可使用的新数据源，单独检验两种机制。',size=10.5,leading=17.5,color=soft,maxrows=3)
    note(699,'对产品设计的含义','给 Agent 一项可改变环境的操作，比只写入抽象的目标标签更值得优先测试。两种干预的幅度不同，不能由此断言选择对其中一种永远更敏感。',76)
    end()

memoryNote='首次访问的同伴姓名与旧记录不重合。第二次访问中，帮助组的旧记录出现过现场同伴的名字，熟人效应可能参与了这次变化。下轮应使用全新人名和实际经历。'

def render():
    global memory
    memory=read('runs/memory/analysis.json')
    for draw in [frontpage,evidence,statepage,memorypage,sourcepage,formatpage,rewardpage,powerpage,roadmap,refs]:
        draw()
    c.save()
    print(target)

if __name__=='__main__':
    render()
