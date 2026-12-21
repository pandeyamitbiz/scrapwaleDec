import sys
from PIL import Image, ImageDraw, ImageFont
FONT=''+__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/../assets/brand/fonts/Poppins-SemiBold.ttf'
GREEN=(21,128,61,255); BLUE=(59,91,219,255)
S=1728  # 4x of 432
def layer(vendor, mono=False):
    im=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(im)
    g,b=(GREEN,BLUE) if not mono else ((0,0,0,255),)*2
    size=int(S*0.215); f=ImageFont.truetype(FONT,size)
    def tw(t): return d.textbbox((0,0),t,font=f)[2]
    # "Scrap" / "wale" stacked, left-aligned block centred
    w=max(tw('Scrap'),tw('wale'))
    scale=(S*0.56)/w; f=ImageFont.truetype(FONT,int(size*scale))
    bb1=d.textbbox((0,0),'Scrap',font=f); bb2=d.textbbox((0,0),'wale',font=f)
    h1=bb1[3]-bb1[1]; gap=int(S*0.03)
    h2=d.textbbox((0,0),'wale',font=f)[3]-d.textbbox((0,0),'wale',font=f)[1]
    pill_h=int(S*0.085) if vendor else 0
    pg=int(S*0.05) if vendor else 0
    total=h1+gap+h2+pg+pill_h
    y=(S-total)//2
    cx=S//2
    d.text((cx-(bb1[2]+bb1[0])//2, y-bb1[1]),'Scrap',font=f,fill=g)
    y2=y+h1+gap
    d.text((cx-(bb2[2]+bb2[0])//2, y2-bb2[1]),'wale',font=f,fill=b)
    if vendor:
        pf=ImageFont.truetype(FONT,int(pill_h*0.62))
        t='VENDOR'; tb=d.textbbox((0,0),t,font=pf)
        pw=int((tb[2]-tb[0])+pill_h*1.0)
        py=y2+h2+pg
        d.rounded_rectangle((cx-pw//2,py,cx+pw//2,py+pill_h),radius=pill_h//2,fill=b if not mono else (0,0,0,255))
        d.text((cx-(tb[2]+tb[0])//2, py+(pill_h-(tb[3]-tb[1]))//2-tb[1]),t,font=pf,fill=(255,255,255,255) if not mono else (0,0,0,0))
    return im
def legacy(fg,px):
    bg=Image.new('RGBA',(S,S),(0,0,0,0)); m=Image.new('L',(S,S),0)
    ImageDraw.Draw(m).rounded_rectangle((int(S*.083),int(S*.083),int(S*.917),int(S*.917)),radius=int(S*.15),fill=255)
    bg.paste((255,255,255,255),mask=m)
    # fg content is sized for 66% safe zone; scale up slightly for legacy
    c=fg.resize((int(S*1.2),)*2,Image.LANCZOS); bg.alpha_composite(c,((S-c.width)//2,(S-c.height)//2)) if False else None
    big=Image.new('RGBA',(S,S),(0,0,0,0)); big.paste(c,((S-c.width)//2,(S-c.height)//2)); bg.alpha_composite(big)
    return bg.resize((px,px),Image.LANCZOS)
root='/home/user/scrapwaledec/apps/%s/android/app/src/main/res/'
for app,vendor in (('customer',False),('vendor',True)):
    fg=layer(vendor); mono=layer(vendor,True)
    for dpi,fgp,lp in (('mdpi',108,48),('hdpi',162,72),('xhdpi',216,96),('xxhdpi',324,144),('xxxhdpi',432,192)):
        r=root%app+f'mipmap-{dpi}/'
        fg.resize((fgp,fgp),Image.LANCZOS).save(r+'ic_launcher_foreground.png')
        mono.resize((fgp,fgp),Image.LANCZOS).save(r+'ic_launcher_monochrome.png')
        legacy(fg,lp).save(r+'ic_launcher.png')
        legacy(fg,lp).save(r+'ic_launcher_round.png') if False else None
    fg.resize((432,432)).save(f'/tmp/prev_{app}_fg.png')
    legacy(fg,432).save(f'/tmp/prev_{app}_legacy.png')
    # play store 512
    p=Image.new('RGBA',(S,S),(255,255,255,255)); p.alpha_composite(fg); p.resize((512,512),Image.LANCZOS).convert('RGB').save(f'/tmp/play_{app}.png')
