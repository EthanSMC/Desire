"""Vector PDF composition utilities. All dimensions are typographic points from the top."""
from pathlib import Path
import json,re
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4

ROOT=Path(__file__).resolve().parents[2]
DATA=ROOT/'runs'
TEMP=ROOT/'tmp/pdfs'
OUTPUT=ROOT/'output/pdf/Desire-Continuity-ZH.pdf'
def data(relative):
    return json.loads((DATA/relative).read_bytes())
def exist(relative):
    return (DATA/relative).is_file()

for name,file in [('body','STHeiti Light.ttc'),('strong','STHeiti Medium.ttc'),
        ('headline','Supplemental/Georgia Italic.ttf'),('num','Supplemental/Arial.ttf'),
        ('heavy','Supplemental/Arial Bold.ttf'),('mono','Supplemental/Courier New.ttf')]:
    pdfmetrics.registerFont(TTFont(name,'/System/Library/Fonts/'+file,subfontIndex=1 if file.endswith('ttc') else 0))

W,H=A4
L,R=42,W-42
WIDTH=R-L
PAPER='#FBFAF5';INK='#142F31';MUTED='#42595B';TEAL='#006858';RUST='#A1441E';NAVY='#385778'
FADE='#E2EEE9';GOLD='#F6E7D8';LINE='#CCD7D2';GRAY='#E8ECE7';WHITE='#FFFFFF'
def pp(v,d=1):
    return f'{v*100:+.{d}f}' if v else f'{0:.{d}f}'
def interval(t,d=1):
    return f"{pp(t['delta'],d)} [{pp(t['ci95'][0],d)}, {pp(t['ci95'][1],d)}]"
def score(t,d=3):
    return f"{t['delta']:+.{d}f} [{t['ci95'][0]:+.{d}f}, {t['ci95'][1]:+.{d}f}]"
def percent(a,b):
    return f'{100*a/b:.1f}%' if b else '不可估计'
def wrap(text,font,size,width):
    # Keep numbers and short English words intact. Avoid punctuation hanging
    # on the left margin; width is checked after each wrap.
    tokens=re.findall(r'[+\-]?[A-Za-z0-9][A-Za-z0-9_.%/+\-]*|.',text)
    lines=[]
    line=''
    for part in tokens:
        if pdfmetrics.stringWidth(line+part,font,size)<=width:
            line+=part
            continue
        if part in '，。！？；”、）％】》）' and line:
            at=len(line)-1
            while at>0 and line[at].isascii() and line[at-1].isascii():at-=1
            lines.append(line[:at].rstrip())
            line=line[at:]+part
        else:
            lines.append(line.rstrip())
            line=part.lstrip()
    if line:lines.append(line)
    return lines
class Report:
    def __init__(self,file,total,proof):
        self.c=Canvas(str(file),pagesize=A4,pageCompression=1)
        self.c.setTitle('Desire | 什么让 Agent 在上一项目完成后继续工作')
        self.c.setSubject('DeepSeek Flash 行为研究 / 自主接续、跨时段恢复、价值变化与目标来源')
        self.c.setAuthor('Desire 研究项目')
        self.total=total
        self.page=0
        self.proof=proof
    def rect(self,x,y,w,h,color):
        if w<0 or x<0 or x+w>W+.01 or y+h>H+.01:raise ValueError((self.page,x,y,w,h))
        self.c.setFillColor(HexColor(color))
        self.c.rect(x,H-y-h,w,h,stroke=0,fill=1)
    def line(self,y,x=L,r=R,color=LINE,weight=.6):
        self.c.setStrokeColor(HexColor(color));self.c.setLineWidth(weight)
        self.c.line(x,H-y,r,H-y)
    def text(self,x,y,s,size=11,font='body',color=INK,*,right=False,width=None):
        s=str(s)
        advance=pdfmetrics.stringWidth(s,font,size)
        limit=(x-L if right else R-x) if width is None else width
        if advance>limit+.25 or y>818:raise ValueError((self.page,round(y),s,round(advance,2),round(limit,2)))
        self.c.setFont(font,size);self.c.setFillColor(HexColor(color))
        self.c.drawString(x-advance if right else x,H-y,s)
    def para(self,y,s,*,x=L,width=WIDTH,size=11.4,line=19,color=MUTED,font='body',end=769):
        lines=wrap(s,font,size,width)
        if y+(len(lines)-1)*line>end:raise ValueError((self.page,'paragraph overflow',s,lines,end))
        for j,target in enumerate(lines):self.text(x,y+j*line,target,size,font,color,width=width)
        return y+len(lines)*line
    def heading(self,y,title,sub=''):
        self.text(L,y,title,15.4,'strong')
        if sub:
            free=WIDTH-pdfmetrics.stringWidth(title,'strong',15.4)-12
            self.text(R,y,sub,9.3,'body',MUTED,right=True,width=free)
    def begin(self,label,heading,subtitle):
        if self.page:self.c.showPage()
        self.page+=1
        self.rect(0,0,W,H,PAPER)
        self.c.bookmarkPage('p'+str(self.page))
        self.c.addOutlineEntry(heading,'p'+str(self.page))
        self.text(L,42,'Desire',21,'headline',TEAL)
        self.text(L+76,41,'行为研究',10,'strong',MUTED)
        self.text(R,41,label,10,'strong',TEAL,right=True)
        self.line(56,color=INK,weight=.95)
        self.text(L,100,heading,23.2,'strong')
        self.para(130,subtitle,size=11.3,line=18,end=152)
        self.line(787)
        self.text(L,807,'DESIRE    /    LAB NOTES     '+('DRAFT' if self.proof else '2026.12'),8.8,'heavy',MUTED)
        self.text(R,807,f'{self.page:02d}    /    {self.total:02d}',10,'heavy',TEAL,right=True)
        self.line(787,L,L+WIDTH*self.page/self.total,TEAL,1.8)
    def callout(self,y,title,message,*,accent=TEAL,height=89):
        self.rect(L,y,WIDTH,height,FADE if accent==TEAL else GOLD)
        self.rect(L,y,3,height,accent)
        self.text(L+15,y+25,title,13.2,'strong',accent,width=WIDTH-30)
        self.para(y+47,message,x=L+15,width=WIDTH-30,size=10.55,line=17.1,color=INK,end=y+height-10)
    def table(self,y,headers,rows,widths,*,stride=27,font=10.5,highlights=(),left=1):
        assert len(headers)==len(widths) and abs(sum(widths)-WIDTH)<.5
        self.rect(L,y,WIDTH,25,INK)
        def row(top,values,head=False,highlight=False):
            assert len(values)==len(widths)
            x=L
            for j,(w,s) in enumerate(zip(widths,values)):
                right=j>=left
                face='strong' if head or highlight and j==0 else 'body'
                size=9.65 if head else font
                if not head and right and re.fullmatch(r'[0-9+.%, /¥\[\]()\-]+',str(s)):
                    face='heavy' if highlight else 'num'
                color=WHITE if head else TEAL if highlight else INK
                self.text(x+w-7 if right else x+7,top+(25 if head else stride)/2+size*.34,
                    s,size,face,color,right=right,width=w-14)
                x+=w
        row(y,headers,head=True)
        place=y+25
        for j,values in enumerate(rows):
            if j in highlights:self.rect(L,place,WIDTH,stride,FADE)
            row(place,values,highlight=j in highlights)
            place+=stride
            self.line(place)
        return place
    def bar(self,y,label,value,maximum,*,note='',tone=TEAL,indent=118,reserve=85):
        self.text(L,y,label,10.8,'body',INK,width=indent-6)
        span=WIDTH-indent-reserve
        self.rect(L+indent,y-8,span,8,GRAY)
        assert 0<=value<=maximum and maximum>0
        if value:self.rect(L+indent,y-8,span*value/maximum,8,tone)
        self.text(R,y,note or f'{value:,}',11,'heavy',tone,right=True,width=reserve-4)
    def url(self,x,y,title,href):
        self.text(x,y,title,10.3,'body',TEAL)
        self.c.linkURL(href,(x,H-y-4,x+pdfmetrics.stringWidth(title,'body',10.3),H-y+12),relative=0,thickness=0)
    def end(self):
        assert self.page==self.total
        self.c.save()
