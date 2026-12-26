"""새 게임 여섯 가지를 로봇이 끝까지 해 본다. 다 맞히면 만점, 일부러 틀리면 0점이어야 한다.
먼저 python app/build.py. 사용: python app/test/games.py [크롬 경로] [그림 폴더]"""
import asyncio, functools, http.server, sys, threading
from pathlib import Path
from playwright.async_api import async_playwright
SITE = Path(__file__).parents[1] / 'android/site'
H = functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=str(SITE))
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
BOT = """([g,L,age,bad])=>new Promise((res,rej)=>{
 setAge(age);log=[[Date.now()-1e8,g,L,50,L,age]];
 let got=null;const e0=end;end=(a,b)=>{got=[a,b];e0(a,b)};
 const tapit=b=>{b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));b.click()};
 const B=()=>[...body.querySelectorAll('button')];let seen=[],lit=null,first=null,last='',done=0,mark=null,t0=null,beat=0;
 openGame(g);$('#go').click();const st=Date.now();
 const iv=setInterval(()=>{
  if(got){clearInterval(iv);return res(got)}
  if(Date.now()-st>150000){clearInterval(iv);return rej(new Error('안 끝남 '+g))}
  if(g==='stroop'){const k=$('.ink');if(k&&k!==mark){mark=k;const w=+k.dataset.w,b=B();b[bad?(w+1)%b.length:w].click()}}
  if(g==='arrows'){const a=$('#ar');if(a&&a.textContent&&!mark){mark=1;const w=+a.dataset.w;tapit(B()[bad?(w+1)%4:w])}if(a&&!a.textContent)mark=null}
  if(g==='change'){const p=$('.pics');if(!p){mark=null;return}const c=[...p.children],now=c.map(x=>x.textContent+x.style.color);if(c.some(x=>x.disabled)){first=now}else if(p!==mark){mark=p;const o=now.findIndex((x,i)=>x!==first[i]);if(now.filter((x,i)=>x!==first[i]).length!==1){clearInterval(iv);return rej(new Error('하나만 바뀌지 않음'))}c[bad?c.findIndex((x,i)=>i!==o&&x.tagName==='BUTTON'):o].click()}}
  if(g==='echo'){const p=$('.snd');if(p!==mark){mark=p;seen=[];lit=null;done=0}if(!p)return;const b=B(),i=b.findIndex(x=>x.classList.contains('on'));if(done)return;if($('#gstat').textContent.startsWith('이제')){done=1;(bad?[(seen[0]+1)%4]:seen).forEach(x=>b[x].click())}else if(i!==lit){lit=i;if(i>=0)seen.push(i)}}
  if(g==='path'){const p=$('.grid');if(p!==mark){mark=p;done=0}if(p&&!done&&$('#gstat').textContent.startsWith('‘출발’')){done=1;const w=p.dataset.p.split(',').map(Number),b=B();if(bad)b.find((x,i)=>!w.includes(i)).click();else w.forEach(x=>b[x].click())}}
  if(g==='rhythm'){const t=$('#tap');if(!t||!t.dataset.t0)return;if(t!==mark){mark=t;beat=0}const G=+t.dataset.gap,at=+t.dataset.t0+(4+beat+(bad?.42:0))*G;if(beat<4&&performance.now()>=at){beat++;t.dispatchEvent(new PointerEvent('pointerdown'))}}
 },8)})"""
async def main():
    fails = []
    async with async_playwright() as p:
        b = await p.chromium.launch(**({'executable_path': sys.argv[1]} if len(sys.argv) > 1 else {}))
        gate = asyncio.Semaphore(3)
        async def one(g, L, age, bad):
            async with gate:
                pg = await b.new_page(viewport={'width': 375, 'height': 740}); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
                await pg.route('**/three.min.js', lambda r: r.fulfill(body='', content_type='text/javascript'))
                await pg.goto(f'http://127.0.0.1:{srv.server_port}/')
                try:
                    r = await pg.evaluate(BOT, [g, L, age, bad]); ok = r[1] > 0 and not errs and (r[0] == 0 if bad else r[0] >= r[1] - (1 if g == 'rhythm' else 0))
                except Exception as e: r, ok = str(e)[:200], False
                over = await pg.evaluate("document.querySelector('#game').scrollWidth-innerWidth"); ok = ok and over <= 0
                print('통과' if ok else '실패', g, L, age, '일부러 틀림' if bad else '', r, errs, over, flush=True)
                if not ok: fails.append(g)
                await pg.close()
        G = ['stroop', 'arrows', 'change', 'echo', 'rhythm', 'path']
        await asyncio.gather(*[one(g, L, a, bad) for g in G for L, a, bad in ((1, 'kid', False), (5, 'adult', False), (10, 'teen', False), (4, 'senior', True))])
        if len(sys.argv) > 2:
            for g, age in zip(G, ['teen', 'kid', 'adult', 'kid', 'adult', 'senior']):
                pg = await b.new_page(viewport={'width': 375, 'height': 740}); await pg.goto(f'http://127.0.0.1:{srv.server_port}/')
                await pg.evaluate("([g,a])=>{setAge(a);log=[[1e12,g,5,50,5,a]];openGame(g);$('#go').click()}", [g, age]); await pg.wait_for_timeout(1700); await pg.screenshot(path=f'{sys.argv[2]}/{g}.png'); await pg.close()
        await b.close()
    sys.exit(1 if fails else 0)
asyncio.run(main())
