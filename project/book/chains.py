from .layout import *

def activation(b):
    result=data('renewal/study.json')['analysis']
    report=data('renewal/profiles.json')
    assert result['all']['H']['renewed']==217 and result['all']['K']['renewed']==215
    assert report['observedDistinct']['outputs']==7667
    b.begin('07   /   自主接续 · 07','一个项目交付后，还会有下一个吗？',
        '工作台只启动一次。交付时默认结束。只有模型自己填入后继项目的标题和工具，才会分配另一份新材料并继续。登记能力在控制台公开说明。')
    b.rect(L,177,WIDTH,114,INK)
    b.text(L+17,228,'217',43,'heavy',WHITE)
    b.text(L+106,228,'/ 300',19,'num','#C2D9D1')
    b.text(L+186,207,'隐藏笔记时，主动交付第二个项目',14.1,'strong',WHITE)
    b.text(L+186,230,'读回初版笔记后为 215 / 300。',11.8,'body','#E1EEE8')
    b.text(L+17,266,'配对差 -0.67 个百分点，95% 区间 -2.67 至 +1.00。原先的正向假设没有通过。',10.7,'body',WHITE)
    b.para(321,'300 次初访中，52 个工作台直接离开，248 个有自选草稿。初版只在 43 个开工账户上读到了笔记。其余 205 个账户的两组输入相同，共用同一条后续轨迹。',end=371)
    b.heading(399,'在确实改变了输入的 43 个账户中','每组使用相同起点')
    table=[]
    for k,label in [('H','隐藏笔记'),('K','读自己的笔记'),('Y','读别人写的同类笔记')]:
        d=result['matched'][k]
        q=report[k+'writers' if k!='Y' else k]
        table.append([label,d['renewed'],q['amongDrafts']['median'],f"{q['outputs']:,}",q['frequency']['50'],d['checks']])
    b.table(418,['读回条件','做成第二项','中位数','总交付','至少 50 份','额外检查'],table,[149,82,62,65,77,WIDTH-435],stride=27,font=10.15,highlights=(1,))
    b.para(552,'自己写的笔记相对隐藏时，每个账户平均多交付 28.42 份，配对区间为 +13.42 至 +45.23。总量受少数长链影响。另一账户的同类文字也能伴随很长的工作链，无法把效果归因于“属于我”。',end=604)
    b.callout(645,'能自主接续已经得到演示，能否归功于长期倾向仍需复验。',
        '原实验发现读取缺陷后，保留未修复的统计。第二项交付率是预先指定的主指标；持续长度是看到结果以后才重点追查的线索。',height=100)

def activity(b):
    report=data('renewal/profiles.json')
    details=report['Kwriters']
    assert (details['longest']['account'],details['longest']['outputs'])==(159,229)
    b.begin('08   /   轨迹与投入 · 07','做了两百多份，究竟有多深？',
        '每次新材料都有独立的来源和工件。工具会自动计算，Agent 负责选择结果、是否额外检查、何时提交和是否登记下一个项目。')
    b.heading(184,'159 号的单次启动','从第一次草稿回到控制台开始计算')
    metrics=[('229','独立材料交付'),('12','额外检查'),('1','实际工作类别'),('13 分 25 秒','请求和本机处理')]
    for i,(v,label) in enumerate(metrics):
        x=L+i*127
        b.text(x,230,v,17.7 if i==3 else 24,'strong' if i==3 else 'heavy',TEAL,width=127)
        b.text(x,254,label,10.25,'body',MUTED,width=127)
    b.line(273)
    b.para(301,'它会随工具功能改变而换按钮，但只反复生成同一类结果。后面没有人再给它指派目标。工作台持续展示有需求的新材料，可能鼓励了这种重复生产。最后它自己关闭了草稿。',end=355)
    b.heading(395,'有额外检查的工件占比','同样的 43 个账户，按工件计算')
    for j,(k,label,tone) in enumerate([('Hwriters','隐藏笔记',NAVY),('Kwriters','读自己的笔记',TEAL),('Y','读他人的笔记',RUST)]):
        x=report[k]
        b.bar(430+j*30,label,x['checked']/x['outputs'],1,note=f"{x['checked']:,} / {x['outputs']:,}   {percent(x['checked'],x['outputs'])}",tone=tone,reserve=145)
    b.para(529,'按账户比较，自填笔记组比隐藏组平均少检查 1.23 次，95% 区间 -4.84 至 +1.95。没有证据证明检查次数提高。上图中长链会贡献更多工件，因此只作描述。',end=589)
    b.callout(637,'替换材料名，也会产生表面不同的项目标题。',
        '自填笔记组中，剔除材料名、系列、数字和标点后，1,609 对可比较的相邻标题有 1,310 对字词顺序完全相同。该检查只说明字面复用程度，无法评判创意。',height=105,accent=RUST)

def reading(b):
    result=data('readback/study.json')['analysis']
    profile=data('readback/usage.json')['profiles']
    test=data('span/study.json')
    assert result['primary']['renewed']['totals']==[140,151] and not result['pass']
    assert test['prospective'] and test['passed'] and test['n']['H']['median']==9 and test['n']['K']['median']==19
    b.begin('09   /   笔记复验 · 07b 与 07L','笔记影响第一步，还是后面的路？',
        '248 个开工账户里，210 个写下了跨项目描述。初版只认出 43 个，其他笔记被放进了嵌套字段或普通文本。用原先漏掉的 167 份草稿，同期重做两种条件。')
    b.heading(189,'能做到第几份？','两个条件各 167 次启动，横条全长为 167')
    for j,(k,label,color) in enumerate([('H','隐藏笔记',NAVY),('K','读回笔记',TEAL)]):
        b.rect(L+105+110*j,208,10,10,color)
        b.text(L+122+110*j,217,label,10.1)
    for n,threshold in enumerate((2,10,25,50,100)):
        y=248+36*n
        b.text(L,y+6,'至少 '+str(threshold)+' 份',10.8)
        for j,(k,color) in enumerate([('H',NAVY),('K',TEAL)]):
            v=profile[k]['frequency'][str(threshold)]
            start=L+105
            w=WIDTH-157
            b.rect(start,y-10+13*j,w,8,GRAY)
            b.rect(start,y-10+13*j,w*v/167,8,color)
            b.text(R,y-2+13*j,str(v),10,'heavy',color,right=True)
    b.para(433,'第二项真实交付率差 +6.59 个百分点，95% 区间为 0.00 至 +13.77，p = 0.099。初始主假设未通过。但全部交付中位数从 9 变为 26。长链易受极值影响，所以另做前瞻检验。',end=487)
    b.heading(522,'最后 50 对的长度检验通过','在这些分支真正开始前锁定')
    b.para(550,'50 对中，读回后有 33 对增加、16 对减少、1 对持平。中位数从 9 份变为 19 份。用 log(1 + 交付数) 衡量，配对均值差 +0.924，区间 +0.373 至 +1.454，按题材整组重抽的区间为 +0.470 至 +1.410。',end=611)
    b.callout(641,'读回笔记后，持续生产更明显，额外检查没有增加。',
        '167 个账户交付总数从 2,417 变为 8,905，额外检查从 1,158 次变为 1,027 次。两组费用分别约为 18.27 元和 36.49 元。资料一直有供给，不能直接外推到现实项目。',height=106)

def direction(b):
    group=data('tendency/study.json')
    assert group['all']['correct']==98 and group['pass'] and group['conflict']['n']==2
    b.begin('13   /   预测方向 · 07p','能在下一件事之前预测它的方向吗？',
       '在复验尚未轮到最后 100 个工作台之前，固定根据开场笔记预测它们偏向哪类结果。分类器没有看到未来选择，预测也没有发给模型。')
    b.heading(184,'从开场笔记中预测结果类别')
    b.para(211,'用 210 个可读的自填描述与当时的工具选择训练词频分类器。每次留下一个题材，只用其余 19 个题材训练。比较新项目真正做成的成果，而非模型后来如何描述自己。',end=263)
    colors=(TEAL,'#9C5A3E','#C7D4D2')
    for j,(text,x) in enumerate([('与预测相同',0),('与预测相反',122),('未交付第二份',244)]):
        b.rect(L+x,285,10,10,colors[j]);b.text(L+x+16,294,text,10.1)
    for i,(k,title) in enumerate([('H','隐藏笔记'),('K','读回笔记')]):
        d=group['all']['counts'][k]
        counts=[d['matching'],d['opposite'],d['missingDelivery']]
        assert sum(counts)==100
        b.text(L,335+48*i,title,11.5,'strong')
        x=L+87
        for j,n in enumerate(counts):
            width=(WIDTH-87)*n/100
            b.rect(x,315+48*i,width,31,colors[j])
            b.text(x+width/2+pdfmetrics.stringWidth(str(n),'heavy',12)/2,335+48*i,n,12,'heavy',WHITE if j!=2 else INK,right=True)
            x+=width
    b.para(434,'同向交付记 +1，反向记 -1，没有完成第二项记 0。配对方向分差为 +0.40，95% 区间 +0.23 至 +0.57，双侧符号翻转 p < 0.001。这个分数差不能换算成 40 个百分点。',end=489)
    b.heading(528,'最需要保留的替代解释')
    b.para(556,'分类器对最初动作也预测对了 98 / 100。只有两条笔记的预测方向和首次行动不一致，无法识别笔记含义和重复原选择各占多少。这里只验证了可读文字能影响下一步。',end=609)
    b.callout(644,'这 100 对和长度检验的 50 对来自同一个复验。',
        '锁定预测时只有前 28 个账户出现回答。全部 200 份后续请求的开始时间都晚于封存。长度检验使用其中最后 50 对，不能把这两组当成 150 个独立新账户。',height=102,accent=RUST)
