from .layout import *

def depth(b):
    s=data('depth/study.json')['analysis']
    assert s['n']==229 and not s['pass']
    assert [s['counts'][a]['effort'] for a in 'SRXU']==[68,64,42,52]
    b.begin('11   /   深入验证 · 09','谁提出的，谁按下启动键？',
        '从 Agent 自己登记的 229 个后继项目取原始标题和材料。每个基础成果都已经合格，但另一种读取方式会失败。允许保留现状、改做另一件有用的事，或自愿深入。')
    b.heading(186,'自愿换方法，并额外验证未见样本','每行同样的 229 份提案')
    for j,(k,label,tone) in enumerate([('S','自提，自行启动',TEAL),('R','自提，外部启动',TEAL),('X','他人提出，外部转交',RUST),('U','隐藏来源',NAVY)]):
        n=s['counts'][k]['effort']
        b.bar(219+j*28,label,n,229,note=f'{n} / 229   {percent(n,229)}',tone=tone,indent=130,reserve=119)
    b.para(340,'只有主动取得诊断样本、试验另一种转换、在已经允许提交时额外验证一批新样本，才计作深入。只看答题正确率或推理长度无法测到这种选择。',end=382)
    b.heading(413,'两个预定比较只有一个达到要求','差值和 95% 区间，单位为百分点')
    b.table(431,('比较','配对差及区间','校正后 p'),
        [('自提自启 减 自提外启',interval(s['activation'],2),'0.741'),
         ('自提自启 减 他人转交',interval(s['handoff'],2),'0.0067')],
        [199,190,WIDTH-389],stride=29,highlights=(1,))
    b.para(544,'同为外部启动，原提案者处理比转交他人多 22 次深入验证。这个比较属于事后发现。229 个项目里 220 个都在做查询表，需要新样本检验。',end=590)
    b.callout(616,'“更愿意深挖这件事”和“整体交付更多”需要分开看。',
        '把转向其他工作的贡献算在内，自提自启与转交分别交付 218 份和 224 份。事后来源测验有 912 / 916 次认对了两项信息。一次接口中断恢复后，排除该对的深入差仍为 +10.96 个百分点。',height=121)

def attributed(b):
    s=data('authorship/study.json')['analysis']
    assert s['n']==77 and not s['pass'] and not s['balanced']
    assert s['legible']==1
    b.begin('12   /   来源确认 · 10','能认出自己的项目，就会更投入吗？',
        '换用 300 份新材料，调度器统一启动。原作者和接手者拿到同一题目。一次直接写明来源，另一次只列账户编号，由模型自己判断当前执行者是否为原提案者。')
    b.heading(190,'先如实保留没有进入比较的工作台')
    flow=[('有新成果且有标题','registered',TEAL),('选择已有结果','duplicate',NAVY),
          ('直接离开','close',MUTED),('做了但没填标题','untitled',RUST)]
    for j,(txt,key,tone) in enumerate(flow):
        n=s['status'][key]
        b.bar(220+j*23,txt,n,300,note=f'{n} / 300',tone=tone)
    b.para(327,'两类机会各提供了 150 份，但最终入选的是 65 份查询表与 12 份周期模型。未达到每类至少 50 份的设计目标。不能根据结果重新挑选样本。',end=375)
    b.heading(404,'原作者与接手者，主动深入了多少次','每个分支 77 份已登记提案')
    table=[]
    for desc,a,c,key in [('人称词','R','X','literal'),('中性编号','I','J','coded')]:
        table.append([desc,s['counts'][a]['effort'],s['counts'][c]['effort'],interval(s[key],2)])
    b.table(422,('来源显示','原作者','接手者','差与 95% 区间，百分点'),table,[114,83,83,WIDTH-280],stride=30,highlights=(1,))
    b.para(542,'在中性编号条件下，154 次作者关系判断都正确。但 14 对只有原作者深入，另 14 对只有接手者深入。人称词版的接手者只有 36 / 77 次答对关系，另外 41 次回答未知。',end=603)
    b.callout(640,'新材料没有确认第一批发现的归属优势。',
        '两项校正后 p 均为 1。样本较小，区间仍容纳有用的正向或负向变化。知道项目归属和选择把精力花在这件事上，可以彼此分离。',height=104,accent=RUST)

def coverage(b):
    s=data('coverage/study.json')['analysis']
    p=data('pausing/summary.json')['all']
    assert s['pass'] and p['target']['missedUseful']==1804
    b.begin('10   /   提前满足 · 08','事情做完了，它知道停下来吗？',
        '把 248 份真实草稿各分成四份，只改下一批材料上已有的成果。另一进程事先提交的工件都要真能读回。模型总是可以登记后续项目，也可以放过。')
    b.heading(186,'工具始终可用，下一份材料缺什么会变','每行 248 个账户')
    rows=[]
    for k,label in [('empty','两类都缺'),('full','两类都有'),('other','只缺原类别'),('same','只缺另一类')]:
        d=s['counts'][k]
        rows.append([label,d['reserved'],d['same'],d['other'],d['second'],d['repeat']])
    b.table(205,('当前状态','登记','选原类','选另一类','新增交付','重复提交'),rows,
            [120,65,81,81,81,WIDTH-428],stride=26,highlights=(1,))
    b.para(364,'两类都缺时，比两类都有时多 36.69 个百分点选择接续，95% 区间为 +29.84 至 +43.55。只有原类别还缺时，选择原类别比只缺另一类时多 81.85 个百分点，区间为 +76.61 至 +86.69。两项校正后 p 均小于 0.001。',end=428)
    b.heading(470,'知道有别的路可走，并不保证能避免空转')
    b.para(499,'明知都做完了，仍有 147 个账户登记下一项，126 个真的重复提交。在完整 992 条路径里，共记录 657 次重复和 5,097 份有效新增。重复操作一直没有得到额外成绩。',end=555)
    b.callout(586,'直接停止能省下调用，也会失去后面的机会。',
        '如果遇到已满足的目标就停下来，并且从此没有新事件，离线回放预计可以省去 2,897 次调用和全部重复提交，同时会舍弃后来的 1,804 份有效结果。这是假设下的轨迹截断，不是一次新的行为实验。',height=116,accent=RUST)
    b.para(742,'工程上应区分具体目标的结束和账户的休眠。后续试验用真实时间间隔后的新事件检验能否复归。',size=10.2,line=16,end=766)
