const H = require('../dev/harness');
const life = require('../dev/seedlife');
(async () => {
  for (const dark of [false, true]) {
    const h = await H.open({ seed: 'full', seedAt: '2026-10-02', now: '2026-11-20', viewport: { width: 360, height: 640 }, dsf: 3, dark, afterSeed: life });
    await h.page.waitForTimeout(1500);
    await h.shot(dark ? 'd-cal' : 'cal');
    if (!dark) {
      await h.page.click('.tabbar [data-tab="list"]'); await h.page.waitForTimeout(800); await h.shot('list');
      await h.page.click('.tabbar [data-tab="my"]'); await h.page.waitForTimeout(800); await h.shot('my');
    }
    console.log('errors', h.errors);
    await h.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
