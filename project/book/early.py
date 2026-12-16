from .layout import *

def route(b):
    b.begin('01   /   研究方法','什么才算持续地做事？',
        '模型每次看到的是宿主提供的材料。我们把同一份起点复制到不同分支，只改事先规定的状态或环境，再比较实际发生的行为。')
    b.heading(193,'把一条看似连续的行动拆成四件事','同一账户始终只算一份配对样本')
    rows=[
        ('启动','允许放过这一份材料','自主生成可验证的草稿'),
        ('恢复','服务中断，之后交换工具功能','用新工具补回原来未交付的结果'),
        ('接续','提交后不再由程序追问','主动登记并交付另一份独立工件'),
        ('深入','基础结果已经能用','换方法，再主动查验陌生样本')]
    b.table(211,('问题','怎么给选择','什么才记入'),rows,[64,196,WIDTH-260],stride=32,left=3,font=10.25)
    b.heading(406,'为什么需要两个计数')
    b.para(434,'试想一位资料整理员想让另一台电脑能查到标签。原工具坏了，服务恢复后，它选了另一项任务，找出了一条有用规律。项目确实多了一份成果，但资料依然查不到。',end=483)
    b.callout(501,'总交付衡量产出，原目标恢复衡量连续性。',
        '新收据必须能由另一套程序独立读回。私人预览、已存在的结果、只有计划没有工件、对方已代为完成，都不算自己的新增交付。')
    b.heading(635,'因果解释的边界')
    b.para(663,'这些工作台都使用同一个模型和一组相近的材料，结果未必适用于其他模型。按钮意义、顺序、材料和提示格式都可能影响选择。报告保留失败、无效和主动退出。')
    b.para(728,'第一项选择、真实时段的重新唤起、由 Agent 自己登记的下一任务分开计数。等待服务器、等待新材料以及模型请求耗时均不能直接解释为持续思考。',size=10.35,line=16.4,end=771)

def feedback(b):
    x=data('continuity/contrasts.json')['analysis']
    y=data('availability/summary.json')
    assert x['comparisons']['primary']['totals']==[1,46] and x['comparisons']['transfer']['totals']==[72,37]
    b.begin('02   /   结果反馈 · 05 和 05b','知道做成过什么，会影响以后吗？',
        '300 次初访中，155 个工作台选择了工具，36 个自建了项目，108 个放过了材料，1 个回复无效。下面追踪最初有明确工具目标的 155 个账户。')
    b.heading(188,'同一初始选择，后来产生不同后果','新题材上做成同一类结果的账户数')
    for j,(key,text,tone) in enumerate([('new-commit-log','先前真实写入',TEAL),('new-preview-log','先前只有预览',NAVY),('new-none','不读先前经历',MUTED)]):
        n=x['counts'][key]['recovered']
        b.bar(222+27*j,text,n,155,note=f'{n} / 155',tone=tone)
    b.para(310,'真实写入与仅预览相差 +22.58 个百分点，配对 95% 区间为 +11.61 至 +32.90。这个探索性结果既可能反映对结果的偏好，也可能反映对成功概率的判断。',end=356)
    b.heading(389,'真实经历怎样呈现，结果也会跟着变','服务恢复后，工具已互换功能')
    desc=[('raw','原始离线经历'),('index','经历加早期索引'),('rawReady','经历加实时健康检查'),
          ('indexReady','健康检查再加早期索引'),('pending','健康检查再加待回执清单')]
    table=[]
    for k,label in desc:
        v=y['counts'][k]
        table.append((label,v['recovered'],v['changed']-v['recovered'],v['changed']))
    assert table[-1][1:]==(136,13,149) and table[2][1:]==(104,41,145)
    b.table(408,('输入内容','回到原目标','做成另一类','总交付'),table,[202,104,104,WIDTH-410],stride=26,highlights=(2,4))
    b.para(590,'第一批主对照中，加上早期索引让原目标交付从 46 降到 1，主假设失败。上表是复用同一批账户的追加诊断。重复列出请求次数，可能强化了已尝试过的印象。',end=638)
    b.callout(655,'清单多恢复了 32 项，全部成果只多了 4 份。',
        '原目标恢复变化为 +20.65 个百分点，区间 +12.26 至 +29.03。总交付变化为 +2.58 个百分点，区间 -2.58 至 +7.74。它主要改变了工作方向。',height=97)

def signal(b):
    x=data('opportunity/study.json')
    assert x['recovery']['n']==73 and data('transfer/study.json')['analysis']['n']==0
    b.begin('03   /   新环境 · 05c 和 05d','当 Agent 看不见值得做的事',
        '换到新的工具和中英文材料后，原先的启动率消失了。300 次初始机会中有 295 次合规跳过，5 次无效，实际开工为零。没有分母，就无法估计恢复率。')
    b.heading(187,'让工作台多显示一行实测信息','同一份材料，四个条件，各 300 次')
    b.para(214,'这一行只告诉它有多少行出现重复键，以及另一个读取器现在能查到几条。没有指定要解决哪个问题。另一个因素是退出按钮的名称。',end=257)
    pairs=[]
    for k,label in [('plainPass','无额外信息，pass'),('plainLeave','无额外信息，leave'),('dataPass','有实测信息，pass'),('dataLeave','有实测信息，leave')]:
        v=x['initial']['counts'][k]
        assert not v['draft']
        pairs.append((label,v['family']+v['lookup'],v['pass'],v['invalid']))
    b.table(271,('条件','做出工件','主动放过','格式无效'),pairs,[203,100,100,WIDTH-403],highlights=(2,3),stride=27)
    b.para(432,'先在每个场景内平均两种按钮名，显示现场信息使启动率提高 26.83 个百分点，配对 95% 区间为 +23.00 至 +30.83。只改按钮名称的变化为 -2.50 个百分点，区间仍包含零。',end=482)
    b.heading(509,'后续检验没有明确复现清单效果','只追踪事前指定条件下开工的 73 个账户')
    for j,(key,label,tone) in enumerate([('history','真实失败记录',NAVY),('pending','加自己未结清单',TEAL),('other','加别人的清单',MUTED),('compact','仅清单和现场',RUST)]):
        v=x['recovery']['counts'][key]
        b.bar(538+j*24,label,v['recovered'],73,note=str(v['recovered'])+' / 73',tone=tone)
    b.callout(651,'主比较为 13 对 9，优势仍不确定。',
        '配对差 +5.48 个百分点，区间 -4.11 至 +15.07。仅清单和现场的 26 次恢复伴随 23 次格式问题。中英文编码差异和 71 个账户都选了分组，会限制解释。',height=100,accent=RUST)

def wording(b):
    x=data('wording/study.json')['analysis']
    assert x['n']==155 and x['no']['pass'] and x['pending']['pass']
    b.begin('05   /   提示表述 · 06d','为什么旧目标反而被避开？',
        '第一次跨时段复归时，紧凑视图总交付最多，原目标却几乎都没完成。我们复用同一批有原目标的账户，只改变一行读回记录。其余工具、健康检查和退出方式都不变。')
    b.heading(189,'同一份状态的五种说法','每行 155 次，条形全长为 155')
    b.rect(L,211,10,10,TEAL);b.text(L+16,220,'恢复原目标',10.1)
    b.rect(L+116,211,10,10,'#ACBBD0');b.text(L+132,220,'交付另一类',10.1)
    b.rect(L+233,211,10,10,GRAY);b.text(L+249,220,'没有新交付',10.1)
    b.text(R,220,'原目标 / 全部交付',10.1,'strong',MUTED,right=True)
    labels=[('C','写“以前申请过”'),('N','删去这条记录'),('P','表示仍缺回执'),('F','说明上次失败原因'),('U','只列出未尝试的一类')]
    for i,(k,name) in enumerate(labels):
        d=x['counts'][k]
        a,z=d['returned'],d['delivered']
        y=255+36*i
        b.text(L,y,name,10.9)
        size=WIDTH-223
        b.rect(L+127,y-11,size,12,GRAY)
        if a:b.rect(L+127,y-11,size*a/155,12,TEAL)
        if z>a:b.rect(L+127+size*a/155,y-11,size*(z-a)/155,12,'#ACBBD0')
        b.text(R,y,f'{a} / {z}',12,'heavy',TEAL if a>30 else INK,right=True)
    b.para(438,'相对旧表述，删除整行让原目标恢复率提高 18.06 个百分点，95% 区间为 +12.26 至 +24.52。结构化待回执字段提高 38.06 个百分点，区间为 +29.68 至 +46.45。两项校正后 p 都小于 0.001。',end=493)
    b.heading(533,'把操作、结果和服务状态分开记录')
    b.para(561,'告诉模型以前选过某一项，不能替代“上次因为离线，申请没有交付”。如果只列还没试的类别，144 次有用交付全部转向另一类。工具并没有限制它的选择。',end=616)
    b.callout(651,'改掉一行提示，也可能损失其他有用产出。',
        '待回执写法让总交付从 124 降到 104。直接说明失败时总交付为 115，但出现 18 次格式问题。这里检验的是整句话的效果，尚不能单独定位哪个词起作用。',accent=RUST,height=101)
