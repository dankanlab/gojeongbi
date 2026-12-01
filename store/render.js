const { chromium } = require('playwright');
const fs=require('fs'); const du=(f)=>'data:image/png;base64,'+fs.readFileSync(f).toString('base64');
const S=process.env.S||__dirname, F=process.env.F||(__dirname+'/../dev/node_modules/pretendard/dist/web/static/woff2');
const css = `@font-face{font-family:P;src:url(file://${F}/Pretendard-ExtraBold.woff2);font-weight:800}
@font-face{font-family:P;src:url(file://${F}/Pretendard-SemiBold.woff2);font-weight:600}
*{margin:0;box-sizing:border-box} body{font-family:P;}`;
const shots = [
  ['cal','매달 나가는 돈','달력으로 한눈에 보고 체크'],
  ['list','흩어진 고정비','한 목록에 깔끔하게'],
  ['my','결제일은','구글 캘린더에 자동으로'],
  ['d-cal','밤에도 편하게','다크 모드 지원'],
];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 });
  for (const [f,t1,t2] of shots) {
    const html = `<html><head><style>${css}
      body{width:360px;height:640px;background:#1c2b6e;overflow:hidden;position:relative;color:#fff;text-align:center}
      h1{font-weight:800;font-size:27px;line-height:1.25;letter-spacing:-.5px;padding-top:40px}
      h1 span{color:#aebcff}
      .ph{position:absolute;left:48px;top:138px;width:264px;border-radius:30px;overflow:hidden;border:6px solid #0e1640;background:#0e1640;box-shadow:0 18px 40px rgba(0,0,0,.35)}
      .ph img{width:100%;display:block}
    </style></head><body><h1>${t1}<br><span>${t2}</span></h1><div class="ph"><img src="${du(S+'/'+f+'.png')}"></div></body></html>`;
    await p.setContent(html); await p.waitForTimeout(400);
    await p.screenshot({ path: S + '/store-' + f + '.png' });
  }
  const p2 = await b.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
  await p2.setContent(`<html><head><style>${css}
    body{width:1024px;height:500px;background:#eef1f8;color:#1c2b6e;display:flex;align-items:center;padding-left:96px;gap:48px;overflow:hidden}
    img{width:200px;height:200px;border-radius:44px;box-shadow:0 14px 36px rgba(28,43,110,.28)}
    h1{font-weight:800;font-size:64px;letter-spacing:-1.5px}
    p{font-weight:600;font-size:30px;color:#5b6478;margin-top:14px;letter-spacing:-.5px}
  </style></head><body><img src="${du(S+'/icon-512.png')}"><div><h1>고정비 달력</h1><p>매달 나가는 돈, 달력으로 보고 체크</p></div></body></html>`);
  await p2.waitForTimeout(400);
  await p2.screenshot({ path: S + '/feature.png' });
  await b.close();
})();
