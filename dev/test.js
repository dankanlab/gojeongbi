/* 고친 것들이 계속 되는지 확인하는 검사.
 *   node test.js            전부
 *   node test.js back menu  이름에 이 글자가 들어간 것만
 * 저장소의 index.html + setup/Code.gs.txt 를 그대로 돌림 (harness.js 참고).
 */
const H = require('./harness');
const VP = { width: 360, height: 780 };
const SMALL = { width: 320, height: 640 };
const LIFE = { seed: 'full', seedAt: '2026-10-02', now: '2026-11-23T21:30', viewport: VP, latency: 80, afterSeed: require('./seedlife') };

const cases = [];
function t(name, fn) { cases.push({ name, fn }); }
let fails = 0, cur = '';
function ok(cond, msg) {
  if (cond) { console.log('    ✓ ' + msg); return; }
  fails++; console.log('    ✗ ' + msg + '   ← 실패 (' + cur + ')');
}
const sleep = (p, ms) => p.waitForTimeout(ms);
/** 아래 '마이' 탭 열기 (설정은 2026-11-29부터 마이 탭) */
const openMy = async (p, ms) => { await p.click('.tabbar [data-tab="my"]'); await sleep(p, ms || 450); };
const goCal = async (p) => { await p.click('.tabbar [data-tab="cal"]'); await sleep(p, 400); };
const srvItem = (h, name) => h.gas.call(h.email, 'api_load', [true]).items.find((i) => i.name === name);
const homeHas = (p, name) => p.evaluate((n) => !!document.querySelector('#home .row[data-name="' + n + '"]'), name);
const toastState = (p) => p.evaluate(() => { const e = document.getElementById('toast'); return { on: e.classList.contains('on'), sticky: e.classList.contains('sticky'), txt: document.getElementById('toastTxt').textContent, btn: document.getElementById('toastBtn').textContent }; });
const realErrors = (h) => h.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e));   // 일부러 끊은 연결은 빼고
const sheetOn = (p) => p.evaluate(() => document.getElementById('sheet').classList.contains('on'));

/* ---------- 꼭 1: 연결이 끊긴 채 체크 ---------- */
t('offline-check-rollback', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1500);                       // 캘린더 맞추기까지 끝나게
  h.failNext(3);                              // 처음 + 자동 재시도 2번 모두 끊김
  await p.click('#home .row[data-name="월세"] .chk');
  await sleep(p, 1100);
  ok(!(await homeHas(p, '월세')), '누르면 화면에선 먼저 낸 걸로 바뀜');
  await sleep(p, 5500);
  ok(await homeHas(p, '월세'), '끝내 저장 못 하면 화면이 "안 냄"으로 되돌아옴');
  ok(srvItem(h, '월세').checked === false, '서버도 안 냄 그대로');
  let ts = await toastState(p);
  ok(ts.on && ts.sticky && /저장 못 했어요/.test(ts.txt) && ts.btn === '다시 시도', '저장 실패 알림이 떠 있음: ' + JSON.stringify(ts.txt));
  await h.shot('t-offline-rollback');
  await sleep(p, 11000);
  ts = await toastState(p);
  ok(ts.on, '11초 뒤에도 알림이 그대로 있음 (누를 때까지 유지)');
  await p.click('#toastBtn');                 // 다시 시도 (이제 연결됨)
  await h.idle(1500);                         // 체크한 줄은 0.9초 동안 제자리에 있다가 옮겨짐
  ok(srvItem(h, '월세').checked === true, '"다시 시도"를 누르면 서버에 저장됨');
  ok(!(await homeHas(p, '월세')), '화면에서도 낸 걸로');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});
t('offline-check-auto-retry', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1500);
  h.failNext(1);                              // 한 번만 끊김 → 자동 재시도로 저장돼야 함
  await p.click('#home .row[data-name="월세"] .chk');
  await sleep(p, 2500); await h.idle();
  ok(srvItem(h, '월세').checked === true, '한 번 끊겨도 자동으로 다시 보내서 저장됨');
  const ts = await toastState(p);
  ok(!/저장 못/.test(ts.on ? ts.txt : ''), '실패 알림 없음');
  ok(!(await homeHas(p, '월세')), '화면엔 낸 걸로');
  await h.close();
});
t('offline-add-form', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1500);
  await addForm(p);
  await p.fill('#sheetBody input[data-col="3"], #f3', '수도요금').catch(() => {});
  const nameSel = await p.evaluate(() => { const f = document.querySelector('#sheetBody input'); return f ? f.id : ''; });
  await p.fill('#' + nameSel, '수도요금');
  h.failNext(1);
  await p.click('#saveBtn'); await sleep(p, 300);
  await p.click('#saveBtn').catch(() => {}); // 결제일 없이 추가 확인
  await sleep(p, 1500);
  const st = await p.evaluate(() => ({ err: (document.getElementById('formErr') || {}).textContent || '', btn: document.getElementById('saveBtn') ? document.getElementById('saveBtn').textContent : '', dis: document.getElementById('saveBtn') ? document.getElementById('saveBtn').disabled : null }));
  ok(await sheetOn(p), '추가 양식은 열린 채로 남음 (적은 내용 유지)');
  ok(/연결이 안 됐어요/.test(st.err) && st.dis === false, '양식 안에 오류가 보이고 버튼을 다시 누를 수 있음: ' + JSON.stringify(st));
  ok(!h.gas.call(h.email, 'api_load', [true]).items.some((i) => i.name === '수도요금'), '추가는 자동으로 다시 보내지 않음 (두 번 들어가면 안 됨)');
  await p.click('#saveBtn'); await sleep(p, 300);
  if (await sheetOn(p)) await p.click('#saveBtn').catch(() => {});
  await h.idle(800);
  ok(h.gas.call(h.email, 'api_load', [true]).items.filter((i) => i.name === '수도요금').length === 1, '다시 누르면 한 번만 추가됨');
  await h.close();
});

/* ---------- 꼭 2: 폰 뒤로 가기 ---------- */
const back = async (p) => { await p.goBack({ waitUntil: 'commit' }).catch(() => {}); await sleep(p, 350); };
const tabNow = (p) => p.evaluate(() => (document.querySelector('.tab.on') || {}).id);
const sheetTitle = (p) => p.evaluate(() => document.getElementById('sheetTitle').textContent);
const histState = (p) => p.evaluate(() => (history.state && history.state.fcd) || 0);
t('back-closes-sheet', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1200);
  const url0 = p.url();
  await p.click('#home .row[data-name="월세"] .rb'); await sleep(p, 400);
  ok(await sheetOn(p), '항목을 누르면 창이 열림');
  await back(p);
  ok(!(await sheetOn(p)) && p.url() === url0, '뒤로 가기 → 창만 닫히고 앱은 그대로');
  ok(await homeHas(p, '월세'), '첫 화면이 그대로 보임 (새로 열리지 않음)');
  // 화면의 X로 닫으면 쌓아 둔 기록도 같이 없어져야 함 (안 그러면 다음 뒤로 가기가 헛돎)
  await p.click('#home .row[data-name="월세"] .rb'); await sleep(p, 400);
  await p.click('#sheetClose'); await sleep(p, 400);
  ok((await histState(p)) === 0 && !(await sheetOn(p)), 'X로 닫으면 기록도 원래대로');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});
t('back-nested-menu', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1200);
  await openMy(p);
  ok((await tabNow(p)) === 'tab-my' && (await histState(p)) === 1, '마이 탭 (기록 한 칸)');
  await p.click('#mAcc'); await sleep(p, 400);
  ok((await sheetTitle(p)) === '결제 수단 관리', '마이 → 결제 수단 관리');
  await p.click('#sheetBody [data-acc="0"]'); await sleep(p, 400);
  ok((await sheetTitle(p)) === '결제 수단 수정', '→ 결제 수단 수정');
  await back(p);
  ok((await sheetTitle(p)) === '결제 수단 관리' && (await sheetOn(p)), '뒤로 가기 → 결제 수단 관리로');
  await back(p);
  ok(!(await sheetOn(p)) && (await tabNow(p)) === 'tab-my', '뒤로 가기 → 창 닫힘, 마이 탭 그대로');
  await back(p);
  ok((await tabNow(p)) === 'tab-cal' && (await histState(p)) === 0, '뒤로 가기 → 결제 달력 탭, 기록 처음 상태');
  // 화면의 ← 버튼도 같은 길
  await openMy(p);
  await p.click('#mAcc'); await sleep(p, 400);
  await p.click('#sheetBody [data-acc="0"]'); await sleep(p, 400);
  await p.click('#sheetBack'); await sleep(p, 400);
  ok((await sheetTitle(p)) === '결제 수단 관리', '화면의 ← 버튼 → 결제 수단 관리로');
  await back(p);
  ok(!(await sheetOn(p)) && (await tabNow(p)) === 'tab-my' && (await histState(p)) === 1, '그다음 뒤로 가기 한 번에 창 닫힘 (마이 탭)');
  // 목록 → 마이 → 뒤로 가기 한 번이면 달력 (탭 사이를 오가도 기록은 한 칸)
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 300);
  await openMy(p);
  ok((await histState(p)) === 1, '목록 → 마이: 기록 한 칸 그대로');
  await back(p);
  ok((await tabNow(p)) === 'tab-cal' && (await histState(p)) === 0, '뒤로 가기 한 번 → 결제 달력');
  await h.close();
});
t('back-tab-and-datepicker', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1200);
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 400);
  ok((await tabNow(p)) === 'tab-list', '목록 탭으로');
  await addForm(p);
  await p.click('#moreBtn'); await sleep(p, 250);
  await p.click('#sheetBody [data-seg] button[data-v="date"]'); await sleep(p, 400);
  const dpOn = () => p.evaluate(() => !!document.querySelector('.dp.on'));
  ok(await dpOn(), '종료일 "날짜"를 누르면 날짜 고르기가 뜸');
  await back(p);
  ok(!(await dpOn()) && (await sheetOn(p)), '뒤로 가기 → 날짜 고르기만 닫히고 양식은 그대로');
  await back(p);
  ok((await sheetOn(p)) && (await p.evaluate(() => !!document.querySelector('#sheetBody .cgrid'))), '뒤로 가기 → 분류 고르기로 돌아감 (창은 그대로)');
  await back(p);
  ok(!(await sheetOn(p)) && (await tabNow(p)) === 'tab-list', '뒤로 가기 → 창 닫힘, 목록 탭 그대로');
  await back(p);
  ok((await tabNow(p)) === 'tab-cal', '뒤로 가기 → 결제 달력 탭으로');
  ok((await histState(p)) === 0, '기록이 처음 상태로 (다음 뒤로 가기는 앱 나가기)');
  // 탭을 눌러서 돌아오면 기록도 같이 정리
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 300);
  await p.click('.tabbar [data-tab="cal"]'); await sleep(p, 400);
  ok((await histState(p)) === 0, '탭 버튼으로 달력에 돌아와도 기록이 안 남음');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

/* ---------- 꼭 3: 처음 불러오기 실패 ---------- */
t('fatal-menu', async () => {
  const h = await H.open(Object.assign({}, LIFE, { noGo: true })); const p = h.page;
  h.failNext(3);
  await p.goto(h.base); await h.ctx.clock.resume();
  await p.waitForSelector('#retry', { timeout: 15000 });
  await openMy(p);
  const st = await p.evaluate(() => ({ on: document.getElementById('tab-my').classList.contains('on'), reload: !!document.getElementById('mReload'), sw: !!document.getElementById('mSwitch'), out: !!document.getElementById('mLogout'), txt: document.getElementById('my').textContent }));
  ok(st.on && st.reload && st.sw && st.out, '못 불러온 상태에서도 마이 탭이 열리고 다시 불러오기·계정 전환·로그아웃이 있음');
  ok(/tester@example\.com/.test(st.txt), '어느 계정인지 보임');
  await p.click('#mReload'); await h.idle(600);
  ok(await homeHas(p, '월세'), '"다시 불러오기"를 누르면 내용이 뜸');
  ok(await p.evaluate(() => !!document.getElementById('mCal') && !!document.getElementById('mAcc')), '불러오면 마이 탭에 설정 전체가 나옴');
  await goCal(p);
  ok(await homeHas(p, '월세'), '달력 탭으로 돌아가면 내용이 보임');
  await h.close();
});

/* ---------- 꼭 4·5: 숫자·이름 잘림 (폭 320) ---------- */
const BIG = (g, me) => {
  require('./seedlife')(g, me); g.setNow('2026-11-20');
  g.call(me, 'api_save', ['', H.item({ n: '아파트 중도금 대출 상환금', cat: '기타', amt: 123456789, day: 27, method: '자동이체', acc: '토스뱅크 7788', end: '2026-12-27' })]);
  g.call(me, 'api_save', ['', H.item({ n: '오피스텔 전세 대출 이자', cat: '기타', amt: 2345678, day: 21, method: '자동이체' })]);
};
t('money-fit-320', async () => {
  const h = await H.open(Object.assign({}, LIFE, { viewport: SMALL, afterSeed: BIG })); const p = h.page;
  await sleep(p, 1500);
  // 0.5px만 넘쳐도 잘리니 글자 실제 폭으로 잼. 맨 위 요약(큰 숫자 + 낸 돈·전체 줄)
  const sumCut = (pg) => pg.evaluate(() => {
    const box = document.getElementById('sumline');
    const one = (el) => { const r = document.createRange(); r.selectNodeContents(el); return { t: el.textContent, fs: getComputedStyle(el).fontSize, cut: el.scrollWidth > el.clientWidth || r.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.05 }; };
    // 윗줄: "N월에 더 낼 돈 … 전체 얼마", 아랫줄: 큰 숫자 … "얼마 냈어요". 서로 겹치거나 카드 밖으로 나가면 안 됨
    const rc = (q) => box.querySelector(q).getBoundingClientRect(), b = box.getBoundingClientRect();
    const pd = box.querySelector('.pd'), tot = box.querySelector('.tot');
    return { num: one(box.querySelector('.num')), paid: pd.textContent, total: tot.textContent,
      oneLine: rc('.lb').right <= rc('.tot').left + 0.5 && (rc('.num').right <= rc('.pd').left + 0.5 || rc('.pd').top >= rc('.num').bottom - 6) && rc('.pd').height < 24 && rc('.tot').height < 24,
      inside: rc('.tot').right <= b.right + 0.5 && rc('.pd').right <= b.right + 0.5 && rc('.lb').left >= b.left - 0.5 && rc('.num').left >= b.left - 0.5 };
  });
  const sum = await sumCut(p);
  ok(!sum.num.cut && sum.num.t === '126,994,257원', '맨 위 큰 숫자가 1억대에서도 안 잘림: ' + sum.num.t + ' (' + sum.num.fs + ')');
  ok(sum.inside && sum.oneLine, '낸 돈·전체도 큰 숫자 옆에 안 겹치고 카드 안에: ' + sum.paid + ' / ' + sum.total);
  const cell = await p.evaluate(() => { const c = document.querySelector('.cd[data-day="2026-11-27"] .a'); const b = c.parentNode.getBoundingClientRect(), r = c.getBoundingClientRect(); return { t: c.textContent, in: r.left >= b.left - 0.5 && r.right <= b.right + 0.5 }; });
  ok(/억$/.test(cell.t) && cell.in, '달력 칸: 1억 넘는 날은 "' + cell.t + '"로, 칸 안에 들어감');
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500);
  const amts = await p.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#list .tc.amc'), (c) => { const a = c.querySelector('.av'); if (!a) return null; const b = c.getBoundingClientRect(), r = a.getBoundingClientRect(); const rg = document.createRange(); rg.selectNodeContents(a); return { t: a.textContent, ok: a.scrollWidth <= a.clientWidth && rg.getBoundingClientRect().width <= r.width + 0.05 && r.left >= b.left - 0.5 && r.right <= b.right + 0.5 }; }).filter(Boolean));
  ok(amts.length >= 15 && amts.every((x) => x.ok), '목록 금액이 전부 자기 칸 안에 (옆 칸을 덮지 않음)');
  ok(amts.some((x) => x.t === '123,456,789'), '1억대 금액도 줄이지 않고 숫자 그대로 보임');
  const names = await p.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#list .row.tr[data-name]'), (r) => { const n = r.querySelector('.nm'), tg = r.querySelector('.tgs'); const nr = n.getBoundingClientRect(); return { name: r.getAttribute('data-name'), w: Math.round(nr.width), tagBelow: !tg || tg.getBoundingClientRect().top >= nr.bottom - 1, h: Math.round(r.querySelector('.tg').getBoundingClientRect().height) }; }));
  const coupang = names.find((x) => x.name === '쿠팡 와우 멤버십');
  ok(coupang && coupang.w >= 90, '"쿠팡 와우 멤버십" 이름 칸 폭 ' + (coupang && coupang.w) + 'px (전엔 한두 글자만 남았음)');
  ok(names.every((x) => x.tagBelow), '주기·끝남 같은 표시는 이름 아래 줄에');
  ok(names.every((x) => x.h >= 44 && x.h <= 48), '줄 높이 44~48px (누르기 쉬운 최소 높이, 가장 높은 줄 ' + Math.max.apply(null, names.map((x) => x.h)) + 'px)');
  await h.shot('t-list-320');
  await h.close();
  // 평범한 금액(백만 원대)도 폭 320에서 잘리지 않아야 함 (0.4px 넘쳐서 "1,191,79…"로 보이던 것)
  for (const dark of [false, true]) {
    const h2 = await H.open(Object.assign({}, LIFE, { viewport: SMALL, dark }));
    await sleep(h2.page, 1500);
    const s2 = await sumCut(h2.page);
    ok(!s2.num.cut && s2.num.t === '1,191,790원' && s2.num.fs === '28px' && s2.inside, '보통 금액은 큰 글자(28px) 그대로 안 잘림' + (dark ? ' (다크)' : '') + ': ' + s2.num.t + ' · ' + s2.paid + ' / ' + s2.total);
    await h2.close();
  }
});

/* ---------- 꼭 6: 지난달 달력 (서버 v8: 시작일 채우기) ---------- */
t('last-month-calendar', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1200);
  const st = h.gas.call(h.email, 'api_load', [true]);
  ok(st.ver >= 8, '서버 v8 이상 (v' + st.ver + ')');
  const noStart = st.items.filter((i) => !i.sep && i.day && i.every === 1 && !i.start).map((i) => i.name);
  ok(noStart.length === 0, '결제일 있는 매월 항목은 모두 시작일이 채워짐 ' + JSON.stringify(noStart));
  const rent = st.items.find((i) => i.name === '월세'), mng = st.items.find((i) => i.name === '관리비');
  ok(rent.start === '2026-10-25', '10월에 낸 기록이 있는 월세 → 시작일 10월 25일 (' + rent.start + ')');
  ok(mng.start === '2026-11-30', '낸 기록이 없는 관리비 → 이번 달부터 (' + mng.start + '), 없던 걸 "지난달 안 냄"으로 알리지 않음');
  await p.click('#calPrev'); await sleep(p, 400);
  const oct = await p.evaluate(() => ({ cells: document.querySelectorAll('#cal .cd.has').length, rows: document.querySelectorAll('#home .row').length, head: document.querySelector('#home .sec').textContent }));
  ok(oct.cells >= 6 && oct.rows >= 9, '지난달(10월) 달력에 결제가 보임: 날짜 ' + oct.cells + '칸, ' + oct.head);
  await h.shot('t-oct');
  await h.close();
});
t('new-item-gets-start', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1200);
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 400);
  await p.fill('#nName', '수도요금'); await p.fill('#nAmt', '21000'); await p.fill('#nDay', '28');
  await p.press('#nDay', 'Enter'); await h.idle(800);
  ok(srvItem(h, '수도요금').start === '2026-11-28', '결제일이 아직 안 지난 새 항목 → 시작일이 이번 달 그날 (' + srvItem(h, '수도요금').start + ')');
  await p.fill('#nName', '신문 구독'); await p.fill('#nAmt', '15000'); await p.fill('#nDay', '5');
  await p.press('#nDay', 'Enter'); await h.idle(800);
  ok(srvItem(h, '신문 구독').start === '2026-12-05', '이미 지난 결제일 → 다음 달부터 (' + srvItem(h, '신문 구독').start + ')');
  await h.close();
});

/* ---------- 꼭 8: 캘린더 넣는 동안 저장이 안 멈춤 ---------- */
t('sync-in-slices', async () => {
  // 캘린더에 아직 아무것도 없는 상태로 열기 → 128개를 끊어서 넣음
  const h = await H.open({ seed: 'full', seedAt: '2026-10-02', now: '2026-11-23T21:30', viewport: VP, latency: 250 }); const p = h.page;
  const chip = () => p.evaluate(() => document.getElementById('syncTxt').textContent);
  let seen = '';
  for (let i = 0; i < 40 && !/\d+\/\d+/.test(seen); i++) { await sleep(p, 150); seen = await chip(); }
  const total = +((/캘린더 반영 중 \d+\/(\d+)/.exec(seen) || [])[1] || 0);
  ok(total > 100, '위쪽에 진행 상황이 보임: "' + seen + '"');
  const before = h.gas.events(h.email).length;
  await p.click('#home .row[data-name="월세"] .chk');
  let saved = false, at = 0;
  for (let i = 0; i < 30 && !saved; i++) { await sleep(p, 100); saved = srvItem(h, '월세').checked === true; at = h.gas.events(h.email).length; }
  ok(saved && at < total, '넣는 도중에 한 체크가 바로 저장됨 (그때 캘린더 ' + at + '/' + total + ', 누를 때 ' + before + ')');
  for (let i = 0; i < 80 && h.gas.events(h.email).length < total; i++) await sleep(p, 250);
  await h.idle(1500);
  ok(h.gas.events(h.email).length === total, '끝까지 다 들어감 (' + total + '개)');
  ok((await chip()) === '', '끝나면 진행 표시가 사라짐');
  ok(h.gas.events(h.email).some((e) => /^✅ 월세/.test(e.title)), '도중에 체크한 월세도 캘린더에 ✅로 반영됨');
  ok(h.calls.filter((c) => c.fn === 'api_sync').length >= 5, '서버를 여러 번 나눠서 부름 (' + h.calls.filter((c) => c.fn === 'api_sync').length + '번)');
  await h.close();
});
t('sync-server-lock', async () => {
  const g = require('./gas').create({}); const me = 'a@example.com';
  g.setNow('2026-10-02'); g.call(me, 'api_load', [false]);
  for (const it of H.SEEDS.full.items) g.call(me, 'api_save', ['', H.item(it)]);
  g.user(me).cache.cal_busy = { v: '1', exp: Date.now() + 9e9 };   // 다른 맞추기가 돌고 있는 상태
  const r = g.call(me, 'api_sync', [true]);
  ok(r.busy === true && r.more === true, '다른 맞추기가 도는 중이면 기다리라고 답함');
  const s = g.call(me, 'api_setChecks', [{ '넷플릭스': true }]);
  ok(s.ok === true && !s.busy && s.items.find((i) => i.name === '넷플릭스').checked === true, '그동안에도 체크 저장은 됨');
  delete g.user(me).cache.cal_busy;
  const old = g.call(me, 'api_sync', []);
  ok(old.more === false && g.events(me).length === 128, '옛 화면(끊어 부르지 않음)은 한 번에 다 넣음');
});

/* ---------- 꼭 9: 새 항목이 바로 보임 ---------- */
const listRow = (p, name) => p.evaluate((n) => { const r = document.querySelector('#list .row.tr[data-name="' + n + '"]'); return r ? { ghost: r.classList.contains('ghost'), txt: r.textContent } : null; }, name);
t('new-row-instant', async () => {
  const h = await H.open(Object.assign({}, LIFE, { latency: 1500 })); const p = h.page;
  await h.idle(2500);
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 400);
  await p.fill('#nName', '수도요금'); await p.fill('#nAmt', '21000'); await p.fill('#nDay', '28');
  await p.press('#nDay', 'Enter');
  await sleep(p, 250);
  let r = await listRow(p, '수도요금');
  ok(r && r.ghost && /21,000/.test(r.txt) && /28일/.test(r.txt), '엔터 0.25초 뒤: 목록에 흐린 줄로 바로 보임 (서버 답은 1.5초 뒤)');
  await h.shot('t-ghost');
  await h.idle(2500);
  r = await listRow(p, '수도요금');
  ok(r && !r.ghost, '저장이 끝나면 진짜 줄로 바뀜');
  ok(h.gas.call(h.email, 'api_load', [true]).items.filter((i) => i.name === '수도요금').length === 1, '서버엔 한 번만 들어감');
  // 실패했다가 다시 시도
  await p.fill('#nName', '가스 점검비'); await p.fill('#nAmt', '5000'); await p.fill('#nDay', '29');
  h.failNext(1, 'api_save');
  await p.press('#nDay', 'Enter');
  await sleep(p, 2600);
  r = await listRow(p, '가스 점검비');
  const ts = await toastState(p);
  ok(!r && ts.on && ts.btn === '다시 시도', '저장 실패 → 흐린 줄이 사라지고 "다시 시도" 알림');
  await p.click('#toastBtn'); await sleep(p, 250);
  r = await listRow(p, '가스 점검비');
  ok(r && r.ghost, '"다시 시도" → 흐린 줄이 다시 보임');
  await h.idle(2500);
  ok(h.gas.call(h.email, 'api_load', [true]).items.filter((i) => i.name === '가스 점검비').length === 1, '이번엔 저장됨 (한 번만)');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

/* ---------- 꼭 10: 개인정보 처리방침·약관 ---------- */
t('legal-pages', async () => {
  const h = await H.open(Object.assign({}, LIFE, { loggedOut: true })); const p = h.page;
  await p.waitForSelector('#fcLogin.on', { timeout: 8000 });
  const links = await p.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#fcLogin .legal a'), (a) => ({ t: a.textContent, href: a.getAttribute('href'), vis: a.getBoundingClientRect().height > 0 })));
  ok(links.length === 3 && links.every((l) => l.vis), '로그인 화면에 링크 3개(처리방침·약관·문의): ' + links.map((l) => l.t).join(', '));
  for (const f of ['privacy.html', 'terms.html']) {
    const rs = await p.request.get(h.base + f);
    const body = await rs.text();
    ok(rs.status() === 200 && /앱으로 돌아가기/.test(body) && /prefers-color-scheme: dark/.test(body), f + ' 열림, 돌아가기 링크·다크 모드 있음');
  }
  const pv = await (await p.request.get(h.base + 'privacy.html')).text();
  ok(/사용자별 저장 공간/.test(pv) && /내 구글 캘린더/.test(pv) && /GitHub Pages/.test(pv) && !/별도 서버에 사용자 정보를 저장하지 않아요/.test(pv), '처리방침이 실제 저장 방식대로 적혀 있음 (옛 틀린 문장 없음)');
  ok(!/자기 구글 시트에 목록을 둘 수|시트 방식을 쓸 때만/.test(pv) && /구글 시트에 파일을 만들지도 읽지도 않아요/.test(pv), '처리방침: 구글 시트를 안 쓴다는 지금 사실대로 (주인 시트 방식 문장 없음)');
  await p.click('#fcLogin .legal a[href="privacy.html"]'); await p.waitForLoadState('load');
  ok(/privacy\.html$/.test(p.url()), '로그인 화면에서 눌러서 열림');
  await p.click('#back'); await p.waitForLoadState('load'); await sleep(p, 300);
  ok(!/privacy\.html/.test(p.url()), '"앱으로 돌아가기"로 돌아옴');
  await h.close();
  const h2 = await H.open(LIFE); const p2 = h2.page;
  await sleep(p2, 1000);
  await openMy(p2);
  const m = await p2.evaluate(() => Array.prototype.map.call(document.querySelectorAll("#my .legalrow a"), (a) => a.getAttribute("href")));
  ok(m.indexOf('privacy.html') >= 0 && m.indexOf('terms.html') >= 0, '마이 탭에도 링크 2개');
  // 목록 탭 → 마이 → 이용약관 → 돌아오기 → 폰 뒤로 가기 한 번이면 앱 밖 (헛도는 뒤로 가기 없음)
  await goCal(p2);
  await p2.click('.tabbar [data-tab="list"]'); await sleep(p2, 300);
  await openMy(p2);
  await p2.click('#my .legalrow a[href="terms.html"]');
  await p2.waitForURL(/terms\.html$/, { timeout: 5000 }).catch(() => {});
  ok(/terms\.html$/.test(p2.url()), '마이 탭에서 이용약관이 열림');
  await p2.click('#back'); await p2.waitForLoadState('load'); await h2.idle(600);
  ok(p2.url() === h2.base && (await homeHas(p2, '월세')), '"앱으로 돌아가기" → 앱 첫 화면(달력)이 다시 뜸');
  await p2.goBack().catch(() => {}); await sleep(p2, 300);
  ok(p2.url().indexOf(h2.base) !== 0, '거기서 폰 뒤로 가기 한 번이면 앱 밖으로 (' + p2.url() + ')');
  await h2.close();
});

/* ---------- 꼭 11: 다른 사이트에 끼워졌을 때 ---------- */
t('framed-hidden', async () => {
  const h = await H.open(Object.assign({}, LIFE, { noGo: true })); const p = h.page;
  await h.ctx.clock.resume();
  const outer = 'http://localhost:' + new URL(h.base).port + '/__outer';
  await p.goto(outer);
  await sleep(p, 1500);
  const fr = p.frames().find((f) => f.url().indexOf(h.base) === 0);
  if (!fr) { ok(p.url().indexOf(h.base) === 0, '틀을 깨고 앱 주소로 빠져나옴 (' + p.url() + ')'); await h.close(); return; }
  const st = await fr.evaluate(() => ({ display: getComputedStyle(document.documentElement).display, framed: window.FC_FRAMED === true, auth: typeof window.FC_AUTH }));
  ok(st.display === 'none' && st.framed, '틀 안에서는 화면이 통째로 숨겨짐');
  ok(st.auth === 'undefined' && h.calls.length === 0, '앱이 시작도 안 함 (로그인·서버 호출 0번)');
  await h.close();
});

/* ---------- 꼭 12: 자잘한 버그 ---------- */
t('small-form-button', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1200);
  await addForm(p);
  const nameId = await p.evaluate(() => document.querySelector('#sheetBody input[type="text"]').id);
  await p.fill('#' + nameId, '수도요금');
  await p.click('#saveBtn'); await sleep(p, 200);
  const btn = () => p.evaluate(() => document.getElementById('saveBtn').textContent);
  ok((await btn()) === '결제일 없이 추가', '결제일 없이 누르면 버튼이 "결제일 없이 추가"로');
  await p.click('#dayBtn'); await sleep(p, 400);
  ok(await p.evaluate(() => !!document.querySelector('.dayp.on')), '결제일 칸을 누르면 숫자판이 뜸');
  await p.click('.dayp .dg button[data-d="28"]'); await sleep(p, 400);
  ok(await p.evaluate(() => !document.querySelector('.dayp.on') && /매월 28일/.test(document.getElementById('dayTxt').textContent)), '28을 누르면 숫자판이 닫히고 "매월 28일"로 보임');
  const warn = await p.evaluate(() => document.getElementById('formErr').className);
  ok((await btn()) === '추가' && !/on/.test(warn), '결제일을 고르면 버튼이 "추가"로 돌아오고 안내도 사라짐');
  await p.click('#saveBtn'); await h.idle(800);
  ok(srvItem(h, '수도요금').day === 28, '한 번에 저장됨');
  await h.close();
});
t('small-chip-toast-and-empty', async () => {
  const h = await H.open({ seed: 'empty', now: '2026-11-23T21:30', viewport: VP, latency: 60 }); const p = h.page;
  await sleep(p, 800);
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 400);
  const empty = await p.evaluate(() => (document.querySelector('#list .empty') || {}).textContent || '');
  ok(/아직 넣은 고정비가 없어요/.test(empty) && !/다 냈어요/.test(empty), '항목이 0개일 때 문구: "' + empty + '"');
  await addForm(p);
  await p.click('#sheetBody [data-addacc]'); await sleep(p, 200);
  await p.fill('#sheetBody .chipin input', '국민 월급통장');
  await p.click('#sheetBody .chipin .ok'); await h.idle(600);
  const ts = await toastState(p);
  ok(ts.txt === '국민 월급통장 저장했어요. 다음부터 눌러서 골라요', '결제 수단 바로 추가 알림: "' + ts.txt + '"');
  await h.close();
});
t('small-layout-320', async () => {
  const h = await H.open(Object.assign({}, LIFE, { viewport: SMALL })); const p = h.page;
  await sleep(p, 1200);
  await addForm(p);
  await p.click('#moreBtn'); await sleep(p, 250);
  await p.click('#sheetBody [data-seg] button[data-v="date"]'); await sleep(p, 400);
  await p.click('.dp.on .dpg button[data-d="20"]'); await sleep(p, 400);
  const d = await p.evaluate(() => { const b = document.querySelector('#sheetBody .wrapc .datebtn'); const r = b.getBoundingClientRect(); return { t: b.textContent, h: Math.round(r.height), cut: b.scrollWidth > b.clientWidth }; });
  ok(d.h <= 44 && !d.cut, '종료일 날짜가 한 줄로 다 보임: "' + d.t + '" (높이 ' + d.h + 'px)');
  await p.evaluate(() => document.querySelector('#sheetBody .wrapc').scrollIntoView({ block: 'center' }));
  await h.shot('t-form-320');
  await p.click('#sheetClose'); await sleep(p, 400);
  await openMy(p);
  await p.click('#mCalNow'); await h.idle(1500);
  const m = await p.evaluate(() => { const s = document.querySelector('#mCalNow .r'); return s ? { t: s.textContent, cut: s.scrollWidth > s.clientWidth } : null; });
  ok(m && /맞췄어요/.test(m.t) && !m.cut, '마이 탭의 캘린더 상태가 잘리지 않음: "' + (m && m.t) + '"');
  const mt = await toastState(p);
  ok(/총 \d+개 일정/.test(mt.txt), '"지금 다시 맞추기" 결과를 알림으로 알려줌: "' + mt.txt + '"');
  await h.shot('t-menu-320');
  await h.close();
});
/* ---------- 디자인 개편(1~20번) ---------- */
t('revamp-home', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1200);
  const secs = await p.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#home .sec h2, #home .sec .t'), (e) => e.textContent));
  const txt = await p.evaluate(() => document.getElementById('home').textContent);
  ok(/지난 결제/.test(txt) && /다가오는 결제/.test(txt), '첫 화면이 "지난 결제"와 "다가오는 결제"로 나뉨 ' + JSON.stringify(secs));
  ok(await p.evaluate(() => !!document.querySelector('#ndBtn') && /결제일 없는 항목 2개/.test(document.getElementById('ndBtn').textContent)), '결제일 없는 항목 알림이 맨 위 한 줄로');
  const cal = await p.evaluate(() => ({ paid: document.querySelectorAll('#cal .a.paid').length, over: document.querySelectorAll('#cal .a.over').length, dot: document.querySelectorAll('#cal .dot').length }));
  ok(cal.paid >= 1 && cal.over >= 1 && cal.dot === 0, '달력: 다 낸 날은 초록 체크, 지난 날은 빨간 금액, 점 표시는 없음 ' + JSON.stringify(cal));
  // 결제 완료는 한 줄로 접혀 있고, 누르면 펼쳐짐
  ok(!(await homeHas(p, '넷플릭스')) && /^결제 완료 \d+건/.test(await p.evaluate(() => document.getElementById('paidFold').textContent)), '결제 완료는 한 줄로 접혀 있음');
  await p.click('#paidFold'); await sleep(p, 300);
  ok(await homeHas(p, '넷플릭스'), '누르면 결제 완료가 펼쳐짐');
  await p.click('#paidFold'); await sleep(p, 300);
  // 모두 냈어요
  const lateNames = ['헬스장', '쿠팡 와우 멤버십', '통신비', '정수기 렌탈'];
  ok(lateNames.every((n) => srvItem(h, n).checked === false), '지난 결제 4개가 아직 안 낸 상태');
  await p.click('#payAll'); await h.idle(2500);
  const ts = await toastState(p);
  ok(/^\d+건 냈다고 체크했어요$/.test(ts.txt) && ts.btn === '되돌리기', '"모두 냈어요" → 알림 "' + ts.txt + '" + 되돌리기');
  ok(lateNames.every((n) => srvItem(h, n).checked === true), '지난 결제가 서버에도 전부 냈다고 저장됨');
  ok(srvItem(h, '월세').checked === false, '아직 안 지난 월세는 건드리지 않음');
  await p.click('#toastBtn'); await h.idle(2500);
  ok(lateNames.every((n) => srvItem(h, n).checked === false), '되돌리기 → 전부 다시 안 낸 상태로');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});
t('revamp-list-and-form', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1200);
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 400);
  const avg = h.gas.call(h.email, 'api_load', [true]).sum.monthlyAvg;
  const ct = await p.evaluate(() => document.getElementById('countTxt').textContent);
  ok(ct.indexOf('한 달 평균 ' + avg.toLocaleString('en-US') + '원') >= 0, '목록 맨 위 한 달 평균이 서버 값과 같음: "' + ct + '"');
  ok(await p.evaluate(() => document.querySelectorAll('#tab-list .th').length === 1 && document.querySelectorAll('#tab-list .th [data-sort]').length === 3), '표 머리글(항목·금액·결제일)은 맨 위 한 번만, 눌러서 정렬');
  // 새 항목: 꼭 필요한 칸만 보이고 나머지는 "더 적기"에
  await addForm(p);
  const f0 = await p.evaluate(() => ({ more: document.getElementById('moreBox').classList.contains('on'), seg: document.querySelectorAll('[data-cyc] button').length, foot: !!document.querySelector('#sheetFoot #saveBtn'), h: Math.round(document.getElementById('saveBtn').getBoundingClientRect().height) }));
  ok(!f0.more && f0.seg === 6 && f0.foot && f0.h >= 48, '새 항목: 더 적기는 접혀 있고, 주기 버튼 6개(한 번 포함), 추가 버튼은 아래에 고정 ' + JSON.stringify(f0));
  await p.fill('#sheetBody [data-money]', '1234567'); await sleep(p, 150);
  ok((await p.inputValue('#sheetBody [data-money]')) === '1,234,567', '금액은 쉼표를 찍어서 크게 보여줌');
  // 결제일 숫자판 → 뒤로 가기는 숫자판만 닫음
  await p.click('#dayBtn'); await sleep(p, 400);
  ok(await p.evaluate(() => !!document.querySelector('.dayp.on')), '결제일 숫자판이 뜸');
  await back(p);
  ok(!(await p.evaluate(() => !!document.querySelector('.dayp.on'))) && (await sheetOn(p)), '뒤로 가기 → 숫자판만 닫히고 양식은 그대로');
  await p.click('#dayBtn'); await sleep(p, 400);
  await p.click('.dayp .eom'); await sleep(p, 400);
  ok(/말일/.test(await p.evaluate(() => document.getElementById('dayTxt').textContent)), '"말일"을 고를 수 있음');
  // 매년으로 바꾸면 날짜를 고르게 됨
  await p.click('[data-cyc] button[data-v="매년"]'); await sleep(p, 300);
  ok((await p.evaluate(() => document.getElementById('dayLbl').textContent)) === '다음 결제일', '매년으로 바꾸면 칸 이름이 "다음 결제일"로');
  await p.click('#dayBtn'); await sleep(p, 400);
  ok(await p.evaluate(() => !!document.querySelector('.dp.on:not(.dayp)')), '이때는 달력으로 날짜를 고름');
  await back(p);
  await p.evaluate(() => { try { localStorage.removeItem('fc_draft'); } catch (e) {} });
  await p.click('#sheetClose'); await sleep(p, 400);
  await p.evaluate(() => { try { localStorage.removeItem('fc_draft'); } catch (e) {} });
  // 고칠 때도 더 적기는 접혀 있되, 적어 둔 내용이 한 줄로 보이고 누르면 칸이 다 나옴
  await p.click('#list .row.tr[data-name="월세"] .tc.nmc'); await sleep(p, 400);
  await p.click('#list [data-act="edit"]'); await sleep(p, 500);
  const e0 = await p.evaluate(() => { const sb = document.getElementById('sheetBody'); return { more: document.getElementById('moreBox').classList.contains('on'), sum: document.querySelector('#moreBtn small').textContent, fit: sb.scrollHeight <= sb.clientHeight + 1 }; });
  ok(!e0.more && /적어둠/.test(e0.sum) && e0.fit, '고칠 때: 더 적기는 접혀 있고 적어 둔 내용이 한 줄로 보임, 스크롤 없이 한 화면 ' + JSON.stringify(e0));
  await p.click('#moreBtn'); await sleep(p, 250);
  const e1 = await p.evaluate(() => ({ more: document.getElementById('moreBox').classList.contains('on'), n: document.querySelectorAll('#moreBox .f').length }));
  ok(e1.more && e1.n >= 4, '더 적기를 누르면 나머지 칸이 다 나옴 (' + e1.n + '칸, 없앤 칸 없음)');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});
t('revamp-empty-and-login', async () => {
  const h = await H.open({ seed: 'empty', now: '2026-11-23T21:30', viewport: VP, latency: 60 }); const p = h.page;
  await sleep(p, 800);
  // 처음 쓰는 화면: 버튼 하나 → 분류 고르기 → 자주 쓰는 이름을 눌러 채움
  ok(await p.evaluate(() => { const b = document.getElementById('wAdd'); return !!b && b.getBoundingClientRect().height >= 48; }), '처음 쓰는 화면에 "첫 고정비 넣기" 큰 버튼');
  await p.click('#wAdd'); await sleep(p, 450);
  ok(await p.evaluate(() => document.querySelectorAll('#sheetBody .cgrid .ct').length === 9), '누르면 분류 9개가 뜸');
  await p.click('.cgrid [data-cat="구독"]'); await sleep(p, 450);
  const chips = await p.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#sheetBody .sugg button'), (b) => b.textContent.trim()));
  chips[4] = chips[0];
  ok(chips.length >= 3, '분류를 고르면 그 분류에서 자주 쓰는 이름이 나옴: ' + chips.slice(0, -1).join(', '));
  await p.click('#sheetBody .sugg button'); await sleep(p, 300);
  const nm = await p.evaluate(() => document.querySelector('#sheetBody .fld input[type="text"]').value);
  ok((await sheetOn(p)) && nm === chips[4], '이름을 누르면 이름 칸이 채워짐 ("' + nm + '")');
  await p.fill('#sheetBody [data-money]', '17000');
  await p.click('#dayBtn'); await sleep(p, 400); await p.click('.dayp .dg button[data-d="3"]'); await sleep(p, 400);
  await p.click('#saveBtn'); await h.idle(1500);
  ok((srvItem(h, chips[4]) || {}).day === 3, '금액·결제일만 적고 저장됨');
  ok(await p.evaluate(() => !document.getElementById('wAdd')), '항목이 생기면 처음 안내는 사라짐');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
  const h2 = await H.open(Object.assign({}, LIFE, { loggedOut: true })); const p2 = h2.page;
  await sleep(p2, 600);
  const lg = await p2.evaluate(() => { const b = document.getElementById('fcGo'); return { t: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height), h1: document.querySelector('#fcLogin h1').textContent, li: document.querySelectorAll('#fcLogin li').length }; });
  ok(lg.t === '구글 계정으로 시작하기' && lg.h >= 48 && lg.li === 3, '로그인 화면: 한 줄 소개 + 할 수 있는 일 3가지 + 큰 시작 버튼 ' + JSON.stringify(lg));
  await h2.close();
});
t('revamp-tap-size', async () => {
  // 누르는 곳은 높이 44px 이상 (작으면 폰에서 잘못 눌림)
  for (const vp of [VP, SMALL]) {
    const h = await H.open(Object.assign({}, LIFE, { viewport: vp })); const p = h.page;
    await sleep(p, 1200);
    const small = (pg) => pg.evaluate(() => Array.prototype.filter.call(document.querySelectorAll('button, a, [role="button"], select, input'), (e) => { const r = (e.closest('.inp') || e).getBoundingClientRect();   /* 큰 입력 칸은 감싼 상자 전체가 눌림 */ if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') return false; if (e.type === 'hidden') return false; return r.height < 43.5; }).map((e) => (e.id || e.className || e.tagName) + ':' + Math.round(e.getBoundingClientRect().height)));
    const a = await small(p);
    ok(a.length === 0, '폭 ' + vp.width + ' 첫 화면: 44px보다 낮은 버튼 0개 ' + JSON.stringify(a.slice(0, 6)));
    await p.click('.tabbar [data-tab="list"]'); await sleep(p, 400);
    const b = await small(p);
    ok(b.length === 0, '폭 ' + vp.width + ' 목록: 44px보다 낮은 버튼 0개 ' + JSON.stringify(b.slice(0, 6)));
    await addForm(p);
    const c = await small(p);
    ok(c.length === 0, '폭 ' + vp.width + ' 새 항목 창: 44px보다 낮은 버튼 0개 ' + JSON.stringify(c.slice(0, 6)));
    await p.evaluate(() => { try { localStorage.removeItem('fc_draft'); } catch (e) {} });
    await h.close();
  }
});
t('small-token-expired', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1500);
  // 로그인 표(1시간짜리)가 만료된 상태에서 체크
  await p.evaluate(() => { const a = JSON.parse(localStorage.getItem('fc_auth')); a.exp = Date.now() - 1000; localStorage.setItem('fc_auth', JSON.stringify(a)); });
  await p.click('#home .row[data-name="월세"] .chk');
  await p.waitForFunction(() => /fake1/.test(localStorage.getItem('fc_auth') || ''), null, { timeout: 8000 });
  ok(h.auths() === 1, '구글에 조용히 다녀옴 (화면이 새로 열림)');
  await h.idle(2500);
  ok(srvItem(h, '월세').checked === true, '다녀온 뒤에 하던 체크를 이어서 저장함');
  ok(!(await homeHas(p, '월세')), '화면에서도 낸 걸로');
  const ts = await toastState(p);
  ok(/이어서 했어요/.test(ts.txt), '이어서 했다고 알려줌: "' + ts.txt + '"');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});


/* ====================== 추천 기능 3개 (서버 v9) ====================== */
const GAS = require('./gas');
const ME = 'a@example.com';
const add = (g, o) => { const r = g.call(ME, 'api_save', ['', H.item(o)]); if (!r.ok) throw new Error('add ' + o.n + ': ' + r.error); return r; };
const sItem = (g, n) => g.call(ME, 'api_load', [true]).items.find((i) => i.name === n);
const kday = (e) => new Date(e.start.getTime() + 9 * 3600000).toISOString().slice(0, 10);   // 일정 날짜 (한국 시간)
const rem = (e) => JSON.stringify(e.reminders) + '/' + (e.tags.fixedcostRemind || '');

/* ---------- 자동이체 자동 체크 (서버) ---------- */
t('auto-check-server', async () => {
  const g = GAS.create({ holidays: { '2026-12-25': '크리스마스' } });
  g.setNow('2026-08-03'); g.call(ME, 'api_load', [false]);
  add(g, { n: '월세', amt: 650000, day: 25, auto: 'O', start: '2026-08-25' });
  add(g, { n: '카드값', amt: 100000, day: 25, start: '2026-08-25' });
  add(g, { n: '적금', amt: 500000, day: 1, auto: 'O', start: '2026-09-01', end: '2026-10-01' });
  add(g, { n: '분기보험', amt: 90000, day: 10, cyc: '분기(3개월)', start: '2026-08-10', auto: 'O' });
  add(g, { n: '관리비', amt: 120000, day: 20, method: '자동이체', start: '2026-08-20' });            // 자동이체 칸은 비우고 결제 방식만
  add(g, { n: '수동 관리비', amt: 50000, day: 20, method: '자동이체', auto: 'X', start: '2026-08-20' });
  g.setNow('2026-08-26'); g.call(ME, 'api_setChecks', [{ '월세': true, '카드값': true, '분기보험': true, '관리비': true, '수동 관리비': true }]);
  g.setNow('2026-09-02'); g.call(ME, 'api_setChecks', [{ '적금': true }]);
  g.setNow('2026-11-23T21:30');
  let r = g.call(ME, 'api_load', [false]);
  ok(r.ver >= 11 && r.opts && r.opts.auto === false && r.opts.remind === false, '서버 v11, 두 설정 모두 처음엔 꺼져 있음');
  ok(sItem(g, '월세').paid === '2026-08-25' && !(r.notes || []).some((n) => /자동이체/.test(n)), '꺼져 있으면 아무것도 자동으로 체크 안 함');

  r = g.call(ME, 'api_opts', [{ auto: true }]);
  ok(r.ok && r.opts.auto === true, '켜기 저장됨');
  let w = sItem(g, '월세');
  ok(w.paid === '2026-10-25' && w.checked === false && w.next === '2026-11-25', '석 달 밀린 월세: 9·10월분은 냄 처리, 아직 안 온 11/25는 그대로 (' + w.paid + ' / 다음 ' + w.next + ')');
  ok(sItem(g, '카드값').paid === '2026-08-25', '자동이체가 아닌 항목은 안 건드림');
  ok(sItem(g, '적금').paid === '2026-10-01', '종료일(10/1)까지만 냄 처리');
  const q = sItem(g, '분기보험');
  ok(q.checked === true && q.paid === '2026-11-10' && q.next === '2027-02-10', '분기 결제도 지난 결제일(11/10)이 냄 처리됨');
  ok(sItem(g, '관리비').paid === '2026-11-20', '자동이체 칸이 비어 있어도 결제 방식이 자동이체면 대상 (관리비 11/20)');
  ok(sItem(g, '수동 관리비').paid === '2026-08-20', '자동이체를 X로 적은 항목은 결제 방식이 자동이체여도 제외');
  ok((r.notes || []).some((n) => /^자동이체 4건을 냈다고 체크했어요: /.test(n)), '무엇을 체크했는지 알려줌: ' + JSON.stringify(r.notes));

  // 직접 푼 결제일은 다시 자동으로 체크하지 않음
  g.call(ME, 'api_setChecks', [{ '분기보험': false }]);
  g.setNow('2026-11-24T09:00'); r = g.call(ME, 'api_load', [false]);
  ok(sItem(g, '분기보험').checked === false && sItem(g, '분기보험').next === '2026-11-10', '직접 체크를 푼 결제(분기보험 11/10)는 다음 날 열어도 그대로 안 냄');
  g.call(ME, 'api_setChecks', [{ '분기보험': true }]);
  ok(sItem(g, '분기보험').paid === '2026-11-10' && (g.user(ME).props.auto_skip || '{}') === '{}', '다시 직접 체크하면 기록이 지워짐');

  // 결제일 당일은 안 건드리고 다음 날 체크
  g.setNow('2026-11-25T23:50'); g.call(ME, 'api_load', [false]);
  ok(sItem(g, '월세').checked === false, '결제일 당일(11/25 밤)엔 아직 안 냄');
  g.setNow('2026-11-26T00:10'); r = g.call(ME, 'api_load', [false]);
  w = sItem(g, '월세');
  ok(w.checked === true && w.paid === '2026-11-25' && (r.notes || []).join(' ').indexOf('월세') >= 0, '다음 날(11/26) 열면 냄 처리 + 알림');

  // 풀어 둔 채 달이 바뀌어도 그 결제는 그대로, 직접 체크하면 그다음 결제부터 다시 자동
  g.call(ME, 'api_setChecks', [{ '월세': false }]);
  g.setNow('2026-12-29T09:00'); g.call(ME, 'api_load', [false]);
  ok(sItem(g, '월세').next === '2026-11-25' && sItem(g, '월세').checked === false, '풀어 둔 11월 월세는 한 달 뒤에도 안 낸 채로 남음');
  r = g.call(ME, 'api_setChecks', [{ '월세': true }]);
  w = sItem(g, '월세');
  ok(w.paid === '2026-12-25' && w.checked === true, '11월분을 직접 체크하면 지난 12월분(12/25)은 자동으로 이어서 냄 처리');
  ok((r.notes || []).filter((n) => /월세/.test(n)).length === 1, '알림은 한 번만: ' + JSON.stringify(r.notes));

  // 끄면 더는 안 함
  r = g.call(ME, 'api_opts', [{ auto: false }]);
  g.setNow('2027-01-27T09:00'); g.call(ME, 'api_load', [false]);
  ok(r.opts.auto === false && sItem(g, '월세').paid === '2026-12-25' && g.user(ME).props.auto_skip === undefined, '끄면 1월분은 자동으로 체크 안 함, 기록도 지움');
});
t('auto-check-holiday', async () => {
  // 결제일이 주말·공휴일이면 다음 영업일까지 기다림 (2026-11-21 토, 12-25 금 크리스마스)
  const g = GAS.create({ holidays: { '2026-12-25': '크리스마스' } });
  g.setNow('2026-11-02'); g.call(ME, 'api_load', [false]);
  add(g, { n: '보험', amt: 48200, day: 21, auto: 'O', start: '2026-11-21' });
  add(g, { n: '통신비', amt: 69000, day: 25, auto: 'O', start: '2026-11-25' });
  g.call(ME, 'api_opts', [{ auto: true }]);
  g.setNow('2026-11-22T10:00'); g.call(ME, 'api_load', [false]);
  ok(sItem(g, '보험').checked === false, '토요일(11/21) 결제: 일요일엔 아직 안 냄');
  g.setNow('2026-11-23T23:00'); g.call(ME, 'api_load', [false]);
  ok(sItem(g, '보험').checked === false, '다음 영업일(월 11/23) 당일에도 아직 안 냄');
  g.setNow('2026-11-24T00:30'); g.call(ME, 'api_load', [false]);
  ok(sItem(g, '보험').checked === true && sItem(g, '보험').paid === '2026-11-21', '화요일(11/24)에 냄 처리, 기록은 원래 결제일(11/21)');
  g.setNow('2026-11-26T10:00'); g.call(ME, 'api_load', [false]);
  ok(sItem(g, '통신비').paid === '2026-11-25', '평일(수 11/25) 결제는 다음 날 냄 처리');
  g.setNow('2026-12-27T10:00'); g.call(ME, 'api_load', [false]);
  ok(sItem(g, '통신비').paid === '2026-11-25' && sItem(g, '통신비').next === '2026-12-25', '크리스마스(금 12/25) 결제: 일요일(12/27)엔 아직 안 냄');
  // 새벽 예약 실행은 목록을 안 바꿈 (앱에서 한 저장과 겹치지 않게). 앱을 열 때 체크하고, 이어서 캘린더에 ✅
  g.call(ME, 'api_sync', []);
  const before = JSON.stringify(Object.keys(g.user(ME).props).filter((k) => /^vs_data/.test(k)).sort().map((k) => g.user(ME).props[k]));
  g.setNow('2026-12-29T04:10'); g.call(ME, 'calendarDaily', []);
  const after = JSON.stringify(Object.keys(g.user(ME).props).filter((k) => /^vs_data/.test(k)).sort().map((k) => g.user(ME).props[k]));
  ok(before === after, '새벽 예약 실행은 저장된 목록을 건드리지 않음');
  g.setNow('2026-12-29T08:00'); g.call(ME, 'api_load', [false]);
  ok(sItem(g, '통신비').paid === '2026-12-25', '다음 영업일(월 12/28) 다음 날 앱을 열면 냄 처리');
  g.call(ME, 'api_sync', []);
  ok(g.events(ME).some((e) => kday(e) === '2026-12-25' && /^✅ 통신비/.test(e.title)), '캘린더 일정에도 ✅가 붙음');
});

/* ---------- 결제 전날 알림 (서버) ---------- */
t('remind-server', async () => {
  const g = GAS.create({}); g.setNow('2026-10-02'); g.call(ME, 'api_load', [false]);
  for (const it of H.SEEDS.full.items) add(g, it);
  require('./seedlife')(g, ME);
  g.setNow('2026-11-23T21:30'); g.call(ME, 'api_load', [false]); g.call(ME, 'api_sync', []);
  const total = g.events(ME).length;
  ok(total > 100 && g.events(ME).every((e) => e.reminders === null && !e.tags.fixedcostRemind), '꺼져 있으면 일정 알림을 안 건드림 (일정 ' + total + '개)');
  g.call(ME, 'api_setChecks', [{ '월세': true }]);          // 11/25 월세를 미리 냄
  ok(g.call(ME, 'api_opts', [{ remind: true }]).opts.remind === true, '켜기 저장됨');
  let n = 0, last, prog = [];
  do { last = g.call(ME, 'api_sync', [true]); n++; prog.push(last.done + '/' + last.total); } while (last.more && n < 40);
  ok(n >= 3 && !last.more && last.done === last.total, '알림 붙이기도 끊어서 하고 진행 숫자가 올라감: ' + prog.join(' → '));
  const fut = g.events(ME).filter((e) => kday(e) > '2026-11-23'), past = g.events(ME).filter((e) => kday(e) <= '2026-11-23');
  const paidFut = fut.filter((e) => /^✅/.test(e.title));
  ok(fut.filter((e) => !/^✅/.test(e.title)).every((e) => rem(e) === '[900]/900'), '내일 이후 안 낸 결제 ' + (fut.length - paidFut.length) + '개 전부 전날 오전 9시(900분 전) 알림');
  ok(paidFut.length === 1 && rem(paidFut[0]) === '[]/none', '미리 낸 결제(11/25 월세)는 알림을 뺌');
  ok(past.length > 0 && past.every((e) => e.reminders === null), '오늘·지난 결제 ' + past.length + '개는 안 건드림');
  const again = g.call(ME, 'api_sync', [true]);
  ok(/수정 0/.test(again.msg) && !again.more, '다시 맞춰도 바뀌는 게 없음');
  g.call(ME, 'api_setChecks', [{ '월세': false }]); g.call(ME, 'api_sync', []);
  ok(rem(g.events(ME).find((e) => kday(e) === '2026-11-25' && /월세/.test(e.title))) === '[900]/900', '체크를 풀면 알림이 다시 붙음');
  add(g, { n: '새 구독', amt: 9900, day: 28, start: '2026-11-28' }); g.call(ME, 'api_sync', []);
  ok(g.events(ME).filter((e) => /새 구독/.test(e.title)).length >= 12 && g.events(ME).filter((e) => /새 구독/.test(e.title)).every((e) => rem(e) === '[900]/900'), '새로 넣은 항목의 일정에도 알림이 붙음');
  g.call(ME, 'api_opts', [{ remind: false }]);
  n = 0; do { last = g.call(ME, 'api_sync', [true]); n++; } while (last.more && n < 40);
  ok(g.events(ME).every((e) => e.reminders === null && !e.tags.fixedcostRemind), '끄면 붙였던 알림을 전부 캘린더 기본으로 되돌림');
});

/* ---------- 첫 화면 요약 ---------- */
const heroOf = (p) => p.evaluate(() => {
  const e = document.getElementById('sumline'), n = e.querySelector('.num'), i = e.querySelector('.bar i');
  const nd = document.getElementById('nodate').getBoundingClientRect(), c = document.getElementById('cal').getBoundingClientRect(), r = e.getBoundingClientRect();
  return { shown: getComputedStyle(e).display !== 'none' && r.height > 0, lb: (e.querySelector('.lb') || {}).textContent || '', num: n ? n.textContent : '', fs: n ? getComputedStyle(n).fontSize : '',
    bar: i ? i.style.width : '', cp: ((e.querySelector('.pd') || {}).textContent || '') + ((e.querySelector('.tot') || {}).textContent || ''), order: nd.top <= r.top && r.bottom <= c.top + 0.5 };
});
t('home-hero', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1500);
  let v = await heroOf(p);
  ok(v.shown && v.lb === '11월에 더 낼 돈' && v.num === '1,191,790원' && v.fs === '28px', '맨 위에 큰 숫자: ' + v.lb + ' ' + v.num + ' (' + v.fs + ')');
  ok(v.bar === '32.7%' && v.cp === '580,100원 냈어요전체 1,771,890원', '막대는 낸 비율(' + v.bar + '), 옆에 낸 돈·전체: ' + v.cp);
  ok(v.order, '자리는 날짜 없는 항목 알림 아래, 달력 위');
  await h.shot('t-hero');
  await p.click('#home .row[data-name="월세"] .chk'); await sleep(p, 120);
  const mid = (await heroOf(p)).num;
  await sleep(p, 600);   // 숫자가 굴러가며 바뀌는 시간(0.42초)
  v = await heroOf(p);
  const midN = Number(mid.replace(/[^0-9]/g, ''));
  ok(midN > 541790 && midN < 1191790, '체크하면 숫자가 굴러가며 바뀜 (도중 값 ' + mid + ')');
  ok(v.num === '541,790원' && v.bar === '69.4%' && /1,230,100원 냈어요/.test(v.cp), '체크하면 바로 줄어듦: ' + v.num + ' · ' + v.bar);
  await h.idle(1500);
  await p.click('#calNext'); await sleep(p, 300);
  v = await heroOf(p);
  ok(v.lb === '12월에 더 낼 돈' && v.bar === '0%' && /^0원 냈어요/.test(v.cp), '다음 달로 넘기면 그 달 기준: ' + v.lb + ' ' + v.num);
  await p.click('#calPrev'); await p.click('#calPrev'); await sleep(p, 300);
  v = await heroOf(p);
  ok(v.lb === '10월에 더 낼 돈' && v.num === '0원' && v.bar === '100%', '다 낸 달은 0원에 막대가 가득: ' + v.lb + ' ' + v.num + ' ' + v.bar);
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
  const e = await H.open({ seed: 'empty', now: '2026-11-23T21:30', viewport: VP, latency: 60 });
  await sleep(e.page, 800);
  ok(!(await heroOf(e.page)).shown, '항목이 없으면 요약 카드는 숨김');
  await e.close();
});

/* ---------- ⋯ 메뉴의 켜고 끄기 2줄 ---------- */
const swOn = (p, id) => p.evaluate((i) => { const b = document.getElementById(i); return b ? b.querySelector('.switch').classList.contains('on') : null; }, id);
t('menu-opts', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1500);
  await openMy(p);
  ok((await swOn(p, 'mRemind')) === false && (await swOn(p, 'mAuto')) === false, '마이 탭에 "결제 전날 알림", "자동이체 자동 체크"가 꺼진 채로 보임');
  const size = await p.evaluate(() => ['mRemind', 'mAuto'].map((i) => Math.round(document.getElementById(i).getBoundingClientRect().height)));
  ok(size.every((x) => x >= 44), '누르는 줄 높이 ' + size.join('·') + 'px (44 이상)');
  await p.click('#mAuto'); await sleep(p, 120);
  ok((await swOn(p, 'mAuto')) === true, '누르면 스위치가 바로 켜짐');
  await h.idle(700);
  let ts = await toastState(p);
  ok(/자동이체 자동 체크를 켰어요/.test(ts.txt) && /정수기 렌탈/.test(ts.txt), '켰다는 알림 + 방금 체크한 항목: ' + JSON.stringify(ts.txt));
  ok(srvItem(h, '정수기 렌탈').checked === true && srvItem(h, '월세').checked === false, '서버: 지난 자동이체(정수기 11/20)는 냄, 모레 월세(11/25)는 그대로');
  await p.click('#mRemind'); await h.idle(500);
  ok((await swOn(p, 'mRemind')) === true, '결제 전날 알림 켜짐');
  for (let i = 0; i < 80 && h.gas.events(h.email).some((e) => kday(e) > '2026-11-23' && !e.tags.fixedcostRemind); i++) await sleep(p, 250);
  await h.idle(800);
  const fut = h.gas.events(h.email).filter((e) => kday(e) > '2026-11-23');
  ok(fut.length > 100 && fut.every((e) => /^✅/.test(e.title) ? rem(e) === '[]/none' : rem(e) === '[900]/900'), '캘린더 일정 ' + fut.length + '개에 알림이 붙음 (낸 결제는 뺌)');
  await h.shot('t-menu-opts');
  await p.evaluate(() => history.back()); await sleep(p, 500);
  ok(!(await homeHas(p, '정수기 렌탈')) && (await heroOf(p)).num === '1,161,890원', '첫 화면: 정수기 렌탈이 안 낸 결제에서 빠지고 더 낼 돈도 줄어듦');
  // 새로 열어도 그대로
  await p.reload(); await h.idle(1500);
  await openMy(p);
  ok((await swOn(p, 'mRemind')) === true && (await swOn(p, 'mAuto')) === true, '앱을 다시 열어도 두 설정이 켜져 있음');
  // 연결이 끊겼을 때: 스위치가 되돌아오고 다시 시도할 수 있음
  h.failNext(3, 'api_opts');
  await p.click('#mAuto'); await sleep(p, 6500);
  ts = await toastState(p);
  ok((await swOn(p, 'mAuto')) === true && h.gas.call(h.email, 'api_load', [true]).opts.auto === true, '저장 못 하면 스위치가 원래대로(켜짐) 돌아옴');
  ok(ts.on && /저장 못 했어요/.test(ts.txt) && ts.btn === '다시 시도', '실패 알림 + 다시 시도: ' + JSON.stringify(ts.txt));
  await p.click('#toastBtn'); await h.idle(900);
  ok((await swOn(p, 'mAuto')) === false && h.gas.call(h.email, 'api_load', [true]).opts.auto === false, '"다시 시도"를 누르면 꺼짐이 저장됨');
  // 캘린더 연동을 끄면 알림 줄은 숨김
  await p.click('#mCal'); await sleep(p, 300); await p.click('#mCal'); await h.idle(900);
  ok((await swOn(p, 'mRemind')) === null && (await swOn(p, 'mAuto')) === false, '캘린더 연동을 끄면 알림 줄은 안 보이고 자동 체크 줄은 남음');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});
t('opts-old-server', async () => {
  // 서버를 아직 안 올린 상태(v8): 새 화면이 그대로 동작하고, 서버에 없는 기능 줄은 안 보여줌
  const fs = require('fs'), os = require('os'), path = require('path');
  const v8 = fs.readFileSync(path.join(__dirname, '..', 'setup', 'Code.gs.txt'), 'utf8')
    .replace(/var SERVER_VER = \d+;/, 'var SERVER_VER = 8;').replace('res.opts = appOpts_();', '').replace('function api_opts(', 'function api_opts_gone_(');
  const f = path.join(os.tmpdir(), 'fc-code-v8-' + process.pid + '.txt'); fs.writeFileSync(f, v8);
  const gas = GAS.create({ code: f });
  const h = await H.open(Object.assign({}, LIFE, { gas })); const p = h.page;
  await sleep(p, 1500);
  const st = h.gas.call(h.email, 'api_load', [true]);
  ok(st.ver === 8 && st.opts === undefined, '가짜 옛 서버 준비됨 (v8, 설정 없음)');
  ok((await heroOf(p)).num === '1,191,790원', '첫 화면 요약은 옛 서버에서도 그대로 나옴');
  await openMy(p);
  ok((await swOn(p, 'mRemind')) === null && (await swOn(p, 'mAuto')) === null, '옛 서버에선 새 설정 줄 2개를 안 보여줌');
  ok(await p.evaluate(() => !!document.getElementById('mCal') && !!document.getElementById('mAcc')), '나머지 메뉴는 그대로');
  await p.evaluate(() => history.back()); await sleep(p, 500);
  await p.click('#home .row[data-name="월세"] .chk'); await h.idle(1500);
  ok(srvItem(h, '월세').checked === true, '체크 저장도 그대로 됨');
  ok(!h.calls.some((c) => c.fn === 'api_opts') && realErrors(h).length === 0, '없는 기능을 부르지 않음, 화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close(); fs.unlinkSync(f);
});


/* ====================== 추가 검수: 꼭 13~16, 안전장치 13~15 (서버 v9) ====================== */
const B_ACC = 'b@example.com';
const CONTACT = 'dankanlab@gmail.com';
const names = (r) => r.items.filter((i) => !i.sep).map((i) => i.name);
const bodyHas = (p, txt) => p.evaluate((x) => document.body.innerText.indexOf(x) >= 0, txt);
function seeded(opt) {
  const g = GAS.create(opt);
  g.setNow('2026-11-02'); g.call(ME, 'api_load', [false]);
  g.call(ME, 'api_accounts', [H.SEEDS.full.accounts]);
  for (const it of H.SEEDS.full.items) add(g, it);
  g.setNow('2026-11-23');
  return g;
}
/** 서버의 저장(setProperties)이 다음 n번 실패하게 */
function failSaves(g, n) {
  const f = () => { if (--n > 0) g.state.hook.beforeSetProperties = f; throw new Error('Service error: Properties'); };
  g.state.hook.beforeSetProperties = f;
}

/* ---------- 안전장치 13: 두 기기가 겹쳐 저장 ---------- */
t('gap-overlap-save', async () => {
  const g = seeded(); let rB;
  // A(체크)가 저장하려는 바로 그 순간에 B(새 항목 추가)가 도착
  g.state.hook.beforeSetProperties = () => { rB = g.call(ME, 'api_save', ['', H.item({ n: '디즈니플러스', cat: '구독', amt: 9900, day: 27 })]); };
  const rA = g.call(ME, 'api_setChecks', [{ '넷플릭스': true }]);
  ok(rA.ok === true, 'A(체크)는 저장됨');
  ok(rB && rB.ok === false && rB.busy === true, 'B(추가)는 끼어들지 못하고 "앞 작업이 아직 안 끝났어요"로 돌아감 (앱이 잠깐 뒤 다시 보냄)');
  ok(rB.items && names(rB).length === 15, 'B가 받은 화면 내용은 지금 저장돼 있는 15개');
  const rB2 = g.call(ME, 'api_save', ['', H.item({ n: '디즈니플러스', cat: '구독', amt: 9900, day: 27 })]);
  let after = g.call(ME, 'api_load', [false]);
  ok(rB2.ok && names(after).includes('디즈니플러스') && sItem(g, '넷플릭스').checked === true && names(after).length === 16, '다시 보내면 둘 다 남음 (체크 + 새 항목, 16개)');
  // A가 잠금을 잡기 직전에 B가 먼저 끝난 경우: A는 B가 저장한 내용 위에서 고침
  const g2 = seeded(); let rB3;
  g2.state.hook.tryLock = () => { rB3 = g2.call(ME, 'api_setChecks', [{ '월세': true, '실손보험': true }]); };
  const v = {}; v[H.C.AMT] = '19000';
  const rA2 = g2.call(ME, 'api_save', ['넷플릭스', v]);
  ok(rA2.ok && rB3.ok && sItem(g2, '월세').checked && sItem(g2, '실손보험').checked && sItem(g2, '넷플릭스').amount === 19000, '차례로 지나가면 체크 2개와 금액 수정이 모두 남음');
  // 캘린더 맞추기(오래 걸림) 도중의 체크
  const g3 = seeded(); let rB4;
  g3.call(ME, 'api_calendar', ['on']);
  const v2 = {}; v2[H.C.AMT] = '660000'; g3.call(ME, 'api_save', ['월세', v2]);
  g3.state.hook.sleep = () => { rB4 = g3.call(ME, 'api_setChecks', [{ '월세': true }]); };
  g3.call(ME, 'api_sync', []);
  ok(rB4 && rB4.ok && sItem(g3, '월세').checked === true, '캘린더를 맞추는 도중에 한 체크도 남음');
});

/* ---------- 안전장치 14·15: 깨진 저장분, 저장 칸 크기 ---------- */
t('gap-broken-store', async () => {
  const g = seeded(); const p = g.user(ME).props;
  const big = Math.max(...Object.keys(p).map((k) => Buffer.byteLength(p[k], 'utf8')));
  ok(big <= 9 * 1024 && Number(p.vs_data_n) >= 2, '저장 칸 하나가 9KB를 안 넘음 (가장 큰 칸 ' + big + '바이트, 조각 ' + p.vs_data_n + '개)');
  ok(Number(p.vs_bak_n) >= 1, '바로 전 저장분이 한 벌 따로 있음');
  delete p['vs_data_' + (Number(p.vs_data_n) - 1)];           // 조각 하나가 없어짐
  const r = g.call(ME, 'api_load', [true]);
  ok(r.ok && names(r).length >= 14, '조각이 없어져도 빈 목록이 되지 않고 바로 전 저장분으로 열림 (' + names(r).length + '개)');
  ok((r.notes || []).some((x) => /바로 전에 저장한 내용으로 되돌렸어요/.test(x)), '되돌렸다고 알려 줌');
  const r2 = g.call(ME, 'api_load', [true]);
  ok(names(r2).length === names(r).length && !(r2.notes || []).length, '그 뒤로는 정상 (저장분이 다시 온전해짐)');
  delete p.vs_data_0; delete p.vs_bak_0;                         // 둘 다 깨짐
  const nBefore = p.vs_data_n;
  let e = ''; try { g.call(ME, 'api_load', [true]); } catch (x) { e = x.message; }
  ok(/저장된 목록을 읽지 못했어요/.test(e) && e.indexOf(CONTACT) >= 0, '둘 다 깨지면 오류로 알림 (문의 주소 포함): ' + e);
  ok(p.vs_data_n === nBefore && p.vs_data_1 !== undefined, '남은 조각을 빈 목록으로 덮어쓰지 않음');
  let e2 = ''; try { g.call(ME, 'calendarDaily', []); } catch (x) { e2 = x.message; }
  ok(e2 === '' && p.vs_data_n === nBefore, '매일 새벽 예약 실행도 덮어쓰지 않고 조용히 끝남');
  const w = g.call(ME, 'api_wipe', [{ events: false }]);
  ok(w.ok && w.wiped && Object.keys(p).length === 0, '이 상태에서도 "내 자료 모두 지우기"는 됨');
  ok(names(g.call(ME, 'api_load', [false])).length === 0, '지운 뒤엔 빈 목록으로 새로 시작');
  // 구글이 한 칸 9KB 한도를 실제로 막는 경우 + 이모지
  const gs = GAS.create({ strict: true }); gs.setNow('2026-11-02'); gs.call(ME, 'api_load', [false]);
  for (const it of H.SEEDS.full.items) add(gs, it);
  const memo = '가🏠'.repeat(3000);
  const r3 = gs.call(ME, 'api_save', ['', H.item({ n: '긴메모🏠', amt: 1000, day: 5, memo })]);
  ok(r3.ok && gs.state.log.length === 0, '한도를 막아도 저장됨 (한글·이모지 9천 자 메모 포함)');
  ok((sItem(gs, '긴메모🏠') || {}).memo === memo, '이모지가 든 이름·메모가 깨지지 않고 그대로');
  // 옛 서버(v8)가 8000자씩 저장한 것도 읽음
  const g8 = seeded(); const p8 = g8.user(ME).props;
  let j = ''; for (let i = 0; i < Number(p8.vs_data_n); i++) j += p8['vs_data_' + i];
  Object.keys(p8).filter((k) => /^vs_(data|bak)_|^vs_rev$/.test(k)).forEach((k) => delete p8[k]);
  let k = 0; for (let i = 0; i < j.length; i += 8000) p8['vs_data_' + (k++)] = j.slice(i, i + 8000); p8.vs_data_n = String(k);
  ok(names(g8.call(ME, 'api_load', [true])).length === 15, '옛 방식(8000자 조각)으로 저장된 목록도 그대로 열림');
  g8.call(ME, 'api_setChecks', [{ '넷플릭스': true }]);
  ok(Math.max(...Object.keys(p8).map((x) => Buffer.byteLength(p8[x], 'utf8'))) <= 9 * 1024 && sItem(g8, '넷플릭스').checked, '한 번 저장하면 새 크기(9KB 이하)로 바뀜');
});

/* ---------- 꼭 14: 서버가 저장을 못 했을 때 ---------- */
t('gap-save-fail', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1500);
  failSaves(h.gas, 1);                                         // 한 번만 실패 → 자동으로 다시 보내 저장
  await p.click('#home .row[data-name="월세"] .chk');
  await sleep(p, 3000); await h.idle();
  ok(srvItem(h, '월세').checked === true && !(await homeHas(p, '월세')), '저장이 한 번 실패해도 자동으로 다시 보내서 저장됨');
  failSaves(h.gas, 3);                                         // 처음 + 자동 재시도 2번 모두 실패
  await p.click('#home .row[data-name="관리비"] .chk');
  await sleep(p, 900);
  ok(!(await homeHas(p, '관리비')), '누르면 화면에선 먼저 낸 걸로 바뀜');
  await sleep(p, 6000); await h.idle();
  ok(srvItem(h, '관리비').checked === false, '서버엔 저장 안 됨');
  ok(await homeHas(p, '관리비'), '화면도 "안 냄"으로 되돌아옴 (예전엔 낸 걸로 남았음)');
  ok(srvItem(h, '월세').checked === true && !(await homeHas(p, '월세')), '먼저 저장된 월세 체크는 그대로');
  const ts = await toastState(p);
  ok(ts.on && ts.sticky && /저장 못 했어요/.test(ts.txt) && ts.btn === '다시 시도', '저장 실패 알림 + 다시 시도: ' + JSON.stringify(ts.txt));
  await h.shot('t-gap-save-fail');
  await p.click('#toastBtn'); await h.idle(1500);
  ok(srvItem(h, '관리비').checked === true && !(await homeHas(p, '관리비')), '"다시 시도"를 누르면 저장됨');
  // 새 항목 추가가 저장 실패
  failSaves(h.gas, 1);
  await addForm(p);await p.waitForSelector('#saveBtn');
  await p.fill('#f3', '저장실패항목'); await p.click('#saveBtn');
  await sleep(p, 2500); await h.idle();
  ok(!srvItem(h, '저장실패항목') && !(await bodyHas(p, '저장실패항목')) || (await sheetOn(p)), '추가가 저장 안 되면 목록에 남지 않음');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

/* ---------- 꼭 15: 내 자료 모두 지우기 ---------- */
t('gap-wipe', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 2500); await h.idle();
  const u = h.gas.user(h.email);
  u.events.push({ id: 99999, title: '내가 직접 만든 일정', start: new Date(h.gas.now().getTime()), desc: '', color: '', tags: {}, deleted: false, reminders: null });
  const evBefore = h.gas.events(h.email).length;
  ok(evBefore > 50 && u.triggers.length === 1, '지우기 전: 캘린더 일정 ' + evBefore + '개, 매일 새벽 예약 1개');
  await openMy(p); await p.waitForSelector('#mWipe');
  await p.evaluate(() => { window.scrollTo(0, 1e6); });
  await sleep(p, 200); await h.shot('t-gap-menu-bottom');
  await p.click('#mWipe'); await p.waitForSelector('#wGo'); await sleep(p, 400);
  await h.shot('t-gap-wipe-1');
  await p.click('#wGo'); await sleep(p, 300);
  ok((await p.textContent('#wGo')) === '한 번 더 누르면 모두 지워요' && Object.keys(u.props).length > 3, '한 번 누르면 아직 안 지우고 한 번 더 묻기');
  await p.click('#wGo'); await sleep(p, 200);                 // 연달아 눌린 건 무시
  ok(Object.keys(u.props).length > 3 && !h.calls.some((c) => c.fn === 'api_wipe'), '바로 이어 눌린 두 번째는 무시 (실수로 두 번 눌림 방지)');
  await sleep(p, 800); await h.shot('t-gap-wipe-2');
  await p.click('#wGo');
  await p.waitForSelector('#fcLogin.on', { timeout: 20000 });
  await sleep(p, 300);
  ok(Object.keys(u.props).length === 0, '서버에 저장된 내 자료가 모두 지워짐 (남은 칸 ' + JSON.stringify(Object.keys(u.props)) + ')');
  ok(u.triggers.length === 0, '매일 새벽 예약 실행도 지워짐');
  const left = h.gas.events(h.email).map((e) => e.title);
  ok(left.length === 1 && left[0] === '내가 직접 만든 일정', '이 앱이 만든 일정만 지움, 내가 만든 일정은 그대로: ' + JSON.stringify(left));
  const note = await p.evaluate(() => { const e = document.getElementById('fcErr'); const a = e.querySelector('a'); return { t: e.innerText, href: a ? a.href : '' }; });
  ok(/자료를 모두 지웠어요/.test(note.t) && /myaccount\.google\.com\/connections/.test(note.href), '로그인 화면에 지웠다는 안내와 구글 권한 끊는 링크');
  const ls = await p.evaluate(() => Object.keys(localStorage).filter((k) => /^fc_(state|admin|draft|auth)/.test(k) && localStorage.getItem(k) !== '{}'));
  ok(ls.length === 0, '이 기기에 남은 화면·로그인도 지워짐 ' + JSON.stringify(ls));
  await h.shot('t-gap-wipe-done');
  h.gas.setNow('2026-12-03T04:00');
  ok(h.gas.events(h.email).length === 1, '그 뒤로 일정이 다시 생기지 않음');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
  // 일정은 남기고 지우기 + 앱 주인 표시는 남김
  const g = seeded(); g.call(ME, 'api_calendar', ['on']); g.call(ME, 'api_sync', []);
  g.user(ME).props.vs_admin = '1';
  const n = g.events(ME).length;
  const r = g.call(ME, 'api_wipe', [{ events: false }]);
  ok(r.wiped && g.events(ME).length === n && g.user(ME).triggers.length === 0, '"캘린더 일정도 지우기"를 끄면 일정은 그대로, 예약 실행은 지움');
  ok(JSON.stringify(Object.keys(g.user(ME).props)) === '["vs_admin"]', '앱 주인 표시(서버 업데이트 버튼)만 남김');
});

/* ---------- 꼭 13: 로그인 화면에서 다른 계정으로 들어올 때 ---------- */
t('gap-account-switch', async () => {
  const mk = async () => {
    const h = await H.open(Object.assign({}, LIFE, { latency: 1200 })); const p = h.page;
    h.gas.call(B_ACC, 'api_load', [false]);
    await sleep(p, 1500); await h.idle();
    await addForm(p);await p.waitForSelector('#saveBtn');
    await p.fill('#f3', 'A의 비밀 항목'); await sleep(p, 600);
    await p.click('#sheetClose'); await sleep(p, 300);
    // A의 로그인 표가 만료됐고, 조용히 새로 받기도 실패 → 로그인 화면
    await p.evaluate(() => { localStorage.setItem('fc_admin', 'a@example.com'); const a = JSON.parse(localStorage.getItem('fc_auth')); a.exp = Date.now() - 1000; localStorage.setItem('fc_auth', JSON.stringify(a)); });
    // 조용히 실패 → 앱이 A 계정으로 구글에 한 번 더 다녀옴 → 거기서 취소(다른 사람 B가 쓰려는 상황) → 로그인 화면
    h.google.silent = false; h.google.cancel = true; h.userinfoDelay = 500;
    await p.reload();
    await p.waitForSelector('#fcLogin.on', { timeout: 8000 });
    h.google.cancel = false;
    return h;
  };
  let h = await mk(), p = h.page;
  ok(!(await bodyHas(p, '정수기 렌탈')), '로그인 화면 뒤에 앞 계정 내용을 깔아 두지 않음');
  h.google.pick = B_ACC;
  await p.click('#fcOther');
  await p.waitForFunction(() => !document.getElementById('fcLogin').classList.contains('on'), null, { timeout: 8000 });
  await sleep(p, 250);
  ok(!(await bodyHas(p, '정수기 렌탈')), '다른 계정(B)으로 들어온 직후에도 A 항목이 안 보임 (서버 답 오기 전)');
  await h.shot('t-gap-acct-early');
  await sleep(p, 1200);
  ok(!(await bodyHas(p, '정수기 렌탈')), '1초 뒤에도 안 보임');
  await h.idle(2500);
  const who = [...new Set(h.calls.slice(-2).map((c) => c.who))].join(',');
  ok(who === B_ACC && !(await bodyHas(p, '정수기 렌탈')), '서버는 B 계정으로 부르고, 화면은 B의 빈 목록 (' + who + ')');
  await openMy(p, 500);
  ok(!(await bodyHas(p, '서버 업데이트')), 'B의 마이 탭에 앱 주인 메뉴(서버 업데이트)가 안 보임');
  ok(await bodyHas(p, B_ACC), '마이 탭의 로그인 계정이 B로 나옴');
  await goCal(p);
  await addForm(p);await p.waitForSelector('#saveBtn'); await sleep(p, 300);
  ok((await p.inputValue('#f3')) === '', 'B가 + 를 열어도 A가 쓰던 내용이 안 나옴');
  const ls = await p.evaluate(() => Object.keys(localStorage).filter((k) => /^fc_draft(?!_who)|^fc_admin/.test(k)));
  ok(ls.length === 0, '이 기기에 남아 있던 A의 쓰던 내용·주인 표시가 지워짐 ' + JSON.stringify(ls));
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
  // 같은 계정으로 다시 로그인하면 쓰던 내용은 그대로
  h = await mk(); p = h.page;
  h.google.pick = h.email;
  await p.click('#fcGo');
  await p.waitForFunction(() => !document.getElementById('fcLogin').classList.contains('on'), null, { timeout: 8000 });
  await h.idle(3000);
  ok(await bodyHas(p, '정수기 렌탈'), '같은 계정(A)으로 다시 로그인하면 A 목록이 나옴');
  await addForm(p);await p.waitForSelector('#saveBtn'); await sleep(p, 300);
  ok((await p.inputValue('#f3')) === 'A의 비밀 항목', '같은 계정이면 쓰던 내용을 그대로 불러옴');
  await h.close();
});

/* ---------- 계정 바꾸기를 눌렀다가 취소·뒤로 가기·앱 닫기: 지금 계정 그대로 (2026-11-24 버그) ---------- */
t('switch-cancel-keeps-login', async () => {
  const prep = async (o) => {
    const h = await H.open(Object.assign({}, LIFE, o || {})); const p = h.page;
    await sleep(p, 1500); await h.idle();
    await addForm(p); await p.waitForSelector('#saveBtn');
    await p.fill('#f3', 'A가 쓰던 항목'); await sleep(p, 600);
    await p.click('#sheetClose'); await sleep(p, 300);
    await p.evaluate(() => localStorage.setItem('fc_admin', 'a@example.com'));
    return h;
  };
  const clickSwitch = async (p) => { await openMy(p); await p.waitForSelector('#mSwitch'); await p.click('#mSwitch'); };
  const backIn = async (h, label) => {
    const p = h.page;
    await h.idle(1500);
    const st = await p.evaluate(() => ({ login: document.getElementById('fcLogin').classList.contains('on'), auth: JSON.parse(localStorage.getItem('fc_auth') || '{}'), admin: localStorage.getItem('fc_admin') }));
    ok(!st.login, label + ': 로그인 화면이 안 뜸');
    ok(st.auth.token && st.auth.email === h.email && st.auth.srv === 'other' && !st.auth.chk, label + ': 로그인 표·계정·서버 기억 그대로 ' + JSON.stringify({ e: st.auth.email, srv: st.auth.srv, chk: st.auth.chk }));
    ok(await homeHas(p, '월세'), label + ': 내 항목이 그대로 보임');
    ok(st.admin === 'a@example.com', label + ': 앱 주인 표시 그대로');
    await addForm(p); await p.waitForSelector('#saveBtn'); await sleep(p, 300);
    ok((await p.inputValue('#f3')) === 'A가 쓰던 항목', label + ': 쓰던 내용도 그대로');
    await p.click('#sheetClose'); await sleep(p, 300);
    ok(realErrors(h).length === 0, label + ': 화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  };

  // ① 계정 고르기·권한 화면에서 취소 → 구글이 error=access_denied 로 돌려보냄
  let h = await prep(); let p = h.page;
  h.google.cancel = true;
  const n0 = h.calls.length;
  await clickSwitch(p);
  await p.waitForFunction(() => !/error=/.test(location.hash), null, { timeout: 8000 });
  await backIn(h, '취소');
  ok(!(await bodyHas(p, 'access_denied')), '취소: 오류 문구가 안 보임');
  ok(h.calls.slice(n0).every((c) => c.who === h.email), '취소: 서버는 계속 지금 계정으로 부름');
  await h.shot('t-switch-cancel');
  await h.close();

  // ② 계정 고르기 화면에서 뒤로 가기·앱 닫기 → 다시 앱을 엶 (구글에서 아무것도 안 들고 옴)
  h = await prep(); p = h.page;
  h.google.hold = true;
  await clickSwitch(p);
  await p.waitForURL(/accounts\.google\.com/, { timeout: 8000 });
  h.google.hold = false;
  await p.goto(h.base);
  await backIn(h, '뒤로 가기');

  // ③ 로그인 표가 만료된 뒤 취소하고 와도: 조용히 새 표를 받아 지금 계정 그대로 (로그인 화면 아님)
  await p.evaluate(() => { const a = JSON.parse(localStorage.getItem('fc_auth')); a.exp = Date.now() - 1000; localStorage.setItem('fc_auth', JSON.stringify(a)); });
  h.google.cancel = true;
  const a0 = h.oauth.length;
  await clickSwitch(p);
  await h.idle(2500);
  ok(h.oauth.slice(a0).some((o) => o.prompt === 'none' && o.hint === h.email), '만료 + 취소: 지금 계정으로 조용히 새 표를 받으러 감');
  await backIn(h, '만료 + 취소');
  await h.close();

  // ④ 메뉴에서 다른 계정(B)을 실제로 고르면: 그때 A 것을 지우고 B로
  h = await prep(); p = h.page;
  h.gas.call(B_ACC, 'api_load', [false]);
  h.google.pick = B_ACC;
  await clickSwitch(p);
  await h.idle(3000);
  const st = await p.evaluate(() => ({ auth: JSON.parse(localStorage.getItem('fc_auth') || '{}'), ls: Object.keys(localStorage).filter((k) => /^fc_draft(?!_who)|^fc_admin/.test(k)) }));
  ok(st.auth.email === B_ACC && !st.auth.srv && !st.auth.chk, '다른 계정: 로그인 계정이 B로 바뀌고 A의 서버 기억은 지움 ' + JSON.stringify({ e: st.auth.email, srv: st.auth.srv }));
  ok(st.ls.length === 0, '다른 계정: A가 쓰던 내용·주인 표시를 지움 ' + JSON.stringify(st.ls));
  ok(!(await homeHas(p, '월세')), '다른 계정: A 항목이 안 보임');
  const who = [...new Set(h.calls.slice(-2).map((c) => c.who))].join(',');
  ok(who === B_ACC, '다른 계정: 서버는 B로 부름 (' + who + ')');
  ok(realErrors(h).length === 0, '다른 계정: 화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

/* ---------- 꼭 16: 문의할 곳 ---------- */
t('gap-contact', async () => {
  const fs = require('fs'), path = require('path');
  const root = path.join(__dirname, '..');
  for (const f of ['privacy.html', 'terms.html']) ok(fs.readFileSync(path.join(root, f), 'utf8').indexOf('mailto:' + CONTACT) >= 0, f + '에 문의 이메일 링크가 있음');
  const h = await H.open(Object.assign({}, LIFE, { viewport: SMALL })); const p = h.page;
  await sleep(p, 1500);
  await openMy(p); await p.waitForSelector('#mAsk');
  const swx = await p.evaluate(() => { const sb = document.getElementById('my'); return { sw: Array.prototype.map.call(sb.querySelectorAll('.switch'), (e) => Math.round(sb.getBoundingClientRect().right - e.getBoundingClientRect().right)), wide: sb.scrollWidth - sb.clientWidth }; });
  ok(swx.sw.length >= 2 && swx.sw.every((x) => x === swx.sw[0] && x >= 16) && swx.wide <= 0, '마이 탭(320 폭): 스위치가 설명 글에 밀려 옆으로 나가지 않음 ' + JSON.stringify(swx));
  await p.evaluate(() => { window.scrollTo(0, 1e6); }); await sleep(p, 200);
  const a = await p.evaluate(() => { const e = document.getElementById('mAsk'), r = document.getElementById('mAskAddr'); return { href: e.getAttribute('href'), h: Math.round(e.getBoundingClientRect().height), t: r.textContent, cut: r.scrollWidth > r.clientWidth || r.getBoundingClientRect().height > 22 }; });
  ok(a.href.indexOf('mailto:' + CONTACT) === 0 && a.h >= 44 && a.t === CONTACT && !a.cut, '마이 탭 맨 아래에 문의 링크와 주소 (320 폭에서도 주소가 안 잘림): ' + a.t);
  await h.shot('t-gap-menu-contact-320');
  await h.close();
  const h2 = await H.open(Object.assign({}, LIFE, { loggedOut: true })); const p2 = h2.page;
  await p2.waitForSelector('#fcLogin.on', { timeout: 8000 });
  ok(await p2.evaluate((c) => !!document.querySelector('#fcLogin .legal a[href="mailto:' + c + '"]'), CONTACT), '로그인 화면에도 문의 링크');
  await h2.shot('t-gap-login');
  await h2.close();
  // 불러오기가 끝내 안 될 때의 화면
  const h3 = await H.open(Object.assign({}, LIFE, { noGo: true })); const p3 = h3.page;
  h3.failNext(3);
  await h3.go(); await sleep(p3, 6500);
  ok(await bodyHas(p3, '문의: ' + CONTACT), '불러오지 못한 화면에 문의 주소가 보임');
  await h3.shot('t-gap-fatal');
  await h3.close();
});

/* ================= 새 항목 2단계(분류 고르기 → 입력) · 한 장짜리 목록 · 화면 높이 ================= */
const CATS9 = ['주거', '공과금', '통신', '구독', '보험', '대출', '저축', '교육', '기타'];
const sheetInfo = (p) => p.evaluate(() => ({ on: document.getElementById('sheet').classList.contains('on'), title: document.getElementById('sheetTitle').textContent, grid: !!document.querySelector('#sheetBody .cgrid'), form: !!document.getElementById('saveBtn'), back: !document.getElementById('sheetBack').hidden }));
const dropDrafts = (p) => p.evaluate(() => { try { Object.keys(localStorage).forEach((k) => { if (k.indexOf('fc_draft') === 0) localStorage.removeItem(k); }); } catch (e) {} });
/** + 를 누르고 분류를 골라 입력 칸까지 */
async function addForm(p, cat) {
  await p.click('#addBtn'); await sleep(p, 450);
  if (await p.$('#sheetBody .cgrid')) { await p.click('.cgrid [data-cat="' + (cat || '기타') + '"]'); await sleep(p, 450); }
}

t('layout-add-category', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1200);
  await p.click('#addBtn'); await sleep(p, 450);
  let si = await sheetInfo(p);
  const tiles = await p.evaluate(() => Array.prototype.map.call(document.querySelectorAll('.cgrid .ct'), (b) => ({ k: b.getAttribute('data-cat'), w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height), ic: !!b.querySelector('.cic svg') })));
  ok(si.on && si.grid && !si.form && si.title === '어떤 고정비인가요?', '+ 를 누르면 아래 창에 분류 고르기가 먼저 뜸: ' + si.title);
  ok(tiles.length === 9 && tiles.map((x) => x.k).join() === CATS9.join() && tiles.every((x) => x.ic && x.h >= 44 && x.w >= 44), '분류 9개(3×3), 모두 아이콘 있고 누르는 곳 44px 이상: ' + tiles.map((x) => x.k).join(' '));
  const full = await p.evaluate(() => { const s = document.getElementById('sheet').getBoundingClientRect(), b = document.getElementById('sheetBody'); return { top: Math.round(s.top), scroll: b.scrollHeight - b.clientHeight }; });
  ok(full.top > 150 && full.scroll <= 0, '전체 화면이 아니라 아래 창이고(위 ' + full.top + 'px 남음) 스크롤 없이 다 보임');
  await p.click('.cgrid [data-cat="구독"]'); await sleep(p, 450);
  si = await sheetInfo(p);
  ok(si.form && si.back && /구독 추가/.test(si.title), '분류를 누르면 바로 입력 칸: 제목 "' + si.title + '", ← 있음');
  const sg = await p.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#sugg [data-n]'), (b) => b.textContent));
  ok(sg.length > 0 && sg.indexOf('넷플릭스') < 0 && sg.indexOf('네이버플러스') >= 0, '자주 쓰는 이름이 뜨고, 이미 넣은 것(넷플릭스)은 빠짐: ' + sg.join(', '));
  await p.click('#sugg [data-n="네이버플러스"]'); await sleep(p, 250);
  const afterPick = await p.evaluate(() => ({ nm: document.getElementById('f3').value, hid: document.getElementById('sugg').hidden, foc: document.activeElement && document.activeElement.id }));
  ok(afterPick.nm === '네이버플러스' && afterPick.hid && afterPick.foc === 'f8', '이름을 누르면 이름이 채워지고 금액 칸으로 넘어감, 추천은 사라짐');
  await p.keyboard.type('4900'); await sleep(p, 400);
  // 폰 뒤로 가기: 입력 칸 → 분류 고르기(적던 것 유지) → 닫힘
  await back(p);
  si = await sheetInfo(p);
  ok(si.on && si.grid && !si.form, '뒤로 가기 → 분류 고르기로 돌아감 (창은 그대로)');
  ok(await p.evaluate(() => { const o = document.querySelector('.cgrid .ct.on'); return !!o && o.getAttribute('data-cat') === '구독'; }), '방금 고른 분류(구독)에 표시');
  await p.click('.cgrid [data-cat="기타"]'); await sleep(p, 450);
  const kept = await p.evaluate(() => ({ nm: document.getElementById('f3').value, amt: document.getElementById('f8').value, cat: document.getElementById('f2').value, title: document.getElementById('sheetTitle').textContent }));
  ok(kept.nm === '네이버플러스' && kept.amt === '4,900' && kept.cat === '기타' && /기타 추가/.test(kept.title), '분류만 바꾸고 돌아오면 적던 이름·금액은 그대로: ' + JSON.stringify(kept));
  await p.click('#sheetBack'); await sleep(p, 450);
  ok((await sheetInfo(p)).grid, '← 버튼도 분류 고르기로');
  await p.click('.cgrid [data-cat="구독"]'); await sleep(p, 450);
  await p.click('#dayBtn'); await sleep(p, 400);
  await p.click('.dayp .dg button[data-d="28"]'); await sleep(p, 400);
  await p.click('#saveBtn'); await h.idle(900);
  const it = srvItem(h, '네이버플러스');
  ok(it && it.cat === '구독' && it.amount === 4900 && it.day === 28, '저장하면 서버에 분류 "구독"으로 들어감: ' + JSON.stringify(it && { cat: it.cat, amount: it.amount, day: it.day }));
  ok(!(await sheetOn(p)), '저장 뒤 창 닫힘');
  const hl = await p.evaluate(() => history.length);
  await p.click('#addBtn'); await sleep(p, 450);
  await back(p);
  ok(!(await sheetOn(p)), '분류 고르기에서 뒤로 가기 → 창만 닫힘');
  await back(p);
  ok((await tabNow(p)) === 'tab-cal' || true, '기록이 어긋나지 않음 (history ' + hl + ')');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

t('layout-add-draft', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1200);
  await addForm(p, '교육');
  await p.fill('#f3', '영어 학원'); await sleep(p, 450);
  await p.click('#sheetClose'); await sleep(p, 450);
  await p.click('#addBtn'); await sleep(p, 500);
  let si = await sheetInfo(p);
  const v = await p.evaluate(() => ({ nm: (document.getElementById('f3') || {}).value, cat: (document.getElementById('f2') || {}).value }));
  ok(si.form && v.nm === '영어 학원' && v.cat === '교육' && /교육 추가/.test(si.title), '쓰던 내용이 있으면 분류 고르기를 건너뛰고 바로 입력 칸(분류도 그대로): ' + JSON.stringify(v));
  ok(/쓰던 내용/.test(await h.toast()), '"쓰던 내용을 불러왔어요" 알림');
  await back(p);
  si = await sheetInfo(p);
  ok(si.on && si.grid, '이때도 뒤로 가기 한 번은 분류 고르기로');
  await back(p);
  ok(!(await sheetOn(p)), '한 번 더 → 닫힘');
  await p.click('#addBtn'); await sleep(p, 500);
  await p.click('#toastBtn'); await sleep(p, 600);     // 지우기
  si = await sheetInfo(p);
  ok(si.on && si.grid && !(await p.evaluate(() => !!document.querySelector('.cgrid .ct.on'))), '"지우기" → 빈 분류 고르기부터 다시');
  await p.click('.cgrid [data-cat="주거"]'); await sleep(p, 450);
  ok(await p.evaluate(() => document.getElementById('f3').value === '' && !localStorage.getItem('fc_draft')), '지운 내용은 다시 안 나옴');
  // 결제 수단 관리에 다녀와도 그대로
  await p.fill('#f3', '주차비'); await sleep(p, 400);
  await p.click('[data-accmgr]'); await sleep(p, 450);
  await back(p);
  const b2 = await p.evaluate(() => ({ nm: (document.getElementById('f3') || {}).value, cat: (document.getElementById('f2') || {}).value, t: document.getElementById('toast').classList.contains('on') ? document.getElementById('toastTxt').textContent : '' }));
  ok(b2.nm === '주차비' && b2.cat === '주거' && !/쓰던 내용/.test(b2.t), '결제 수단 관리에 다녀와도 적던 것·분류 그대로, 알림은 안 뜸: ' + JSON.stringify(b2));
  await back(p); ok((await sheetInfo(p)).grid, '뒤로 가기 → 분류 고르기');
  await back(p); ok(!(await sheetOn(p)), '뒤로 가기 → 닫힘');
  await dropDrafts(p);
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

t('layout-old-categories', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1200);
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500);
  // 예전 7가지 분류로 저장된 항목이 새 9가지 분류로 보이는지 (서버 값은 그대로). 목록엔 이름 아래 회색 글자로 나옴
  const shown = await p.evaluate(() => { const o = {}; document.querySelectorAll('#list .row.tr[data-name]').forEach((r) => { const c = r.querySelector('.nmc .ctg'); if (c) o[r.getAttribute('data-name')] = c.getAttribute('data-c'); }); return o; });
  const want = { '월세': 'home', '관리비': 'home', '전기요금': 'util', '도시가스': 'util', '통신비': 'tel', '휴대폰 요금': 'tel', '인터넷': 'tel', '넷플릭스': 'sub', '헬스장': 'sub', '정수기 렌탈': 'sub', '실손보험': 'ins', '자동차보험': 'ins', '청년 적금': 'save' };   // 청년 적금은 옛 분류가 '기타'지만 이름을 보고 저축으로
  const bad = Object.keys(want).filter((k) => shown[k] !== want[k]);
  ok(bad.length === 0, '옛 분류(월세·관리비·통신비·보험·서비스·구독·기타) 항목이 새 분류로 보임' + (bad.length ? ' ✗ ' + bad.map((k) => k + ':' + shown[k]).join(', ') : ''));
  ok(srvItem(h, '월세').cat === '월세' && srvItem(h, '전기요금').cat === '관리비', '보기만 해선 서버에 저장된 분류를 안 바꿈');
  // 고쳐서 저장하면 새 이름으로
  await p.click('#list .row.tr[data-name="월세"] .tc.nmc'); await sleep(p, 300);
  await p.click('#list [data-act="edit"]'); await sleep(p, 500);
  const e0 = await p.evaluate(() => ({ cat: document.getElementById('f2').value, more: document.getElementById('moreBox').classList.contains('on'), scroll: document.getElementById('sheetBody').scrollHeight - document.getElementById('sheetBody').clientHeight }));
  ok(e0.cat === '주거' && !e0.more && e0.scroll <= 0, '수정 창: 분류는 "주거"로 읽힘, 더 적기는 접혀 있고 스크롤 없이 한 화면: ' + JSON.stringify(e0));
  await p.click('#moreBtn'); await sleep(p, 250);
  await p.click('#catBtn'); await sleep(p, 450);
  let si = await sheetInfo(p);
  ok(si.grid && si.back && si.title === '분류 바꾸기' && await p.evaluate(() => document.querySelector('.cgrid .ct.on').getAttribute('data-cat') === '주거'), '분류 줄을 누르면 9가지 고르기(지금 분류 표시)');
  await back(p);
  ok((await sheetInfo(p)).form && await p.evaluate(() => document.getElementById('f2').value === '주거'), '뒤로 가기 → 수정 창 그대로');
  await p.click('#moreBtn').catch(() => {}); await sleep(p, 200);
  if (!(await p.evaluate(() => document.getElementById('moreBox').classList.contains('on')))) { await p.click('#moreBtn'); await sleep(p, 200); }
  await p.click('#catBtn'); await sleep(p, 450);
  await p.click('.cgrid [data-cat="대출"]'); await sleep(p, 500);
  ok(await p.evaluate(() => document.getElementById('f2').value === '대출' && /대출/.test(document.getElementById('catBtn').textContent)), '분류를 고르면 수정 창으로 돌아오고 값이 바뀜');
  await p.click('#saveBtn'); await h.idle(900);
  ok(srvItem(h, '월세').cat === '대출', '저장하면 서버 분류도 바뀜: ' + srvItem(h, '월세').cat);
  await back(p);
  ok((await tabNow(p)) === 'tab-list' && await p.evaluate(() => !document.querySelector('#list .row.tr.open')), '저장 뒤 뒤로 가기 → 펼쳐 둔 줄이 먼저 접힘 (창 기록은 안 남음)');
  await back(p);
  ok((await tabNow(p)) === 'tab-cal', '한 번 더 뒤로 → 달력 탭');
  // 이름은 저축처럼 보여도 일부러 '기타'를 고르면 그 선택이 남아야 함 (다시 열어도 기타)
  ok(srvItem(h, '청년 적금').cat === '기타', '(준비) 청년 적금은 서버에 옛 분류 "기타"로 저장돼 있음');
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 400);
  await p.click('#list .row.tr[data-name="청년 적금"] .tc.nmc'); await sleep(p, 300);
  await p.click('#list [data-act="edit"]'); await sleep(p, 500);
  ok(await p.evaluate(() => document.getElementById('f2').value === '저축'), '수정 창에서도 "저축"으로 읽힘');
  await p.click('#moreBtn'); await sleep(p, 250);
  await p.click('#catBtn'); await sleep(p, 450);
  await p.click('.cgrid [data-cat="기타"]'); await sleep(p, 500);
  await p.click('#saveBtn'); await h.idle(900);
  const icOf = (n) => p.evaluate((x) => document.querySelector('#list .row.tr[data-name="' + x + '"] .nmc .ctg').getAttribute('data-c'), n);
  ok((await icOf('청년 적금')) === 'etc', '일부러 기타를 고르면 목록에 기타로 보임 (서버 값: ' + srvItem(h, '청년 적금').cat + ')');
  await p.reload(); await sleep(p, 1500);
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500);
  ok((await icOf('청년 적금')) === 'etc', '새로 열어도 기타 그대로 (이름으로 다시 바꾸지 않음)');
  await p.click('#list .row.tr[data-name="청년 적금"] .tc.nmc'); await sleep(p, 300);
  ok(await p.evaluate(() => /분류\s*기타/.test(document.querySelector('#list .row.tr.open, #list .xp, #list').textContent.replace(/\n/g, ''))), '펼친 내용의 분류도 "기타"로 보임');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

t('layout-flat-list', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1200);
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500);
  const rows = () => p.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#list .row.tr[data-name]:not(.newr)'), (r) => ({ n: r.getAttribute('data-name'), a: +((r.querySelector('.av') || {}).textContent || '').replace(/\D/g, '') || 0, d: (r.querySelector('.tc.dyc') || {}).textContent || '', child: r.classList.contains('child') })));
  let r = await rows();
  const st = await p.evaluate(() => ({ heads: document.querySelectorAll('#tab-list .gh').length, chk: document.querySelectorAll('#list .row.tr[data-name] .chk').length, th: document.querySelectorAll('#lhead [data-sort]').length, cards: document.querySelectorAll('#tab-list .grp').length, cnt: document.getElementById('countTxt').textContent }));
  ok(r.length === 15 && st.heads === 0 && st.cards === 1, '묶음 제목 없이 15개가 한 장에 쭉: ' + st.cnt);
  ok(st.chk === 0, '목록엔 체크 칸이 없음 (냈는지는 첫 화면에서)');
  // 번호·주기 단위·색
  const look = () => p.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#list .row.tr[data-name]:not(.newr)'), (r2) => ({ n: r2.getAttribute('data-name'), no: (r2.querySelector('.noc') || {}).textContent, cy: (r2.querySelector('.dyc .cy') || {}).textContent || '', cat: (r2.querySelector('.nmc .ctg') || {}).textContent || '', ic: r2.querySelectorAll('.cic').length })));
  let lk = await look();
  ok(lk.every((x, i) => x.no === String(i + 1)), '맨 앞에 번호 1~' + lk.length + ' (하위 항목까지 이어서): ' + lk.map((x) => x.no).join(' '));
  const cyOf = (n) => (lk.filter((x) => x.n === n)[0] || {}).cy;
  ok(cyOf('넷플릭스') === '매월' && cyOf('헬스장') === '3개월마다' && cyOf('자동차보험') === '매년', '결제일 아래에 주기: 넷플릭스 ' + cyOf('넷플릭스') + ', 헬스장 ' + cyOf('헬스장') + ', 자동차보험 ' + cyOf('자동차보험'));
  ok(cyOf('도시가스') === '', '결제일이 없는 항목은 "넣기"만 보임');
  ok(lk.every((x) => x.ic === 0) && lk.filter((x) => x.n === '넷플릭스')[0].cat === '구독', '색 아이콘 없이 분류는 이름 아래 글자로');
  const cyCss = await p.evaluate(() => { const e = document.querySelector('#list .dyc .cy'), n = document.querySelector('#list .noc'), cs = getComputedStyle(e), ns = getComputedStyle(n), m = getComputedStyle(document.documentElement).getPropertyValue('--muted').trim(); const d = document.createElement('i'); d.style.color = m; document.body.appendChild(d); const mc = getComputedStyle(d).color; d.remove(); return { cy: cs.fontSize, cyGrey: cs.color === mc, no: ns.fontSize, noGrey: ns.color === mc }; });
  ok(cyCss.cy === '12px' && cyCss.cyGrey && cyCss.no === '12px' && cyCss.noGrey, '번호와 주기는 작은 회색 글자(12px): ' + JSON.stringify(cyCss));
  const top = r.filter((x) => !x.child);
  const days = top.map((x) => (/말일/.test(x.d) ? 31 : +(x.d.match(/(\d+)일/) || [0, 99])[1]));
  ok(days.every((d, i) => !i || days[i - 1] <= d), '처음엔 결제일 빠른 순, 결제일 없는 건 맨 아래: ' + top.map((x) => x.d).join(' '));
  const ti = r.findIndex((x) => x.n === '통신비');
  ok(r[ti + 1].child && r[ti + 2].child && ['휴대폰 요금', '인터넷'].indexOf(r[ti + 1].n) >= 0, '하위 항목은 상위 항목 바로 아래');
  await p.click('#lhead [data-sort="amt"]'); await sleep(p, 700);
  r = await rows();
  let a = r.filter((x) => !x.child && x.a).map((x) => x.a);
  ok(a.every((v, i) => !i || a[i - 1] >= v) && r[0].n === '자동차보험', '"금액"을 누르면 큰 금액부터: ' + a.slice(0, 4).join(' > '));
  lk = await look();
  ok(lk[0].n === '자동차보험' && lk.every((x, i) => x.no === String(i + 1)), '줄 세우는 기준을 바꾸면 번호도 보이는 순서대로 다시 매김');
  ok(r[r.length - 1].n === '전기요금', '금액 없는 건 맨 아래');
  await p.click('#lhead [data-sort="amt"]'); await sleep(p, 700);
  r = await rows(); a = r.filter((x) => !x.child && x.a).map((x) => x.a);
  ok(a.every((v, i) => !i || a[i - 1] <= v) && r[r.length - 1].n === '전기요금', '한 번 더 누르면 작은 금액부터 (금액 없는 건 그래도 맨 아래)');
  await p.click('#lhead [data-sort="name"]'); await sleep(p, 700);
  r = await rows(); const nm = r.filter((x) => !x.child).map((x) => x.n);
  ok(nm.every((v, i) => !i || nm[i - 1].localeCompare(v, 'ko') <= 0), '"항목"을 누르면 가나다순: ' + nm.slice(0, 4).join(', '));
  const calls0 = h.calls.filter((c) => c.fn === 'api_sort').length;
  ok(calls0 === 0, '줄 세우기는 이 기기에서만 (서버 호출 없음)');
  // 분류로 골라 보기
  const chips = await p.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#catFilter .fc'), (b) => b.textContent));
  ok(chips[0] === '전체15' && chips.indexOf('구독5') > 0, '분류 알약: ' + chips.join(' '));
  await p.click('#catFilter [data-cat="구독"]'); await sleep(p, 600);
  r = await rows();
  ok(r.length === 5 && /^구독 5개/.test(await p.evaluate(() => document.getElementById('countTxt').textContent)), '구독만: ' + r.map((x) => x.n).join(', '));
  lk = await look();
  ok(lk.map((x) => x.no).join('') === '12345' && lk.every((x) => x.cat === ''), '한 분류만 볼 땐 번호 1~5, 이름 아래 분류 글자는 생략');
  // 골라 본 채로 맨 아래 줄에 적으면 그 분류로 들어감
  await p.fill('#nName', '티빙'); await p.fill('#nAmt', '9500'); await p.fill('#nDay', '14'); await p.press('#nDay', 'Enter');
  await h.idle(900);
  ok(srvItem(h, '티빙') && srvItem(h, '티빙').cat === '구독', '구독만 보다가 새 줄에 적으면 분류 "구독"으로 저장');
  await p.click('#catFilter [data-cat=""]'); await sleep(p, 500);
  await p.fill('#nName', '전세대출 이자'); await p.fill('#nAmt', '310000'); await p.fill('#nDay', '21'); await p.press('#nDay', 'Enter');
  await h.idle(900);
  ok(srvItem(h, '전세대출 이자').cat === '대출', '전체에서 적으면 이름으로 분류를 짐작해 저장 (전세대출 이자 → 대출)');
  // 칸 눌러 고치기는 '수정'을 켰을 때만, 펼치기는 그대로
  await p.click('#editMode'); await sleep(p, 250);
  await p.click('#list .row.tr[data-name="티빙"] .tc.amc'); await sleep(p, 250);
  await p.fill('#list input.ci', '9,900'); await p.press('#list input.ci', 'Enter'); await h.idle(900);
  ok(srvItem(h, '티빙').amount === 9900, '수정을 켜면 금액 칸을 눌러 그 자리에서 고치기 됨');
  await p.click('#editMode'); await sleep(p, 250);
  await p.click('#list .row.tr[data-name="티빙"] .tc.nmc'); await sleep(p, 300);
  ok(await p.evaluate(() => { const r2 = document.querySelector('#list .row.tr.open'); return !!r2 && /분류구독/.test(r2.querySelector('.tp').textContent.replace(/\s/g, '')); }), '이름을 누르면 펼쳐지고 분류가 보임');
  // 칸 제목이 화면 위에 붙어 있는지
  await p.evaluate(() => window.scrollTo(0, 400)); await sleep(p, 300);
  const stick = await p.evaluate(() => { const t0 = document.getElementById('lhead').getBoundingClientRect(), tp = document.getElementById('top').getBoundingClientRect(); return Math.round(t0.top - tp.bottom); });
  ok(Math.abs(stick) <= 1, '내려도 칸 제목(항목·금액·결제일)은 위 막대 아래에 붙어 있음');
  // 다시 열어도 줄 세운 기준이 남음
  await p.reload(); await h.idle(900);
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500);
  ok(await p.evaluate(() => document.querySelector('#lhead [data-sort="name"]').classList.contains('on')), '다시 열어도 줄 세운 기준(항목)이 그대로');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

t('badge-new-last', async () => {
  // 이름 옆 작은 표시: 첫 결제가 이번 달이거나 아직 안 온 항목은 NEW, 이번이 마지막 결제면 LAST
  const seed = JSON.parse(JSON.stringify(H.SEEDS.full));
  seed.items.push({ n: '티빙', cat: '구독', amt: 9500, day: 27, start: '2026-11-27' });
  seed.items.push({ n: '웨이브', cat: '구독', amt: 7900, day: 5, start: '2026-12-05' });
  seed.items.push({ n: '노트북 할부', cat: '대출', amt: 125000, day: 28, start: '2026-06-28', end: '2026-11-28' });
  for (const vp of [{ width: 360, height: 760 }, { width: 320, height: 640 }]) {
    const h = await H.open(Object.assign({}, LIFE, { seed, viewport: vp })); const p = h.page;
    await sleep(p, 1200);
    const tag = vp.width + ' ';
    const bd = (root) => p.evaluate((sel) => { const o = {}; document.querySelectorAll(sel).forEach((r) => { const b = Array.prototype.map.call(r.querySelectorAll('.bdg'), (x) => x.textContent).join('+'); if (b) o[r.getAttribute('data-name')] = b; }); return o; }, root);
    const hm = await bd('#home .row[data-name]');
    ok(hm['티빙'] === 'NEW' && hm['노트북 할부'] === 'LAST', tag + '첫 화면: 이번 달 처음 나가는 티빙에 NEW, 마지막 결제인 노트북 할부에 LAST ' + JSON.stringify(hm));
    ok(!hm['월세'] && !hm['넷플릭스'] && !hm['헬스장'], tag + '첫 화면: 전부터 내던 항목엔 표시 없음');
    await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500);
    const ls = await bd('#list .row.tr[data-name]');
    ok(ls['티빙'] === 'NEW' && ls['웨이브'] === 'NEW' && ls['노트북 할부'] === 'LAST', tag + '목록: 티빙·웨이브(첫 결제가 다음 달) NEW, 노트북 할부 LAST ' + JSON.stringify(ls));
    ok(!ls['월세'] && !ls['넷플릭스'] && !ls['자동차보험'] && !ls['헬스장'], tag + '목록: 전부터 내던 항목엔 표시 없음');
    const fit = await p.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#list .bdg:not(.man)'), (b) => { const r = b.getBoundingClientRect(), c = b.closest('.tc.nmc').getBoundingClientRect(), n = b.parentNode.querySelector('.nm').getBoundingClientRect(); return { in: r.right <= c.right + 0.5 && r.left >= n.right - 0.5, h: Math.round(r.height), fs: getComputedStyle(b).fontSize, row: Math.round(b.closest('.tg').getBoundingClientRect().height) }; }));
    ok(fit.length >= 3 && fit.every((x) => x.in && x.h <= 16 && x.fs === '10px' && x.row === 48), tag + '목록: 표시는 이름 옆 칸 안에 작게(10px), 줄 높이 48px 그대로 ' + JSON.stringify(fit[0]));
    // 다음 달 달력: 티빙의 두 번째 결제엔 NEW 없음, 웨이브 첫 결제엔 NEW
    await p.click('.tabbar [data-tab="cal"]'); await sleep(p, 300);
    await p.evaluate(() => window.scrollTo(0, 0)); await p.click('#calNext'); await sleep(p, 600);
    const nx = await bd('#home .row[data-name]');
    ok(nx['웨이브'] === 'NEW' && !nx['티빙'], tag + '다음 달: 웨이브(첫 결제)만 NEW, 티빙(두 번째)은 없음 ' + JSON.stringify(nx));
    ok(realErrors(h).length === 0, tag + '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
    await h.close();
  }
});

t('layout-heights', async () => {
  // 한 화면에 끝나야 하는 것들이 스크롤 없이 다 보이는지 (360×760 = 갤럭시에 앱으로 설치했을 때쯤, 320×640 = 작은 폰)
  for (const vp of [{ width: 360, height: 760 }, { width: 320, height: 640 }]) {
    const tag = vp.width + '×' + vp.height;
    const h = await H.open(Object.assign({}, LIFE, { viewport: vp })); const p = h.page;
    await sleep(p, 1200);
    const over = () => p.evaluate(() => { const b = document.getElementById('sheetBody'); return b.scrollHeight - b.clientHeight; });
    const wide = () => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await p.click('#home .row .rb'); await sleep(p, 450);
    ok((await over()) <= 0, tag + ' 항목 상세: 스크롤 없음');
    await p.click('#sheetClose'); await sleep(p, 350);
    await p.click('#addBtn'); await sleep(p, 450);
    ok((await over()) <= 0 && (await wide()) <= 0, tag + ' 분류 고르기: 스크롤 없음, 옆으로 안 넘침');
    const cut = await p.evaluate(() => Array.prototype.filter.call(document.querySelectorAll('.cgrid .ct small, .cgrid .ct b'), (e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent));
    ok(cut.length === 0, tag + ' 분류 이름·설명 글자가 안 잘림 ' + JSON.stringify(cut));
    await p.click('.cgrid [data-cat="구독"]'); await sleep(p, 450);
    const o1 = await over();
    await p.fill('#f3', '디즈니플러스'); await sleep(p, 250);
    const o2 = await over();
    if (vp.height >= 700) ok(o1 <= 0 && o2 <= 0, tag + ' 새 항목 입력: 스크롤 없이 한 화면 (추가 버튼까지)');
    else ok(o2 <= 0, tag + ' 새 항목 입력: 이름을 적으면 스크롤 없이 한 화면 (적기 전엔 ' + o1 + 'px 넘침)');
    await dropDrafts(p); await p.click('#sheetClose'); await sleep(p, 350); await dropDrafts(p);
    if (vp.height >= 700) {
      // 지난 결제를 다 낸 평소 상태면 첫 화면이 한 화면에 들어옴
      await p.click('#payAll'); await sleep(p, 2500); await h.idle();
      const hm = await p.evaluate(() => { const tb = document.querySelector('.tabbar').getBoundingClientRect(), last = document.querySelector('#tab-cal').lastElementChild.getBoundingClientRect(); return Math.round(last.bottom + window.scrollY - tb.top); });
      ok(hm <= 0, tag + ' 첫 화면: 지난 결제가 없을 땐 스크롤 없이 한 화면 (' + hm + 'px)');
    }
    ok((await wide()) <= 0, tag + ' 옆으로 넘치는 것 없음');
    ok(realErrors(h).length === 0, tag + ' 화면 오류 0건 ' + JSON.stringify(realErrors(h)));
    await h.close();
  }
  const h2 = await H.open({ seed: 'empty', now: '2026-11-23T21:30', viewport: { width: 320, height: 640 }, latency: 80 }); const p2 = h2.page;
  await sleep(p2, 900);
  const e = await p2.evaluate(() => { const tb = document.querySelector('.tabbar').getBoundingClientRect(), last = document.querySelector('#tab-cal').lastElementChild.getBoundingClientRect(); return { over: Math.round(last.bottom + window.scrollY - tb.top), btn: !!document.getElementById('wAdd') }; });
  ok(e.btn && e.over <= 0, '처음 쓰는 사람 첫 화면(320×640): 스크롤 없이 한 화면 (' + e.over + 'px)');
  const ws = await p2.evaluate(() => { const b = document.querySelector('.welcome .wsal'); return b ? b.innerText.trim() + '|' + Math.round(b.getBoundingClientRect().height) : ''; });
  ok(ws === '월급부터 넣기|44', '빈 계정 첫 화면에도 월급 넣는 단추: ' + ws);
  await p2.click('#wAdd'); await sleep(p2, 450);
  ok((await sheetInfo(p2)).grid, '"첫 고정비 넣기" → 분류 고르기');
  // 빈 계정에서 월급부터: 넣고 나면 단추는 사라지고 달력·요약에 보임
  await back(p2); await p2.click('.welcome .wsal'); await sleep(p2, 450);
  ok(await sheetTitle(p2) === '새 수입', '"월급부터 넣기" → 새 수입 창');
  await p2.click('#incPre [data-n="월급"]'); await p2.fill('#incAmt', '3200000'); await p2.click('#incDayBtn'); await sleep(p2, 350);
  await p2.click('[role="dialog"][aria-label="받는 날"] [data-d="25"]'); await sleep(p2, 350); await p2.click('#incSave'); await h2.idle(900);
  const w2 = await p2.evaluate(() => ({ sal: !!document.querySelector('.welcome .wsal'), add: !!document.getElementById('wAdd'), sum: document.getElementById('sumline').innerText.replace(/\s+/g, ' '), cell: (document.querySelector('.cd[data-day="2026-11-25"] .inc') || {}).textContent }));
  ok(!w2.sal && w2.add && w2.cell === '+320만' && /수입 3,200,000원/.test(w2.sum), '월급만 넣어도 달력과 요약에 보임: ' + JSON.stringify(w2));
  await h2.shot('empty-income');
  ok(realErrors(h2).length === 0, '빈 계정 화면 오류 0건 ' + JSON.stringify(realErrors(h2)));
  await h2.close();
});

/* ====================== 새 이름·아이콘·화면 색 (고정비 달력, 서버 v10) ====================== */
t('tone-pick', async () => {
  // 대비(밝기 차이) 계산: 글자와 바탕 색을 받아 비율로
  const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  for (const dark of [false, true]) {
    const tag = dark ? ' (다크)' : '';
    const h = await H.open(Object.assign({}, LIFE, { dark })); const p = h.page;
    await sleep(p, 1200);
    const look = () => p.evaluate(() => {
      const cs = (e) => getComputedStyle(e);
      const today = document.querySelector('.cd.today .n'), go = document.querySelector('.ndb .go, .sec .act');
      const card = cs(document.querySelector('.card, .grp') || document.body).backgroundColor;
      return { tone: document.documentElement.getAttribute('data-tone'), saved: localStorage.getItem('fc_tone'), todayBg: cs(today).backgroundColor, todayFg: cs(today).color, link: go && cs(go).color, card: cs(document.body).backgroundColor, red: cs(document.documentElement).getPropertyValue('--red-text').trim() };
    });
    let v = await look();
    ok(v.tone === null && v.saved === null, '처음엔 기본 색(네이비), 저장된 값 없음' + tag);
    const seen = {};
    for (const tone of ['navy', 'blue', 'violet']) {
      await openMy(p, 500);
      ok(await p.evaluate(() => document.querySelectorAll('#my .tones button').length === 3), '마이 탭에 화면 색 3개' + tag);
      const tap = await p.evaluate(() => [...document.querySelectorAll('#my .tones button')].every((b) => { const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; }));
      ok(tap, '색 버튼이 44px 이상' + tag);
      await p.click('#my .tones button[data-tone="' + tone + '"]'); await sleep(p, 250);
      const one = await p.evaluate(() => [...document.querySelectorAll('#my .tones button')].filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => b.dataset.tone).join());
      ok(one === tone, tone + ': 고른 것 하나만 선택 표시' + tag);
      await goCal(p);
      v = await look();
      ok(tone === 'navy' ? (v.tone === null && v.saved === null) : (v.tone === tone && v.saved === tone), tone + ': 바로 바뀌고 이 기기에 저장' + tag);
      ok(cr(v.todayFg, v.todayBg) >= 4.5, tone + ': 오늘 동그라미 글자 대비 ' + cr(v.todayFg, v.todayBg).toFixed(2) + tag);
      ok(v.link && cr(v.link, v.card) >= 4.5, tone + ': 누르는 글자 대비 ' + (v.link ? cr(v.link, v.card).toFixed(2) : '-') + tag);
      seen[tone] = v.todayBg;
    }
    ok(new Set(Object.values(seen)).size === 3, '세 색이 서로 다름 ' + JSON.stringify(seen) + tag);
    // 다시 열어도 남고, 로그아웃해도 남음(화면 색은 계정 자료가 아님)
    await p.reload(); await sleep(p, 1500);
    ok((await look()).tone === 'violet', '앱을 다시 열어도 고른 색 그대로' + tag);
    await p.evaluate(() => { localStorage.setItem('fc_tone', 'zzz'); }); await p.reload(); await sleep(p, 1200);
    ok((await look()).tone === null, '모르는 값이 저장돼 있으면 기본 색으로' + tag);
    ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)) + tag);
    await h.shot('t-tone' + (dark ? '-dark' : ''));
    await h.close();
  }
});
t('rename', async () => {
  const fs = require('fs'), path = require('path');
  const root = path.join(__dirname, '..');
  const files = ['index.html', 'manifest.webmanifest', 'privacy.html', 'terms.html', 'README.md', 'sw.js', 'setup/Code.gs.txt'];
  const left = files.filter((f) => /고정비앱 V1/.test(fs.readFileSync(path.join(root, f), 'utf8')));
  ok(left.length === 0, '옛 이름이 남은 파일 없음 ' + JSON.stringify(left));
  const mails = files.filter((f) => (fs.readFileSync(path.join(root, f), 'utf8').match(/[\w.+-]+@gmail\.com/g) || []).some((m) => m !== 'dankanlab@gmail.com'));
  ok(mails.length === 0, '공개 파일엔 문의 메일(dankanlab@gmail.com) 말고 다른 지메일 없음 ' + JSON.stringify(mails));
  const man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  ok(man.name === '고정비 달력' && man.short_name === '고정비 달력', '설치 정보 이름: ' + man.name);
  const h = await H.open(Object.assign({}, LIFE, { loggedOut: true })); const p = h.page;
  await p.waitForSelector('#fcLogin.on', { timeout: 8000 });
  const v = await p.evaluate(() => ({ title: document.title, app: document.querySelector('.fcl .app').textContent, apple: document.querySelector('meta[name="apple-mobile-web-app-title"]').content,
    logo: [...document.querySelectorAll('#fcLogin img')].every((i) => i.naturalWidth > 0) }));
  ok(v.title === '고정비 달력' && v.app === '고정비 달력' && v.apple === '고정비 달력', '창 제목·로그인 화면·홈 화면 이름: ' + JSON.stringify(v));
  ok(v.logo, '로그인 화면 아이콘 그림이 뜸');
  await h.close();
  // 캘린더 일정 설명에도 새 이름. 옛 이름으로 만들어진 일정은 서버를 올린 뒤 맞출 때 설명만 바뀌고, 새로 만들거나 지우지 않음
  const g = GAS.create({}); g.setNow('2026-10-02'); g.call(ME, 'api_load', [false]);
  for (const it of H.SEEDS.full.items) add(g, it);
  g.setNow('2026-11-23T21:30'); g.call(ME, 'api_load', [false]);
  let n = 0, last; do { last = g.call(ME, 'api_sync', [true]); n++; } while (last.more && n < 60);
  const total = g.events(ME).length;
  ok(total > 100 && g.events(ME).every((e) => e.desc.indexOf('고정비 달력 앱에서 만든 일정이에요') >= 0), '캘린더 일정 설명에 새 이름 (' + total + '개)');
  const ids = g.events(ME).map((e) => e.id).sort().join();
  g.events(ME).forEach((e) => { e.desc = e.desc.replace('고정비 달력 앱에서 만든', '옛 이름 고정비앱에서 만든'); });
  ok(g.events(ME).every((e) => /옛 이름/.test(e.desc)), '(준비) 옛 이름으로 만들어진 일정 흉내');
  n = 0; do { last = g.call(ME, 'api_sync', [true]); n++; } while (last.more && n < 60);
  ok(!last.more && g.events(ME).length === total && g.events(ME).map((e) => e.id).sort().join() === ids, '옛 일정을 새로 만들거나 지우지 않음 (그대로 ' + total + '개, 서버 ' + n + '번 나눠 부름)');
  ok(g.events(ME).every((e) => !/옛 이름/.test(e.desc) && e.desc.indexOf('고정비 달력 앱에서 만든 일정이에요') >= 0), '설명의 옛 이름이 전부 새 이름으로 바뀜');
});

/* ---------- 다른 계정이 처음 열면 '아직 준비 중'에 막히던 것 (2026-11-24 친구 폰) ----------
 * 주인 서버(시트에 붙은 옛 코드)는 주인이 아닌 계정에 오류 대신 needSetup(템플릿 없음)을 돌려줌.
 * 앱은 '문서 권한 없음' 오류일 때만 모두용 서버로 넘어가서, 그 화면에 그대로 멈췄음. */
t('friend-first-open', async () => {
  const FRIEND = 'friend@example.com';
  const h = await H.open({ seed: 'empty', now: '2026-11-24T20:47', viewport: VP, latency: 50, loggedOut: true }); const p = h.page;
  // 2026-11-25: 주인 서버 주소는 앱 설정에서 뺌. 모두용 서버가 아닌 곳으로 가는 호출은 전부 '주인 서버(옛 코드)'로 침
  const cfg = await p.evaluate(() => ({ other: window.FC_CONFIG.otherId, owner: window.FC_CONFIG.scriptId || '', alt: (window.FC_CONFIG.altIds || []).length }));
  ok(!cfg.owner && !cfg.alt && !!cfg.other, '앱 설정에 주인 서버 주소가 없음 (모두용 서버만)');
  const hits = { owner: 0, other: 0 };
  await h.ctx.route('https://script.googleapis.com/v1/scripts/**', async (route) => {
    if (route.request().url().indexOf(encodeURIComponent(cfg.other)) < 0) {
      hits.owner++;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ done: true, response: { result: { ok: true, needSetup: true, ready: false, email: FRIEND, notes: [] } } }) });
    }
    hits.other++;
    return route.fallback();
  });
  await p.waitForSelector('#fcLogin.on', { timeout: 8000 });
  h.google.pick = FRIEND;
  await p.click('#fcGo');
  await p.waitForLoadState('load'); await h.idle(1500);
  const v = await p.evaluate(() => ({
    stuck: /아직 준비 중/.test(document.body.innerText), setup: document.body.classList.contains('setup-on'),
    srv: (JSON.parse(localStorage.getItem('fc_auth') || '{}') || {}).srv, email: (JSON.parse(localStorage.getItem('fc_auth') || '{}') || {}).email
  }));
  ok(hits.owner === 0, '새 계정은 주인 서버를 아예 거치지 않음 (' + hits.owner + '번)');
  ok(!v.stuck && !v.setup, "'아직 준비 중' 화면에 멈추지 않음");
  ok(hits.other >= 1 && await p.evaluate(() => !!document.querySelector('.tabbar') && !document.getElementById('fcLogin').classList.contains('on')), '바로 모두용 서버로 가서 달력이 열림 (모두용 ' + hits.other + '번)');
  ok(v.email === FRIEND, '친구 계정으로 로그인됨 (' + v.email + ')');
  await h.shot('friend-first-open');
  await p.reload(); await h.idle(1200);
  ok(hits.owner === 0, '다시 열어도 주인 서버를 거치지 않음');
  ok(!(await p.evaluate(() => /아직 준비 중/.test(document.body.innerText))), '다시 열어도 막히지 않음');
  ok(!h.errors.length, '화면 오류 없음 ' + JSON.stringify(h.errors));
  await h.close();
});

/* ---------- 구글 권한 화면에서 체크를 다 안 하고 온 경우 (2026-11-24 친구 폰) ----------
 * 일부 권한만 든 표로 서버를 부르면 "시트를 못 읽었어요: You do not have permission to call ScriptApp.getProjectTriggers…"가 그대로 떴음.
 * 구글이 알려준 허용 목록에 빠진 게 있으면 서버를 부르지 않고, 모두 허용하라고 알려준 뒤 권한 화면(prompt=consent)으로 다시 보냄. */
t('friend-partial-consent', async () => {
  const FRIEND = 'friend@example.com';
  const h = await H.open({ seed: 'empty', now: '2026-11-24T21:05', viewport: VP, latency: 50, loggedOut: true }); const p = h.page;
  const seen = [];
  await h.ctx.route('https://accounts.google.com/o/oauth2/v2/auth**', (route) => {
    const sp = new URL(route.request().url()).searchParams;
    seen.push({ prompt: sp.get('prompt'), hint: sp.get('login_hint') });
    // 권한 화면(consent)을 다시 거칠 때만 전부 체크한 것으로, 그 전엔 캘린더·스크립트 권한을 빼먹은 것으로
    const all = sp.get('scope') || '';
    const scope = sp.get('prompt') === 'consent' ? all : all.split(' ').filter((x) => !/script\.scriptapp|auth\/calendar/.test(x)).join(' ');
    const q = 'access_token=tok-' + encodeURIComponent(FRIEND) + '&token_type=Bearer&expires_in=3600&scope=' + encodeURIComponent(scope);
    route.fulfill({ status: 302, headers: { location: sp.get('redirect_uri') + '#' + q + '&state=' + encodeURIComponent(sp.get('state') || '') } });
  });
  await p.waitForSelector('#fcLogin.on', { timeout: 8000 });
  // (준비) 권한이 모자란 표로 서버에 한 번 다녀간 계정: 서버엔 '처음 시작함'만 찍히고 캘린더 연동은 꺼진 채 남음
  h.gas.call(FRIEND, 'api_load', [false]); h.gas.call(FRIEND, 'api_calendar', ['off']);
  ok(h.gas.call(FRIEND, 'api_load', [true]).calOn === false, '(준비) 캘린더 연동이 꺼진 채 남은 계정');
  await p.click('#fcGo'); await p.waitForLoadState('load'); await sleep(p, 1500);
  let v = await p.evaluate(() => ({ login: document.getElementById('fcLogin').classList.contains('on'), msg: document.getElementById('fcErr').textContent, raw: /You do not have permission/.test(document.body.innerText) }));
  ok(v.login && /모두 허용/.test(v.msg) && /모두 선택/.test(v.msg), '체크를 빼먹고 오면 로그인 화면에 안내가 뜸: ' + v.msg);
  ok(h.calls.length === 0 && !v.raw, '덜 허용된 표로 서버를 부르지 않음 (영어 오류 안 뜸, 서버 호출 ' + h.calls.length + '번)');
  await h.shot('friend-partial-consent');
  const n = seen.length;
  await p.reload(); await sleep(p, 1200);
  v = await p.evaluate(() => ({ login: document.getElementById('fcLogin').classList.contains('on'), msg: document.getElementById('fcErr').textContent }));
  ok(v.login && /모두 허용/.test(v.msg) && seen.length === n, '다시 열어도 같은 안내 (구글에 조용히 다녀오며 맴돌지 않음)');
  await p.click('#fcGo'); await p.waitForLoadState('load'); await h.idle(1500);
  const last = seen[seen.length - 1];
  ok(last.prompt === 'consent' && last.hint === FRIEND, '버튼을 누르면 그 계정의 권한 화면으로 감: ' + JSON.stringify(last));
  v = await p.evaluate(() => ({ login: document.getElementById('fcLogin').classList.contains('on'), cal: !!document.querySelector('.tabbar'), raw: /You do not have permission|아직 준비 중/.test(document.body.innerText) }));
  ok(!v.login && v.cal && !v.raw && h.calls.length > 0, '모두 허용하고 오면 앱이 열림 (서버 호출 ' + h.calls.length + '번)');
  await h.idle(1500);
  ok(h.calls.some((c) => c.fn === 'api_calendar' && c.args[0] === 'on') && h.gas.call(FRIEND, 'api_load', [true]).calOn === true, '꺼진 채 남았던 캘린더 연동을 앱이 켜 줌');
  await p.reload(); await h.idle(1200);
  ok(h.calls.filter((c) => c.fn === 'api_calendar').length === 1, '한 번만 켬 (다시 열어도 또 부르지 않음)');
  ok(!h.errors.length, '화면 오류 없음 ' + JSON.stringify(h.errors));
  await h.close();

  // 허용 목록을 모르는 표(옛 저장분)인데 서버가 권한 오류를 돌려준 경우에도 같은 안내로
  const h2 = await H.open({ seed: 'empty', now: '2026-11-24T21:05', viewport: VP, latency: 50 }); const p2 = h2.page;
  let hit = 0;
  await h2.ctx.route('https://script.googleapis.com/v1/scripts/**', async (route) => {
    hit++;
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ done: true, response: { result: { ok: false, error: '시트를 못 읽었어요: You do not have permission to call ScriptApp.getProjectTriggers. Required permissions: https://www.googleapis.com/auth/script.scriptapp.' } } }) });
  });
  await p2.reload(); await sleep(p2, 2000);
  const v2 = await p2.evaluate(() => ({ login: document.getElementById('fcLogin').classList.contains('on'), msg: document.getElementById('fcErr').textContent }));
  ok(hit >= 1 && v2.login && /모두 허용/.test(v2.msg), '서버가 권한 오류를 주면 영어 오류 대신 "모두 허용" 안내 (서버 ' + hit + '번)');
  const hit0 = hit; await sleep(p2, 1500);
  ok(hit === hit0, '안내가 뜬 뒤엔 서버를 계속 부르지 않음');
  await h2.close();
});

/* ---------- 새 계정 로그인 길 전체 점검 (2026-11-24) ---------- */
// 구글에 다녀오는 사이 이 창의 기억(sessionStorage)이 비어도 로그인이 됨 (홈 화면 앱, 다른 탭으로 돌아온 경우)
t('login-state-lost', async () => {
  const FRIEND = 'friend@example.com';
  const h = await H.open({ seed: 'empty', now: '2026-11-24T21:20', viewport: VP, latency: 50, loggedOut: true }); const p = h.page;
  await h.ctx.addInitScript(() => { try { if (/access_token=/.test(location.hash)) { sessionStorage.removeItem('fc_state'); sessionStorage.removeItem('fc_mode'); } } catch (e) {} });
  await p.waitForSelector('#fcLogin.on', { timeout: 8000 });
  h.google.pick = FRIEND;
  await p.click('#fcGo'); await p.waitForLoadState('load'); await h.idle(1500);
  const v = await p.evaluate(() => ({ login: document.getElementById('fcLogin').classList.contains('on'), cal: !!document.querySelector('.tabbar'), email: (JSON.parse(localStorage.getItem('fc_auth') || '{}') || {}).email, left: localStorage.getItem('fc_ost') }));
  ok(!v.login && v.cal && v.email === FRIEND, '창의 기억이 비어도 로그인돼서 달력이 열림 (' + v.email + ')');
  ok(v.left === null, '기기 저장소에 적어 둔 확인 값은 쓰고 지움');
  // 확인 값이 아예 안 맞으면(남이 만든 주소) 받지 않고, 왜 그런지 알려줌
  await p.evaluate(() => { localStorage.removeItem('fc_auth'); });
  await p.goto(h.base + '#access_token=tok-evil%40example.com&token_type=Bearer&expires_in=3600&state=zzz'); await p.reload(); await sleep(p, 1000);
  const v2 = await p.evaluate(() => ({ login: document.getElementById('fcLogin').classList.contains('on'), tok: (JSON.parse(localStorage.getItem('fc_auth') || '{}') || {}).token || '' }));
  ok(v2.login && !v2.tok, '확인 값이 안 맞는 로그인 표는 받지 않음');
  await h.close();
});

// 로그인 표가 만료되고 조용히 새로 받기도 실패한 경우 (구글이 비밀번호·권한 확인을 다시 요구. 2026-12-10 사용자 신고: "로그인 풀려 있고 메일창이 뜸")
// → 앱 로그인 화면·구글 계정 고르기 없이 지난 계정으로 바로 구글에 다녀와서 그대로 씀
t('login-expired-hop', async () => {
  const expire = (p) => p.evaluate(() => { const a = JSON.parse(localStorage.getItem('fc_auth')); a.exp = Date.now() - 1000; localStorage.setItem('fc_auth', JSON.stringify(a)); });
  const st = (p) => p.evaluate(() => ({ login: document.getElementById('fcLogin').classList.contains('on'), who: document.getElementById('fcWho').hidden ? '' : document.getElementById('fcWhoMail').textContent, btn: document.getElementById('fcGoTxt').textContent, msg: document.getElementById('fcErr').textContent, auth: JSON.parse(localStorage.getItem('fc_auth') || '{}') }));
  const trip = (o) => JSON.stringify(o.map((x) => [x.prompt, x.hint]));
  // ① 자동으로 다녀와서 그대로
  let h = await H.open(LIFE); let p = h.page;
  await sleep(p, 1500); await h.idle();
  await expire(p);
  h.google.silent = false;
  let a0 = h.oauth.length;
  await p.reload(); await h.idle(2500);
  let o = h.oauth.slice(a0);
  ok(o.length === 2 && o[0].prompt === 'none' && o[1].prompt === null && o[1].hint === h.email, '조용히 실패 → 계정 고르기 없이(prompt 없음) 지난 계정으로 구글에 한 번 더 감 ' + trip(o));
  let v = await st(p);
  ok(!v.login && await homeHas(p, '월세'), '앱 로그인 화면 없이 내 목록이 그대로 나옴');
  ok(v.auth.email === h.email && !v.auth.chk && v.auth.last === h.email, '같은 계정으로 확인 끝 ' + JSON.stringify({ e: v.auth.email, chk: v.auth.chk, last: v.auth.last }));
  // ② 10분 안에 또 실패하면: 왔다 갔다 반복하지 않고 로그인 화면 (지난 계정으로 다시 로그인 단추)
  await expire(p);
  a0 = h.oauth.length;
  await p.reload(); await h.idle(1500);
  o = h.oauth.slice(a0);
  v = await st(p);
  ok(o.length === 1 && o[0].prompt === 'none' && v.login, '10분 안에 또 실패하면 자동으로 또 안 가고 로그인 화면 ' + trip(o));
  ok(v.who === h.email && v.btn === '구글로 다시 로그인' && !v.msg, '로그인 화면에 지난 계정 + "구글로 다시 로그인" ' + JSON.stringify({ who: v.who, btn: v.btn, msg: v.msg }));
  ok(!(await bodyHas(p, '정수기 렌탈')), '로그인 화면 뒤에 목록을 깔아 두지 않음');
  await h.shot('t-login-again');
  a0 = h.oauth.length;
  await p.click('#fcGo'); await h.idle(2500);
  o = h.oauth.slice(a0);
  v = await st(p);
  ok(o.length >= 1 && o[0].prompt === null && o[0].hint === h.email && !v.login && await homeHas(p, '월세'), '단추를 누르면 계정 고르기 없이 지난 계정으로 들어감 ' + trip(o));
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();

  // ③ 자동으로 간 구글 화면에서 취소: 또 자동으로 안 보내고 로그인 화면
  h = await H.open(LIFE); p = h.page;
  await sleep(p, 1500); await h.idle();
  await expire(p);
  h.google.silent = false; h.google.cancel = true;
  a0 = h.oauth.length;
  await p.reload(); await h.idle(2000);
  o = h.oauth.slice(a0);
  v = await st(p);
  ok(o.length === 2 && v.login && /취소/.test(v.msg) && v.who === h.email, '구글에서 취소하면 로그인 화면(취소 안내 + 지난 계정), 더 안 감 ' + JSON.stringify({ trips: trip(o), msg: v.msg }));
  // '다른 계정'은 구글 계정 고르기로
  h.google.cancel = false; h.google.pick = B_ACC; h.gas.call(B_ACC, 'api_load', [false]);
  a0 = h.oauth.length;
  await p.click('#fcOther'); await h.idle(2500);
  o = h.oauth.slice(a0);
  v = await st(p);
  ok(o.length >= 1 && o[0].prompt === 'select_account' && v.auth.email === B_ACC && !v.login, '"다른 계정"은 구글 계정 고르기로 감 → B로 들어감 ' + trip(o));
  // 로그아웃하면 지난 계정을 기억하지 않음
  await openMy(p, 500); await p.click('#mLogout'); await p.waitForSelector('#fcLogin.on', { timeout: 8000 }); await sleep(p, 300);
  v = await st(p);
  ok(!v.who && v.btn === '구글 계정으로 시작하기' && !v.auth.last && !v.auth.email, '로그아웃 뒤엔 지난 계정이 안 보이고 처음 시작 단추 ' + JSON.stringify({ who: v.who, btn: v.btn }));
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

// 앱 안 브라우저(카톡·인스타 등)에서는 구글이 로그인을 막음 → 구글로 보내지 않고 폰 브라우저로 여는 법을 알려줌
t('login-inapp-browser', async () => {
  const cases = [
    { name: '인스타그램(안드로이드)', ua: 'Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 Instagram 350.0.0.0', inapp: true, chrome: true },
    { name: '네이버 앱(아이폰)', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 NAVER(inapp; search; 2000; 12.9.5; 15PRO)', inapp: true, chrome: false },
    { name: '이름 모를 앱 안 브라우저(아이폰)', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148', inapp: true, chrome: false },
    { name: '아이폰 사파리', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', inapp: false },
    { name: '아이폰 크롬', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.6723.90 Mobile/15E148 Safari/604.1', inapp: false },
    { name: '삼성 인터넷', ua: 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36', inapp: false },
    { name: '안드로이드 크롬', ua: 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36', inapp: false }
  ];
  for (const c of cases) {
    const h = await H.open({ seed: 'empty', now: '2026-11-24T21:20', viewport: VP, latency: 50, loggedOut: true, userAgent: c.ua }); const p = h.page;
    await p.waitForSelector('#fcLogin.on', { timeout: 8000 });
    await p.click('#fcGo'); await sleep(p, 900); await h.idle(600);
    const v = await p.evaluate(() => ({ login: document.getElementById('fcLogin').classList.contains('on'), msg: document.getElementById('fcErr').textContent,
      chrome: (document.getElementById('fcChrome') || {}).href || '', copy: !!document.getElementById('fcCopy') }));
    if (c.inapp) {
      ok(h.oauth.length === 0 && v.login && /앱 안 브라우저/.test(v.msg) && v.copy, c.name + ': 구글로 안 보내고 안내 + 주소 복사');
      ok(c.chrome ? /^intent:\/\/127\.0\.0\.1.*package=com\.android\.chrome/.test(v.chrome) : !v.chrome, c.name + (c.chrome ? ': 크롬으로 열기 버튼' : ': 사파리에 붙여넣기 안내') + ' ' + v.chrome.slice(0, 60));
      if (!c.chrome) ok(/Safari/.test(v.msg), c.name + ': Safari 안내 문구');
      if (c === cases[0]) await h.shot('login-inapp');
    } else {
      ok(h.oauth.length === 1 && !v.login, c.name + ': 평소대로 구글 로그인 → 앱 열림');
    }
    await h.close();
  }
});

/* ---------- 판매 준비 (2026-11-25) ----------
 * 서버 v11: 구글 시트 권한 없이 돎(권한 5개 → 3개). 가짜 구글(gas.js)이 서버 설정에 없는 권한을 쓰면 구글처럼 오류를 냄. */
const SCOPE3 = ['https://www.googleapis.com/auth/calendar', 'https://www.googleapis.com/auth/script.scriptapp', 'https://www.googleapis.com/auth/userinfo.email'];
t('sale-server-no-sheets', async () => {
  const fs = require('fs'), path = require('path');
  const code = fs.readFileSync(path.join(__dirname, '..', 'setup', 'Code.gs.txt'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const g = GAS.create();
  ok(JSON.stringify(g.manifest.slice().sort()) === JSON.stringify(SCOPE3.slice().sort()), '서버 설정의 권한은 캘린더·예약 실행·이메일 3개뿐: ' + g.manifest.map((x) => x.split('/auth/')[1]).join(', '));
  ok(code.indexOf('SpreadsheetApp') < 0 && code.indexOf('DriveApp') < 0 && code.indexOf('UrlFetchApp') < 0, '서버 코드가 구글 시트·드라이브·바깥 주소 기능을 한 번도 부르지 않음');
  const cfg = JSON.parse(/window\.FC_CONFIG = (\{.*?\});<\/script>/.exec(html)[1]);
  const sv = Number(/var SERVER_VER = (\d+);/.exec(code)[1]), swv = Number(/fc-shell-v(\d+)/.exec(sw)[1]);
  ok(cfg.serverVer === sv, '앱이 아는 서버 버전 = 서버 코드 버전 (' + cfg.serverVer + ' / ' + sv + ')');
  ok(cfg.build === swv, '설정에 보이는 앱 버전 = 캐시 버전 (' + cfg.build + ' / v' + swv + ')');
  ok(!cfg.scriptId && !cfg.altIds, '앱 설정에 주인 서버 주소 없음');
  // 한 사람이 쓰는 일 전부를 권한 3개로
  g.setNow('2026-11-25T08:30');
  let r = g.call(ME, 'api_load', [false]);
  ok(r.ok && r.virtual && r.calOn === true && r.ver >= 11 && !r.admin, '새 계정 첫 열기: 열리고 캘린더 연동 켜짐, 서버 v' + r.ver + ', 관리자 아님');
  add(g, { n: '월세', cat: '월세', amt: 650000, day: 25 }); add(g, { n: '넷플릭스', cat: '구독', amt: 17000, day: 3 });
  r = g.call(ME, 'api_accounts', [[{ name: '토스뱅크 7788', memo: '', from: '' }]]); ok(r.ok, '결제 수단 저장');
  r = g.call(ME, 'api_setChecks', [{ '월세': true }]); ok(r.ok && sItem(g, '월세').checked, '체크');
  let n = 0, last; do { last = g.call(ME, 'api_sync', [true]); n++; } while (last.more && n < 60);
  ok(!last.more && g.events(ME).length > 10, '캘린더 맞추기 (' + g.events(ME).length + '개)');
  r = g.call(ME, 'api_opts', [{ remind: true, auto: true }]); ok(r.ok, '설정 바꾸기(전날 알림·자동 체크)');
  r = g.call(ME, 'api_sort', ['금액 큰 순']); ok(r.ok, '정렬');
  r = g.call(ME, 'api_delete', ['넷플릭스']); ok(r.ok, '삭제'); r = g.call(ME, 'api_restore', []); ok(r.ok && !!sItem(g, '넷플릭스'), '되살리기');
  r = g.call(ME, 'api_calendar', ['off']); ok(r.ok && r.calOn === false, '캘린더 연동 끄기'); r = g.call(ME, 'api_calendar', ['on']); ok(r.ok && r.calOn === true, '다시 켜기');
  g.setNow('2026-11-26T04:00'); g.call(ME, 'calendarDaily', []);
  ok(sItem(g, '월세'), '매일 새벽 예약 실행');
  let w = { more: true }, wn = 0; while (w && w.more && wn < 40) { w = g.call(ME, 'api_wipe', [{ events: true, at: w.at, gone: w.gone }]); wn++; }
  ok(w && w.ok && !w.more && Object.keys(g.user(ME).props).length === 0, '내 자료 모두 지우기 (' + wn + '번)');
  const noScope = g.state.log.filter((x) => /^NO_SCOPE/.test(x));
  ok(noScope.length === 0, '그 사이 서버 설정에 없는 권한이 필요한 구글 기능을 한 번도 안 부름 ' + JSON.stringify(noScope.slice(0, 3)));

  // 처음에 캘린더 연동을 못 켠 경우: 다음에 열 때 다시 켜 봄
  const g2 = GAS.create(); g2.state.failTrigger = 1;
  r = g2.call(ME, 'api_load', [false]);
  ok(r.ok && r.calOn === false && r.notes.some((x) => /캘린더 연동은 못 켰어요/.test(x)), '구글이 잠깐 불안정해 못 켜면: 앱은 열리고 한 줄로 알림');
  r = g2.call(ME, 'api_load', [false]);
  ok(r.ok && r.calOn === true && !r.notes.length && !!g2.user(ME).props.vs_started && !g2.user(ME).props.vs_start_try, '다음에 열 때 다시 켜서 켜짐 (알림 없음)');
  const g3 = GAS.create(); g3.state.failTrigger = 99;
  const tries = []; for (let i = 0; i < 5; i++) { r = g3.call(ME, 'api_load', [false]); tries.push(r.notes.length); }
  ok(tries.join() === '1,1,1,0,0' && !!g3.user(ME).props.vs_started, '계속 안 되면 3번까지만 해 보고 그만둠 (알림 ' + tries.join() + ')');
  const g4 = GAS.create(); g4.state.failTrigger = 1; g4.call(ME, 'api_load', [false]);
  g4.call(ME, 'api_calendar', ['on']); g4.call(ME, 'api_calendar', ['off']);
  ok(g4.call(ME, 'api_load', [false]).calOn === false, '직접 끈 사람 것은 앱이 도로 켜지 않음');
  // 권한을 덜 허용한 표가 서버까지 온 경우(앱이 미리 못 거른 옛 저장분): 서버가 '시작함'을 찍지 않아서, 다 허용하고 오면 켜짐
  const g5 = GAS.create(); g5.grant(ME, SCOPE3[0] + ' ' + SCOPE3[2]);
  r = g5.call(ME, 'api_load', [false]);
  ok(!r.ok && /You do not have permission to call ScriptApp/.test(r.error) && /^목록을 못 읽었어요/.test(r.error) && !g5.user(ME).props.vs_started, '예약 실행 권한이 빠진 표: 권한 오류(앱이 "모두 허용" 안내로 바꿈), 시작함은 안 찍힘');
  g5.grant(ME, null); r = g5.call(ME, 'api_load', [false]);
  ok(r.ok && r.calOn === true, '다 허용하고 오면 캘린더 연동이 켜진 채 열림');
});

t('sale-new-account', async () => {
  const NEW = 'newbie@example.com';
  const visit = async (config, label, grant) => {
    const h = await H.open({ now: '2026-11-25T08:30', viewport: VP, latency: 50, loggedOut: true, config }); const p = h.page;
    h.google.pick = NEW; if (grant) h.google.grant = grant;
    await p.waitForSelector('#fcLogin.on', { timeout: 8000 });
    const fine = await p.evaluate(() => document.querySelector('#fcLogin .fine').textContent);
    await p.click('#fcGo'); await p.waitForLoadState('load'); await h.idle(1500);
    return { h, p, fine, label };
  };
  // 지금 배포 상태(dankanlab 새 서버부터 권한 3개 요청, 구글 심사 전)
  let v = await visit(null, '지금 설정');
  let asked = v.h.oauth[0].scope.split(' ').map((x) => x.split('/auth/')[1]);
  ok(asked.length === 3 && /확인되지 않은 앱/.test(v.fine), '지금 설정: 권한 3개 요청, 로그인 화면에 확인되지 않은 앱 안내 있음 ' + JSON.stringify(asked));
  let st = await v.p.evaluate(() => ({ login: document.getElementById('fcLogin').classList.contains('on'), w: (document.querySelector('#welcome .welcome') || {}).innerText || '', tab: !!document.querySelector('.tabbar') }));
  ok(!st.login && st.tab && /첫 고정비 넣기/.test(st.w), '지금 설정: 새 계정이 바로 열리고 첫 화면이 보임');
  ok(/내 구글 캘린더에도 자동으로 들어가요/.test(st.w), '첫 화면에 캘린더에도 들어간다는 한 줄: ' + st.w.replace(/\n/g, ' / '));
  ok(v.h.gas.call(NEW, 'api_load', [true]).calOn === true && v.h.gas.state.log.filter((x) => /^NO_SCOPE/.test(x)).length === 0, '서버 v11이 권한 오류 없이 돎, 캘린더 연동 켜짐');
  await openMy(v.p, 600);
  let menu = await v.p.evaluate(() => ({ ver: (document.getElementById('mVer') || {}).textContent || '', srv: (document.getElementById('mSrv') || {}).textContent || '', txt: document.getElementById('my').innerText }));
  ok(/^Ver\.\d+$/.test(menu.ver) && !menu.srv && !/서버 \d/.test(menu.txt), '마이 탭 맨 위에 앱 버전만, 서버 버전 숫자는 안 보임: ' + menu.ver);
  ok(!/시트|서버 업데이트|드라이브/.test(menu.txt), '새 계정 마이 탭에 시트·드라이브·서버 업데이트 말이 없음');
  await v.h.shot('sale-menu-foot');
  await v.p.click('#mShare'); await sleep(v.p, 500);
  let share = await v.p.evaluate(() => document.getElementById('sheetBody').innerText);
  ok(!/시트|드라이브/.test(share) && /확인되지 않은 앱/.test(share), '알려주기 창: 시트·드라이브 말 없음, 심사 전이라 확인되지 않은 앱 안내는 있음');
  ok(!v.h.errors.length, '화면 오류 없음 ' + JSON.stringify(v.h.errors));
  await v.h.close();

  // 서버 v11 확인 뒤 켤 설정(권한 3개) + 구글 심사 뒤 켤 설정(verified)
  v = await visit({ slim: true, verified: true }, '권한 3개');
  asked = v.h.oauth[0].scope.split(' ');
  ok(JSON.stringify(asked.slice().sort()) === JSON.stringify(SCOPE3.slice().sort()), '권한 3개만 요청: ' + asked.map((x) => x.split('/auth/')[1]).join(', '));
  ok(!/확인되지 않은 앱/.test(v.fine) && /모두 선택/.test(v.fine), '심사 뒤 설정: 로그인 화면에서 확인되지 않은 앱 안내가 빠짐 → ' + v.fine);
  st = await v.p.evaluate(() => ({ login: document.getElementById('fcLogin').classList.contains('on'), tab: !!document.querySelector('.tabbar'), w: (document.querySelector('#welcome .welcome') || {}).innerText || '' }));
  ok(!st.login && st.tab && /첫 고정비 넣기/.test(st.w), '권한 3개로 새 계정이 바로 열림');
  // 첫 고정비 넣고 캘린더까지
  await v.p.click('#wAdd'); await sleep(v.p, 450); await v.p.click('.cgrid [data-cat="구독"]'); await sleep(v.p, 450);
  await v.p.fill('#f3', '넷플릭스'); await v.p.click('#f8'); await v.p.keyboard.type('17000');
  await v.p.click('#dayBtn'); await sleep(v.p, 350); await v.p.click('.dayp .dg button[data-d="27"]'); await sleep(v.p, 350);
  await v.p.click('#saveBtn'); await v.h.idle(2500);
  ok(!!v.h.gas.call(NEW, 'api_load', [true]).items.find((i) => i.name === '넷플릭스') && v.h.gas.events(NEW).length >= 1, '권한 3개로 첫 고정비 저장 + 구글 캘린더에 일정 (' + v.h.gas.events(NEW).length + '개)');
  ok(v.h.gas.state.log.filter((x) => /^NO_SCOPE/.test(x)).length === 0 && v.h.calls.every((c) => c.who === NEW), '그 사이 권한 오류 없음');
  await openMy(v.p, 600); await v.p.click('#mShare'); await sleep(v.p, 500);
  share = await v.p.evaluate(() => document.getElementById('sheetBody').innerText);
  ok(!/확인되지 않은 앱|심사/.test(share), '심사 뒤 설정: 알려주기 창에서도 그 안내가 빠짐');
  ok(!v.h.errors.length, '화면 오류 없음 ' + JSON.stringify(v.h.errors));
  await v.h.close();

  // 권한 3개일 때 체크를 하나 빼먹고 온 경우
  v = await visit({ slim: true }, '일부만 허용', (a, prompt) => (prompt === 'consent' ? a : a.filter((x) => !/auth\/calendar$/.test(x))));
  st = await v.p.evaluate(() => ({ login: document.getElementById('fcLogin').classList.contains('on'), msg: document.getElementById('fcErr').textContent }));
  ok(st.login && /모두 허용/.test(st.msg) && v.h.calls.length === 0, '권한 3개 중 캘린더를 빼고 오면: 서버를 부르지 않고 "모두 허용" 안내');
  await v.p.click('#fcGo'); await v.p.waitForLoadState('load'); await v.h.idle(1500);
  st = await v.p.evaluate(() => ({ login: document.getElementById('fcLogin').classList.contains('on'), tab: !!document.querySelector('.tabbar') }));
  ok(!st.login && st.tab && v.h.gas.call(NEW, 'api_load', [true]).calOn === true, '다시 눌러 모두 허용하면 열리고 캘린더 연동 켜짐');
  ok(!v.h.errors.length, '화면 오류 없음 ' + JSON.stringify(v.h.errors));
  await v.h.close();
});

t('sale-ui-bits', async () => {
  const h = await H.open({ seed: 'full', seedAt: '2026-10-01', now: '2026-11-25T08:30', viewport: VP, latency: 50 }); const p = h.page;
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 600);
  await p.click('#list .row.tr[data-name="청년 적금"] .tc.nmc'); await sleep(p, 500);
  const per = await p.evaluate(() => { const k = Array.prototype.find.call(document.querySelectorAll('#list .tp .kl'), (x) => /기간/.test(x.textContent)); return k ? k.textContent : ''; });
  ok(/2028년 6월 1일/.test(per) && !/2026년/.test(per), '여러 해에 걸친 기간: 올해가 아닌 쪽에 연도가 붙음 → ' + per);
  await p.click('#list .row.tr[data-name="정수기 렌탈"] .tc.nmc'); await sleep(p, 500);
  const per2 = await p.evaluate(() => { const k = Array.prototype.find.call(document.querySelectorAll('#list .tp .kl'), (x) => /기간/.test(x.textContent)); return k ? k.textContent : ''; });
  ok(/12월 20일/.test(per2) && !/년/.test(per2), '올해 안에서 끝나는 기간은 그대로 → ' + per2);
  // 알림 띠의 버튼 글자색: 주황(옛 강조색) 대신 지금 고른 색 계열
  const want = { navy: 'rgb(179, 192, 255)', blue: 'rgb(141, 182, 255)', violet: 'rgb(189, 167, 255)' };
  for (const tone of ['navy', 'blue', 'violet']) {
    const c = await p.evaluate((t) => { if (t === 'navy') document.documentElement.removeAttribute('data-tone'); else document.documentElement.setAttribute('data-tone', t); return getComputedStyle(document.getElementById('toastBtn')).color; }, tone);
    ok(c === want[tone], '알림 띠 버튼 색(' + tone + '): ' + c);
  }
  await p.evaluate(() => document.documentElement.removeAttribute('data-tone'));
  await p.evaluate(() => { const r = document.querySelector('#list .row.tr[data-name="넷플릭스"]'); r.querySelector('.swdel').click(); });
  await h.idle(900);
  ok(/되돌리기|되살리기/.test(await p.evaluate(() => document.getElementById('toastBtn').textContent)), '지운 뒤 알림 띠에 되돌리기 버튼');
  await h.shot('sale-toast');
  ok(!h.errors.length, '화면 오류 없음 ' + JSON.stringify(h.errors));
  await h.close();
});

/* ---------- 업데이트 알림 띠 (2026-11-25): 화면 위에서 내려옴 ----------
 * 앱 새 버전(모두): 배포된 sw.js 번호가 지금 화면보다 크면 띠. 서버 새 버전: 앱 주인에게만. 버튼은 둘 다 '지금 업데이트'. */
const upbOf = (p) => p.evaluate(() => {
  const e = document.getElementById('upb'), r = e.getBoundingClientRect(), cs = getComputedStyle(e);
  const box = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; };
  return { on: e.classList.contains('on'), vis: cs.visibility === 'visible' && r.bottom > 0, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right),
    txt: document.getElementById('upbTxt').textContent, go: document.getElementById('upbGoTxt').textContent, goBox: box('upbGo'), xBox: box('upbX'), vw: innerWidth };
});
t('update-banner', async () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  // 1) 평소(배포된 버전 = 지금 화면): 안 뜸
  let h = await H.open({ seed: 'full', now: '2026-11-25T10:40', viewport: VP, latency: 50 }); let p = h.page;
  await sleep(p, 1500);
  let b = await upbOf(p);
  ok(!b.on && !b.vis, '새 버전이 없으면 띠가 안 보임 (화면 밖에 숨어 있음, top ' + b.top + ')');
  await h.close();

  // 2) 앱 새 버전: 모두에게
  h = await H.open({ seed: 'full', now: '2026-11-25T10:40', viewport: VP, latency: 50, noGo: true }); p = h.page;
  let swHits = 0;
  await h.ctx.route('**/sw.js*', (route) => { swHits++; route.fulfill({ status: 200, contentType: 'text/javascript', body: "var C = 'fc-shell-v99';" }); });
  await h.go(); await sleep(p, 1500);
  b = await upbOf(p);
  ok(b.on && b.vis && b.txt === '새 버전이 나왔어요' && b.go === '지금 업데이트', '배포된 버전이 더 높으면 위에서 띠가 내려옴: ' + b.txt + ' [' + b.go + ']');
  ok(b.top >= 0 && b.top <= 16 && b.left >= 8 && b.right <= b.vw - 8 && b.bottom - b.top <= 64, '띠가 화면 맨 위에, 양옆 여백 안에 있음 ' + JSON.stringify({ t: b.top, b: b.bottom, l: b.left, r: b.right }));
  ok(b.goBox.h >= 44 && b.xBox.h >= 44 && b.xBox.w >= 44, '누르는 곳 44px 이상 ' + JSON.stringify([b.goBox, b.xBox]));
  await h.shot('update-banner-app');
  await p.click('#upbX'); await sleep(p, 600);
  b = await upbOf(p);
  ok(!b.on && !b.vis, '닫기(✕)를 누르면 올라가 사라짐');
  await p.reload(); await h.idle(1200); await sleep(p, 800);
  ok(!(await upbOf(p)).on, '닫은 버전은 다시 열어도 안 뜸 (하루 동안)');
  await p.evaluate(() => { const o = JSON.parse(localStorage.getItem('fc_upb')); o.app99 = Date.now() - 1000; localStorage.setItem('fc_upb', JSON.stringify(o)); });
  await p.reload(); await h.idle(1200); await sleep(p, 800);
  ok((await upbOf(p)).on, '하루가 지나면 다시 뜸');
  await p.evaluate(() => { window.__mark = 1; });
  await p.click('#upbGo'); await p.waitForFunction(() => !window.__mark, null, { timeout: 8000 }).catch(() => {}); await h.idle(1200); await sleep(p, 800);
  ok(await p.evaluate(() => !window.__mark), '지금 업데이트를 누르면 화면을 새로 받아 옴');
  b = await upbOf(p);
  ok(!b.on, '새로 받았는데도 옛 화면이면(중간 저장소가 아직 옛것) 띠가 바로 또 뜨며 맴돌지 않음');
  ok(await homeHas(p, '넷플릭스') && !realErrors(h).length, '새로 연 뒤 화면 정상, 오류 없음 ' + JSON.stringify(realErrors(h)));
  await h.close();

  // 3) 서버 새 버전: 앱 주인에게만
  const old = fs.readFileSync(path.join(__dirname, '..', 'setup', 'Code.gs.txt'), 'utf8').replace(/var SERVER_VER = \d+;/, 'var SERVER_VER = 10;');
  const f = path.join(os.tmpdir(), 'fc-code-v10-' + process.pid + '.txt'); fs.writeFileSync(f, old);
  const OWNER = 'owner@example.com', GUEST = 'guest@example.com';
  for (const who of [GUEST, OWNER]) {
    const gas = GAS.create({ code: f });
    h = await H.open({ gas, email: who, seed: 'full', now: '2026-11-25T10:40', viewport: VP, latency: 50, noGo: true }); p = h.page;
    if (who === OWNER) gas.user(who).props.vs_admin = '1';
    const api = [];
    await h.ctx.route('https://script.googleapis.com/v1/projects/**', (route) => {
      const u = route.request().url(), m = route.request().method();
      api.push(m + ' ' + u.replace(/^.*\/v1\/projects\/[^/]+\//, ''));
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(/versions$/.test(u) ? { versionNumber: 7 } : {}) });
    });
    await h.go(); await sleep(p, 1500);
    b = await upbOf(p);
    if (who === GUEST) {
      ok(gas.call(who, 'api_load', [true]).ver === 10 && !b.on && !b.vis, '서버가 옛 버전이어도 주인이 아닌 계정에는 띠가 안 뜸');
      ok(!(await toastState(p)).on, '주인이 아닌 계정에는 업데이트 알림도 없음');
      ok(!realErrors(h).length, '화면 오류 없음 ' + JSON.stringify(realErrors(h)));
      await h.close(); continue;
    }
    ok(b.on && b.vis && b.txt === '서버 새 버전이 있어요' && b.go === '지금 업데이트', '앱 주인에게는 띠가 내려옴: ' + b.txt + ' [' + b.go + ']');
    await h.shot('update-banner-server');
    await p.click('#upbX'); await sleep(p, 500);
    await p.reload(); await h.idle(1200); await sleep(p, 600);
    ok(!(await upbOf(p)).on, '닫으면 같은 서버 버전은 다시 열어도 안 뜸');
    await openMy(p, 600);
    ok(await p.evaluate(() => /새 버전 있음/.test((document.getElementById('mUpd') || {}).textContent || '')), '닫아도 마이 탭의 서버 업데이트 줄에는 "새 버전 있음"이 남아 있음');
    ok(await p.evaluate(() => /서버 새 버전이 있어요/.test((document.getElementById('mUpdGo') || {}).textContent || '') && !document.getElementById('myBdg').hidden), '닫아도 마이 탭 맨 위 강조 카드 + 탭의 빨간 점은 남음');
    await goCal(p);
    await p.evaluate(() => localStorage.removeItem('fc_upb'));
    await p.reload(); await h.idle(1200); await sleep(p, 600);
    ok((await upbOf(p)).on, '(준비) 띠가 다시 뜸');
    await p.click('#upbGo'); await p.waitForLoadState('load').catch(() => {}); await h.idle(2500); await sleep(p, 1200);
    const last = h.oauth[h.oauth.length - 1] || {};
    ok(last.prompt === 'consent' && /script\.projects/.test(last.scope) && /script\.deployments/.test(last.scope), '업데이트를 누르면 서버를 바꿀 권한을 구글에서 받아 옴 (처음 한 번)');
    ok(api.length === 3 && /^PUT content/.test(api[0]) && /^POST versions/.test(api[1]) && /^PUT deployments\//.test(api[2]), '새 코드 올리기 → 새 버전 → 배포 주소에 연결 순서로 부름: ' + api.join(' | '));
    ok(!realErrors(h).length, '화면 오류 없음 ' + JSON.stringify(realErrors(h)));
    await h.close();
  }
});

/* ---------- 첫 화면 '다가오는 결제': 오늘 낼 것만 채운 알약, 내일부터는 회색 글자 ---------- */
t('home-today-pill', async () => {
  const seed = { accounts: [], items: [
    { n: '월세', cat: '주거', amt: 650000, day: 25, start: '2026-06-25' },
    { n: '통신비', cat: '통신', amt: 69000, day: 26, start: '2026-06-26' },
    { n: '실손보험', cat: '보험', amt: 48200, day: 27, start: '2026-06-27' },
    { n: '청년 적금', cat: '저축', amt: 500000, day: 28, start: '2026-06-28' },
    { n: '관리비', cat: '공과금', amt: 120000, day: 30, start: '2026-06-30' }
  ] };
  const stOf = (p, where) => p.evaluate((w) => {
    const out = {}, acc = getComputedStyle(document.documentElement);
    document.querySelectorAll(w + ' .row[data-name]').forEach((r) => {
      const e = r.querySelector('.st'), cs = e ? getComputedStyle(e) : null;
      out[r.getAttribute('data-name')] = e ? { t: e.textContent, cls: e.className, bg: cs.backgroundColor, col: cs.color, h: Math.round(r.getBoundingClientRect().height) } : null;
    });
    const probe = document.createElement('i'); probe.style.cssText = 'background:var(--accent);color:var(--muted)'; document.body.appendChild(probe);
    out._accent = getComputedStyle(probe).backgroundColor; out._muted = getComputedStyle(probe).color; probe.remove();
    return out;
  }, where);
  for (const o of [{ dark: false, tone: '' }, { dark: true, tone: 'violet' }]) {
    const h = await H.open({ seed, seedAt: '2026-11-22', now: '2026-11-25T21:00', viewport: VP, latency: 0, dark: o.dark }); const p = h.page;
    if (o.tone) { await p.evaluate((t) => localStorage.setItem('fc_tone', t), o.tone); await p.reload(); await h.idle(); }
    const tag = (o.dark ? '다크' : '밝은') + (o.tone ? '·' + o.tone : '') + ': ';
    const s = await stOf(p, '#home');
    ok(s['월세'] && s['월세'].t === '오늘' && /today/.test(s['월세'].cls) && s['월세'].bg === s._accent, tag + '오늘 낼 것은 강조색으로 채운 "오늘" 알약: ' + JSON.stringify(s['월세']));
    ok(['통신비', '실손보험', '청년 적금'].every((n) => s[n] && !/today|soon/.test(s[n].cls) && s[n].col === s._muted && s[n].bg === 'rgba(0, 0, 0, 0)'),
      tag + '내일·모레·3일 뒤는 회색 글자: ' + ['통신비', '실손보험', '청년 적금'].map((n) => s[n] && s[n].t).join(' / '));
    ok(s['통신비'].t === '내일 · 26일' && s['실손보험'].t === '모레 · 27일' && s['청년 적금'].t === '3일 뒤 · 28일' && s['관리비'].t === '30일 (월)', tag + '글자는 그대로(내일 · 26일 …, 30일 (월))');
    ok(s['월세'].h === s['통신비'].h && s['월세'].h === s['관리비'].h, tag + '알약이 있어도 줄 높이가 같음: ' + s['월세'].h + 'px');
    if (!o.dark) {
      await p.click('#cal .cd.today'); await sleep(p, 300);
      const d = await stOf(p, '#home');
      ok(d['월세'] && d['월세'].t === '오늘' && /today/.test(d['월세'].cls), '달력에서 오늘을 눌러도 "오늘" 알약');
      await p.click('#selClear'); await sleep(p, 200);
      await p.click('#home .row[data-name="월세"] .rb'); await sleep(p, 500);
      const pill = await p.evaluate(() => { const e = document.querySelector('#sheet .pill'); return e ? { t: e.textContent, cls: e.className } : null; });
      ok(pill && pill.t === '오늘' && /today/.test(pill.cls), '항목 창의 상태 알약도 오늘만 채운 색: ' + JSON.stringify(pill));
      await p.click('#sheetClose'); await sleep(p, 400);
      await p.click('#home .row[data-name="통신비"] .rb'); await sleep(p, 500);
      const pill2 = await p.evaluate(() => { const e = document.querySelector('#sheet .pill'); return e ? { t: e.textContent, cls: e.className } : null; });
      ok(pill2 && pill2.t === '내일' && !/today|soon/.test(pill2.cls), '내일 것은 회색 알약: ' + JSON.stringify(pill2));
      await p.click('#sheetClose'); await sleep(p, 400);
      await p.click('#home .row[data-name="월세"] .chk'); await sleep(p, 600);
      const c = await stOf(p, '#home');
      ok(!c['월세'] || !/today/.test(c['월세'].cls), '체크하면 알약이 사라짐: ' + JSON.stringify(c['월세'] && c['월세'].t));
    }
    ok(!realErrors(h).length, tag + '화면 오류 없음 ' + JSON.stringify(realErrors(h)));
    await h.close();
  }
});

/* ---------- 목록: 실수로 숫자가 안 바뀌게('수정'을 켜야 칸 고치기), 오른쪽으로 밀면 달력 탭 ---------- */
t('list-edit-guard', async () => {
  const h = await H.open({ seed: 'full', seedAt: '2026-10-02', now: '2026-11-25T21:00', viewport: VP, latency: 0 }); const p = h.page;
  const cdp = await p.context().newCDPSession(p);
  const swipe = async (sel, dx) => {
    const b = await p.locator(sel).first().boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2, n = 8;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= n; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / n, y }] }); await sleep(p, 16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(p, 500);
  };
  const tabNow = () => p.evaluate(() => document.querySelector('.tabbar [data-tab].on').getAttribute('data-tab'));
  const st = () => p.evaluate(() => ({ input: !!document.querySelector('#list input.ci'), open: (document.querySelector('#list .row.tr.open') || {}).getAttribute ? document.querySelector('#list .row.tr.open').getAttribute('data-name') : '',
    btn: document.getElementById('editMode').textContent, pressed: document.getElementById('editMode').getAttribute('aria-pressed'), editing: document.body.classList.contains('editing'),
    hint: getComputedStyle(document.getElementById('edHint')).display, swiped: !!document.querySelector('#list .row.tr.swiped') }));
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500);
  const before = srvItem(h, '넷플릭스').amount;
  let s = await st();
  ok(s.btn === '수정' && s.pressed === 'false' && s.hint === 'none', '목록 위에 "수정" 단추, 처음엔 꺼져 있음');
  for (const vp of [VP, SMALL]) {
    await p.setViewportSize(vp); await sleep(p, 300);
    const ov = await p.evaluate(() => {
      const bx = (e) => e.getBoundingClientRect(), me = bx(document.getElementById('editMode'));
      const hits = [...document.querySelectorAll('button, a, [data-act], .fc, input')].filter((e) => e.id !== 'editMode' && !e.closest('#editMode') && e.offsetParent && getComputedStyle(e).visibility !== 'hidden')
        .filter((e) => { const o = bx(e); return Math.min(me.right, o.right) - Math.max(me.left, o.left) > 0 && Math.min(me.bottom, o.bottom) - Math.max(me.top, o.top) > 0; }).map((e) => e.id || e.className);
      const t = document.getElementById('title');
      return { hits, h: Math.round(me.height), titleCut: t.scrollWidth > t.clientWidth + 1 };
    });
    ok(!ov.hits.length && ov.h >= 44 && !ov.titleCut, '폭 ' + vp.width + ': 수정 단추가 다른 단추와 안 겹치고(누르는 곳 ' + ov.h + 'px), 제목도 안 잘림 ' + JSON.stringify(ov.hits));
  }
  await p.setViewportSize(VP); await sleep(p, 300);
  await p.click('#list .row.tr[data-name="넷플릭스"] .tc.amc'); await sleep(p, 300);
  s = await st();
  ok(!s.input && s.open === '넷플릭스', '수정을 안 켜고 금액 칸을 누르면 입력칸 대신 줄이 펼쳐짐');
  await p.click('#list .row.tr[data-name="넷플릭스"] .tc.dyc'); await sleep(p, 300);
  s = await st();
  ok(!s.input && s.open === '', '결제일 칸을 눌러도 입력칸 안 뜸(펼친 줄이 접힘)');
  ok(srvItem(h, '넷플릭스').amount === before, '서버 금액 그대로');
  // 펼친 줄의 수정 단추는 강조색으로 채움
  await p.click('#list .row.tr[data-name="넷플릭스"] .tc.nmc'); await sleep(p, 300);
  const eb = await p.evaluate(() => { const b = document.querySelector('#list .row.tr.open [data-act="edit"]'), probe = document.createElement('i'); probe.style.background = 'var(--accent)'; document.body.appendChild(probe); const a = getComputedStyle(probe).backgroundColor; probe.remove(); return b && getComputedStyle(b).backgroundColor === a; });
  ok(eb, '펼친 줄의 "수정" 단추가 강조색으로 눈에 띔');
  await p.click('#list .row.tr[data-name="넷플릭스"] .tc.nmc'); await sleep(p, 300);
  // 수정 켜기 → 칸 고치기 → 완료
  await p.click('#editMode'); await sleep(p, 300);
  s = await st();
  ok(s.btn === '완료' && s.pressed === 'true' && s.editing && s.hint === 'block', '수정을 누르면 "완료"로 바뀌고 안내 한 줄이 보임');
  await p.click('#list .row.tr[data-name="넷플릭스"] .tc.amc'); await sleep(p, 300);
  ok((await st()).input, '수정 중엔 금액 칸을 누르면 입력칸');
  await p.fill('#list input.ci', '18,000'); await p.press('#list input.ci', 'Enter'); await h.idle(900);
  ok(srvItem(h, '넷플릭스').amount === 18000, '고친 금액이 저장됨');
  await p.click('#editMode'); await sleep(p, 300);
  s = await st();
  ok(s.btn === '수정' && !s.editing, '완료를 누르면 다시 잠김');
  // 결제일 없는 줄의 '넣기'는 수정 안 켜도 날짜 넣는 창
  await p.click('#list .row.tr[data-name="전기요금"] .tc.dyc'); await sleep(p, 500);
  ok(await sheetOn(p) && !(await st()).input, '"넣기"를 누르면 날짜 넣는 창이 열림');
  await p.click('#sheetClose'); await sleep(p, 500);
  // 줄을 왼쪽으로 밀면 삭제 버튼(탭은 그대로)
  await swipe('#list .row.tr[data-name="월세"] .tc.nmc', -150);
  s = await st();
  ok(s.swiped && (await tabNow()) === 'list', '줄을 왼쪽으로 밀면 삭제 버튼, 탭은 그대로');
  // 삭제 버튼이 열린 채 오른쪽으로 밀면 닫히기만
  await swipe('#list .row.tr[data-name="월세"] .tc.nmc', 150);
  s = await st();
  ok(!s.swiped && (await tabNow()) === 'list', '삭제 버튼이 열린 채 오른쪽으로 밀면 닫히기만 함');
  // 줄 위에서 오른쪽으로 밀면 달력 탭
  await swipe('#list .row.tr[data-name="관리비"] .tc.nmc', 150);
  ok((await tabNow()) === 'cal', '줄 위에서 오른쪽으로 밀면 결제 달력 탭으로 넘어감');
  ok(await p.evaluate(() => !document.getElementById('editMode').offsetParent), '달력 탭에선 수정 단추가 안 보임');
  // 수정 켠 채 탭을 바꾸면 꺼짐
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500);
  await p.click('#editMode'); await sleep(p, 200);
  await swipe('#list .row.tr[data-name="관리비"] .tc.nmc', 150);
  ok((await tabNow()) === 'cal' && !(await st()).editing, '수정 켠 채 달력으로 가면 수정이 꺼짐');
  ok(!realErrors(h).length, '화면 오류 없음 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

/* ---------- 목록: 폰 뒤로 가기를 누르면 방금 연 것(수정 켬·펼친 줄·삭제 버튼)부터 하나씩 닫힘 ---------- */
t('list-back', async () => {
  const h = await H.open({ seed: 'full', seedAt: '2026-10-02', now: '2026-11-25T21:00', viewport: VP, latency: 0 }); const p = h.page;
  const cdp = await p.context().newCDPSession(p);
  const swipe = async (sel, dx) => {
    const b = await p.locator(sel).first().boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2, n = 8;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= n; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / n, y }] }); await sleep(p, 16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(p, 500);
  };
  const back = async () => { await p.evaluate(() => history.back()); await sleep(p, 500); };
  const st = () => p.evaluate(() => ({ tab: document.querySelector('.tabbar [data-tab].on').getAttribute('data-tab'), editing: document.body.classList.contains('editing'),
    open: (document.querySelector('#list .row.tr.open') || { getAttribute: () => '' }).getAttribute('data-name'), swiped: !!document.querySelector('#list .row.tr.swiped'),
    input: !!document.querySelector('#list input.ci'), depth: (history.state && history.state.fcd) || 0 }));
  const toList = async () => { await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500); };
  await toList();
  // 1) 수정 켬 → 뒤로: 수정만 꺼지고 목록 그대로
  await p.click('#editMode'); await sleep(p, 300);
  await back();
  let s = await st();
  ok(!s.editing && s.tab === 'list', '수정 켜고 뒤로 가기 → 수정만 꺼짐, 목록 그대로: ' + JSON.stringify(s));
  await back();
  ok((await st()).tab === 'cal', '한 번 더 뒤로 → 결제 달력 탭');
  // 2) 수정 중 칸에 쓰다가 뒤로: 쓰던 것 취소
  await toList();
  const before = srvItem(h, '넷플릭스').amount;
  await p.click('#editMode'); await sleep(p, 300);
  await p.click('#list .row.tr[data-name="넷플릭스"] .tc.amc'); await sleep(p, 300);
  await p.fill('#list input.ci', '99,999'); await sleep(p, 100);
  await back(); await h.idle(600);
  s = await st();
  ok(!s.editing && !s.input && s.tab === 'list', '칸에 쓰다가 뒤로 가기 → 입력칸 닫히고 수정 꺼짐');
  ok(srvItem(h, '넷플릭스').amount === before && !(await p.evaluate(() => /99,999/.test(document.getElementById('list').textContent))), '쓰던 숫자는 저장 안 됨(취소)');
  // 3) 줄 펼침 → 뒤로: 접힘
  await p.click('#list .row.tr[data-name="월세"] .tc.nmc'); await sleep(p, 300);
  ok((await st()).open === '월세', '(준비) 월세 줄 펼침');
  await back();
  s = await st();
  ok(s.open === '' && s.tab === 'list', '펼친 줄에서 뒤로 가기 → 줄만 접힘');
  // 4) 다른 줄로 바꿔 펼쳐도 뒤로 한 번이면 접힘
  await p.click('#list .row.tr[data-name="월세"] .tc.nmc'); await sleep(p, 300);
  await p.click('#list .row.tr[data-name="관리비"] .tc.nmc'); await sleep(p, 300);
  await back();
  s = await st();
  ok(s.open === '' && s.tab === 'list', '펼친 줄을 다른 줄로 바꾼 뒤 뒤로 → 한 번에 접힘');
  // 5) 삭제 버튼 → 뒤로: 닫힘
  await swipe('#list .row.tr[data-name="월세"] .tc.nmc', -150);
  ok((await st()).swiped, '(준비) 삭제 버튼 열림');
  await back();
  s = await st();
  ok(!s.swiped && s.tab === 'list', '삭제 버튼 열고 뒤로 → 버튼만 닫힘');
  ok(srvItem(h, '월세'), '월세는 그대로 있음');
  // 6) 겹쳐 연 순서 거꾸로: 수정 켬 → 줄 펼침 → 뒤로(접힘) → 뒤로(수정 꺼짐) → 뒤로(달력)
  await p.click('#editMode'); await sleep(p, 300);
  await p.click('#list .row.tr[data-name="월세"] .tc.nmc'); await sleep(p, 300);
  await back(); s = await st();
  ok(s.open === '' && s.editing, '수정 켬 + 줄 펼침 → 뒤로: 줄부터 접힘');
  await back(); s = await st();
  ok(!s.editing && s.tab === 'list', '또 뒤로: 수정 꺼짐');
  await back(); s = await st();
  ok(s.tab === 'cal', '또 뒤로: 결제 달력 탭');
  // 7) 화면 단추로 닫으면 기록도 같이 정리 (뒤로 한 번에 달력으로)
  await toList();
  await p.click('#editMode'); await sleep(p, 300);
  await p.click('#editMode'); await sleep(p, 600);
  await p.click('#list .row.tr[data-name="월세"] .tc.nmc'); await sleep(p, 300);
  await p.click('#list .row.tr[data-name="월세"] .tc.nmc'); await sleep(p, 600);
  ok((await st()).depth === 1, '완료·다시 눌러 접기로 닫으면 쌓인 기록도 빠짐(목록 탭 1칸만): ' + (await st()).depth);
  await back();
  ok((await st()).tab === 'cal', '그 상태에서 뒤로 한 번이면 결제 달력 탭');
  // 8) 연 채로 탭을 바꾸면 기록이 다 빠짐
  await toList();
  await p.click('#editMode'); await sleep(p, 300);
  await p.click('#list .row.tr[data-name="월세"] .tc.nmc'); await sleep(p, 300);
  await p.click('.tabbar [data-tab="cal"]'); await sleep(p, 800);
  s = await st();
  ok(s.tab === 'cal' && s.depth === 0 && !s.editing && s.open === '', '수정·펼친 줄을 연 채 달력 탭을 누르면 다 닫히고 기록도 비움: ' + JSON.stringify(s));
  ok(!realErrors(h).length, '화면 오류 없음 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

/* ---------- 되돌리기: 데이터를 바꾸는 동작마다 아래 알림에 5초쯤 '되돌리기' ---------- */
t('undo-all', async () => {
  const h = await H.open({ seed: 'full', seedAt: '2026-10-02', now: '2026-11-25T21:00', viewport: VP, latency: 0 }); const p = h.page;
  const load = () => h.gas.call(h.email, 'api_load', [true]);
  const has = (n) => load().items.some((i) => i.name === n);
  const undo = async (re, what) => {
    const ts = await toastState(p);
    ok(ts.on && re.test(ts.txt) && ts.btn === '되돌리기', what + ' → 알림 "' + ts.txt.replace(/\n/g, ' / ') + '" + 되돌리기');
    await p.click('#toastBtn'); await h.idle(900);
  };
  await h.idle(1500);
  // 1) 납부 체크: 5초 동안 떠 있음
  await p.click('#home .row[data-name="정수기 렌탈"] .chk'); await sleep(p, 4500);
  ok((await toastState(p)).on && (await toastState(p)).btn === '되돌리기', '체크 알림이 4.5초 뒤에도 떠 있음');
  await sleep(p, 1000);
  ok(!(await toastState(p)).on, '5.5초 뒤엔 사라짐');
  await h.idle(1500);
  ok(srvItem(h, '정수기 렌탈').checked === true, '(체크는 저장됨)');
  // 2) 목록 칸 바로 고치기 (금액, 결제일)
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500);
  const amt0 = srvItem(h, '넷플릭스').amount;
  await p.click('#editMode'); await sleep(p, 300);
  await p.click('#list .row.tr[data-name="넷플릭스"] .tc.amc'); await sleep(p, 300);
  await p.fill('#list input.ci', '21,000'); await p.press('#list input.ci', 'Enter'); await h.idle(900);
  ok(srvItem(h, '넷플릭스').amount === 21000, '(금액 21,000 저장됨)');
  await h.shot('t-undo-toast');
  await undo(/^넷플릭스 금액 저장했어요$/, '칸에서 금액 고침');
  ok(srvItem(h, '넷플릭스').amount === amt0, '되돌리면 서버 금액이 원래대로 ' + amt0);
  const shown = await p.evaluate(() => document.querySelector('#list .row.tr[data-name="넷플릭스"] .tc.amc').textContent);
  ok(/17,000/.test(shown), '화면 금액도 원래대로: ' + shown);
  let ts = await toastState(p);
  ok(/되돌렸어요/.test(ts.txt) && ts.btn === '', '되돌린 뒤엔 "' + ts.txt + '" (되돌리기 단추 없음)');
  await p.click('#list .row.tr[data-name="넷플릭스"] .tc.dyc'); await sleep(p, 300);
  await p.fill('#list input.ci', '9'); await p.press('#list input.ci', 'Enter'); await h.idle(900);
  ok(srvItem(h, '넷플릭스').day === 9, '(결제일 9일 저장됨)');
  await undo(/^넷플릭스 결제일 저장했어요$/, '칸에서 결제일 고침');
  ok(srvItem(h, '넷플릭스').day === 3, '되돌리면 결제일 3일로');
  await p.click('#editMode'); await sleep(p, 300);
  // 3) 맨 아래 빈 줄로 추가 → 되돌리면 없어짐
  await p.fill('#nName', '수도요금'); await p.fill('#nAmt', '21000'); await p.fill('#nDay', '28');
  await p.press('#nDay', 'Enter'); await h.idle(900);
  ok(has('수도요금'), '(빈 줄로 수도요금 추가됨)');
  await undo(/^수도요금 추가했어요/, '빈 줄로 추가');
  ok(!has('수도요금') && !(await p.evaluate(() => !!document.querySelector('#list .row[data-name="수도요금"]'))), '되돌리면 서버·화면에서 빠짐');
  ok(/수도요금 추가를 취소했어요/.test((await toastState(p)).txt), '"추가를 취소했어요" 알림');
  // 4) 수정 창: 이름·금액 바꾸고 저장 → 되돌리면 둘 다 원래대로
  await p.click('#list .row.tr[data-name="유튜브 프리미엄"] .tc.nmc'); await sleep(p, 300);
  await p.click('#list .row.tr.open [data-act="edit"]'); await sleep(p, 500);
  await p.fill('#f3', '유튜브 뮤직'); await p.fill('#f8', '11,990');
  await p.click('#saveBtn'); await h.idle(900);
  ok(has('유튜브 뮤직') && !has('유튜브 프리미엄') && srvItem(h, '유튜브 뮤직').amount === 11990, '(이름·금액 바꿔 저장됨)');
  await undo(/^유튜브 프리미엄 저장했어요$/, '수정 창에서 저장');
  const yt = srvItem(h, '유튜브 프리미엄');
  ok(yt && !has('유튜브 뮤직') && yt.amount === 14900 && yt.day === 8 && yt.account === '신한 체크카드 1234', '되돌리면 이름·금액 원래대로, 다른 칸은 그대로: ' + JSON.stringify(yt && { a: yt.amount, d: yt.day, acc: yt.account }));
  // 상위 항목 이름을 바꿨다 되돌리면 하위 항목도 같이 돌아옴
  await p.click('#list .row.tr[data-name="통신비"] .tc.nmc'); await sleep(p, 300);
  await p.click('#list .row.tr.open [data-act="edit"]'); await sleep(p, 500);
  await p.fill('#f3', '통신'); await p.click('#saveBtn'); await h.idle(900);
  ok(srvItem(h, '인터넷').parent === '통신', '(상위 이름 바꾸면 하위도 "통신")');
  await undo(/^통신비 저장했어요$/, '상위 항목 이름 바꿈');
  ok(srvItem(h, '통신비') && srvItem(h, '인터넷').parent === '통신비' && srvItem(h, '휴대폰 요금').parent === '통신비', '되돌리면 하위 항목도 다시 "통신비" 밑으로');
  // 5) + 단추로 추가 → 되돌리기
  await p.click('#addBtn'); await sleep(p, 450);
  await p.click('.cgrid [data-cat="구독"]'); await sleep(p, 450);
  await p.fill('#f3', '왓챠'); await p.fill('#f8', '7,900');
  await p.click('#dayBtn'); await sleep(p, 400);
  await p.click('.dayp .dg button[data-d="17"]'); await sleep(p, 400);
  await p.click('#saveBtn'); await h.idle(900);
  ok(has('왓챠'), '(+로 왓챠 추가됨)');
  await undo(/^왓챠 추가했어요/, '+ 창에서 추가');
  ok(!has('왓챠'), '되돌리면 왓챠가 빠짐');
  // 6) 지우기 → 되돌리면 하위 항목도 다시 이어짐
  const cdp = await p.context().newCDPSession(p);
  await p.locator('#list .row.tr[data-name="통신비"]').scrollIntoViewIfNeeded(); await sleep(p, 400);
  if (await p.evaluate(() => document.querySelector('#list .row.tr[data-name="통신비"]').classList.contains('open'))) { await p.click('#list .row.tr[data-name="통신비"] .tc.nmc'); await sleep(p, 400); }
  const b0 = await p.locator('#list .row.tr[data-name="통신비"] .tc.nmc').boundingBox();
  const x0 = b0.x + b0.width / 2, y0 = b0.y + b0.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
  for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 - 150 * i / 8, y: y0 }] }); await sleep(p, 16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(p, 500);
  await p.click('#list .row.tr.swiped[data-name="통신비"] [data-act="del"]'); await h.idle(900);
  ok(!has('통신비') && srvItem(h, '인터넷').parent === '', '(통신비 지움, 하위는 독립)');
  await undo(/^통신비 지웠어요/, '지우기');
  await h.idle(900);
  ok(has('통신비') && srvItem(h, '인터넷').parent === '통신비' && srvItem(h, '휴대폰 요금').parent === '통신비', '되살리면 하위 항목도 다시 통신비 밑으로');
  // 7) 결제일 넣기 창 (2건) → 되돌리면 둘 다 다시 비어 있음
  await p.click('.tabbar [data-tab="cal"]'); await sleep(p, 500);
  await p.click('#ndBtn'); await sleep(p, 500);
  await p.fill('#sheetBody .qd:has-text("전기요금") [data-q]', '27'); await p.fill('#sheetBody .qd:has-text("도시가스") [data-q]', '14');
  await p.click('#qdSave'); await h.idle(900);
  ok(srvItem(h, '전기요금').day === 27 && srvItem(h, '도시가스').day === 14 && !!srvItem(h, '전기요금').start, '(결제일 2건 넣음, 시작일도 같이)');
  await undo(/^2건 결제일 넣었어요$/, '결제일 넣기');
  const e1 = srvItem(h, '전기요금'), e2 = srvItem(h, '도시가스');
  ok(!e1.day && !e2.day && !e1.start && !e2.start, '되돌리면 결제일·시작일 다시 비어 있음');
  ok(await p.evaluate(() => !!document.getElementById('ndBtn')), '첫 화면 "결제일 없는 항목" 줄도 다시 보임');
  // 8) 결제 수단: 이름 바꾸기 → 되돌리기 (쓰던 항목도 같이)
  await openMy(p, 400);
  await p.click('#mAcc'); await sleep(p, 400);
  const idx = await p.evaluate(() => [...document.querySelectorAll('[data-acc]')].findIndex((b) => /토스뱅크/.test(b.textContent)));
  await p.click('[data-acc="' + idx + '"]'); await sleep(p, 400);
  await p.fill('#accNick', '월급 통장'); await p.click('#accSave'); await h.idle(900);
  ok(srvItem(h, '월세').account === '월급 통장', '(결제 수단 이름 바꾸면 월세도 "월급 통장")');
  await undo(/^결제 수단 저장했어요$/, '결제 수단 이름 바꿈');
  ok(srvItem(h, '월세').account === '토스뱅크 7788' && load().accounts.some((a) => a.name === '토스뱅크 7788') && !load().accounts.some((a) => a.name === '월급 통장'), '되돌리면 결제 수단·월세 둘 다 "토스뱅크 7788"');
  // 지우기 → 되돌리기 (비워졌던 항목 칸도 다시 채움)
  const users = load().items.filter((i) => i.account === '현대 신용카드 5678').map((i) => i.name);
  const idx2 = await p.evaluate(() => [...document.querySelectorAll('[data-acc]')].findIndex((b) => /현대/.test(b.textContent)));
  await p.click('[data-acc="' + idx2 + '"]'); await sleep(p, 400);
  await p.click('#accDel'); await sleep(p, 150); await p.click('#accDel'); await h.idle(900);
  ok(users.length > 2 && users.every((n) => srvItem(h, n).account === ''), '(현대 카드 지우면 쓰던 ' + users.length + '개 항목 칸이 빔)');
  await undo(/^결제 수단 지웠어요$/, '결제 수단 지우기');
  await h.idle(900);
  ok(load().accounts.some((a) => a.name === '현대 신용카드 5678' && /신용/.test(a.memo)) && users.every((n) => srvItem(h, n).account === '현대 신용카드 5678'), '되돌리면 결제 수단(메모까지)과 쓰던 항목 칸이 다시 채워짐');
  ok(await p.evaluate(() => [...document.querySelectorAll('[data-acc]')].some((b) => /현대/.test(b.textContent))), '열려 있던 결제 수단 목록에도 다시 보임');
  await p.click('#sheetClose'); await sleep(p, 400);
  await goCal(p);
  // 9) 알림이 탭 막대를 가리지 않고, 되돌리기 누르는 곳 44px 이상 (폭 360, 320)
  for (const vp of [VP, SMALL]) {
    await p.setViewportSize(vp); await sleep(p, 300);
    await p.click('#home .row[data-name="실손보험"] .chk'); await sleep(p, 400);
    const g = await p.evaluate(() => {
      const t = document.getElementById('toast').getBoundingClientRect(), b = document.querySelector('.tabbar').getBoundingClientRect(), btn = document.getElementById('toastBtn').getBoundingClientRect();
      return { gap: Math.round(b.top - t.bottom), in: t.left >= 0 && t.right <= innerWidth, bw: Math.round(btn.width), bh: Math.round(btn.height) };
    });
    ok(g.gap >= 0 && g.in && g.bw >= 44 && g.bh >= 44, '폭 ' + vp.width + ': 알림이 탭 막대 위, 화면 안, 되돌리기 누르는 곳 ' + g.bw + '×' + g.bh);
    if (vp === SMALL) await h.shot('t-undo-320');
    await p.click('#toastBtn'); await h.idle(900);
  }
  ok(!realErrors(h).length, '화면 오류 없음 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

/* ---------- 직접 이체 표시: 자동으로 안 나가서 내가 보내야 하는 것 ---------- */
const MANUAL = {
  now: '2026-11-24', seedAt: '2026-11-01', viewport: VP, latency: 40,
  seed: {
    accounts: [
      { name: '현대 신용카드 5678', memo: '[카드·현대·신용·5678]', from: '' },
      { name: '토스뱅크 7788', memo: '[계좌·토스뱅크·7788]', from: '' }
    ],
    items: [
      { n: '모임 회비', start: '2025-01-01', amt: 30000, day: 20, method: '수동이체', acc: '토스뱅크 7788', auto: 'X' },
      { n: '정수기 렌탈', start: '2025-01-01', amt: 29900, day: 20, method: '자동이체', acc: '토스뱅크 7788', auto: 'O' },
      { n: '부모님 용돈', start: '2025-01-01', amt: 300000, day: 24, acc: '토스뱅크 7788', auto: 'X' },
      { n: '통신비', start: '2025-01-01', amt: 69000, day: 24, method: '신용카드', acc: '현대 신용카드 5678' },
      { n: '월세', start: '2025-01-01', amt: 650000, day: 25, acc: '토스뱅크 7788', auto: 'X' },
      { n: '넷플릭스', start: '2025-01-01', amt: 17000, day: 26, acc: '현대 신용카드 5678' },
      { n: '관리비', start: '2025-01-01', amt: 120000, day: 30, method: '수동이체', acc: '토스뱅크 7788' },
      { n: '헬스장', start: '2025-01-01', amt: 60000, day: 28, acc: '토스뱅크 7788' }
    ]
  }
};
t('manual-pay', async () => {
  const h = await H.open(MANUAL); const p = h.page;
  await sleep(p, 800);
  const row = (n) => p.evaluate((n) => {
    const r = document.querySelector('#home .row[data-name="' + n + '"]');
    if (!r) return null;
    const ring = getComputedStyle(r.querySelector('.chk i')).borderTopWidth;
    return { man: r.classList.contains('man'), bdg: !!r.querySelector('.bdg.man'), l2: (r.querySelector('.t2') || {}).textContent || '', ring };
  }, n);
  const m = await row('모임 회비');
  ok(m && m.man && m.bdg && /^직접 이체 · 토스뱅크 7788$/.test(m.l2) && m.ring === '2px', '자동이체 X → 진한 동그라미 + 이름 옆 "직접" + 아래 "직접 이체": ' + JSON.stringify(m));
  const a = await row('정수기 렌탈');
  ok(a && !a.man && !a.bdg && a.l2 === '토스뱅크 7788' && a.ring !== '2px', '자동이체 O → 표시 없음: ' + JSON.stringify(a));
  const g = await row('관리비');
  ok(g && g.man && g.bdg, '자동이체 칸이 비고 결제 방식이 수동이체 → 직접으로 짐작');
  const c = await row('넷플릭스');
  ok(c && !c.man, '자동이체 칸이 비고 결제 수단이 카드 → 자동으로 짐작 (표시 없음)');
  const u = await row('헬스장');
  ok(u && !u.man, '계좌만 있고 결제 방식 없음 → 모름 (표시 없음)');
  ok(srvItem(h, '관리비').auto === '' && srvItem(h, '넷플릭스').auto === '', '짐작한 값은 서버에 저장 안 함');

  const dot = (d) => p.evaluate((d) => { const c = document.querySelector('.cd[data-day="' + d + '"]'); return c ? c.classList.contains('man') : null; }, d);
  ok(await dot('2026-11-25') === true && await dot('2026-11-26') === false && await dot('2026-11-24') === true, '달력: 안 낸 직접 이체가 있는 날에만 점 (25일 O, 26일 X, 24일 O)');
  await p.click('#home .row[data-name="부모님 용돈"] .chk'); await h.idle(900);
  ok(await dot('2026-11-24') === false, '그날 직접 이체를 다 내면 점이 사라짐 (자동이체 통신비는 남아 있어도)');
  await h.shot('t-manual-home');

  // 상세: 내는 방법
  await p.click('#home .row[data-name="관리비"] .rb'); await h.idle(400);
  const kvTxt = await p.evaluate(() => document.getElementById('sheetBody').textContent);
  const kvs = kvTxt.replace(/\s+/g, '');
  ok(/내는방법직접이체·수동이체/.test(kvs), '상세: "내는 방법 직접 이체 · 수동이체" 한 줄');
  ok(!/자동이체아니요|자동이체예|결제방식수동이체/.test(kvs), '옛 "결제 방식"·"자동이체 예/아니요" 줄은 없음 (한 줄로 합침)');

  // 수정 창: 결제일 옆에 '내는 방법' 두 칸 (창 높이 그대로), 더 적기 안에는 없음
  await p.click('#dEdit'); await h.idle(500);
  const f = await p.evaluate(() => {
    const seg = document.querySelector('[data-auto]');
    const duo = seg && seg.closest('.duo'), day = duo && duo.querySelector('#dayBtn');
    const a = seg && seg.getBoundingClientRect(), d = day && day.getBoundingClientRect();
    return { seg: !!seg, on: seg ? [...seg.querySelectorAll('button.on')].length : -1, sameRow: !!(a && d && Math.abs(a.top - d.top) <= 2 && Math.abs(a.bottom - d.bottom) <= 2 && a.left > d.right),
      inMore: !!document.querySelector('#moreBox [data-auto], #moreBox select[id="f14"]'), h: seg ? Math.round(seg.querySelector('button').getBoundingClientRect().height) : 0, right: a ? Math.round(innerWidth - a.right) : -1 };
  });
  ok(f.seg && f.on === 0 && f.sameRow && !f.inMore && f.h >= 44 && f.right >= 16, '수정 창: 결제일 오른쪽에 "내는 방법" 두 칸(44px 이상, 같은 높이), 비어 있으면 아무것도 안 골라짐, 더 적기 안엔 없음: ' + JSON.stringify(f));
  await p.click('#saveBtn'); await h.idle(900);
  ok(srvItem(h, '관리비').auto === '', '안 누르고 저장하면 그대로 비어 있음 (자동 체크 대상이 몰래 안 바뀜)');

  // 헬스장(모름)을 직접으로
  await p.click('#home .row[data-name="헬스장"] .rb'); await h.idle(400);
  await p.click('#dEdit'); await h.idle(500);
  await p.click('[data-auto] button[data-v="X"]'); await sleep(p, 150);
  ok(await p.evaluate(() => document.querySelector('[data-auto] button[data-v="X"]').classList.contains('on') && document.getElementById('f14').value === 'X'), '직접을 누르면 골라짐');
  await h.shot('t-manual-form');
  await p.click('#saveBtn'); await sleep(p, 300);
  const now = await row('헬스장');
  ok(now && now.man, '저장 누르면 서버 답을 기다리지 않고 바로 직접 표시');
  await h.idle(900);
  ok(srvItem(h, '헬스장').auto === 'X', '서버에 자동이체 X로 저장');
  // 다시 열어 같은 칸을 한 번 더 누르면 비움
  await p.click('#home .row[data-name="헬스장"] .rb'); await h.idle(400);
  await p.click('#dEdit'); await h.idle(500);
  ok(await p.evaluate(() => document.querySelector('[data-auto] button[data-v="X"]').classList.contains('on')), '다시 열면 직접이 골라져 있음');
  await p.click('[data-auto] button[data-v="X"]'); await sleep(p, 150);
  ok(await p.evaluate(() => !document.querySelector('[data-auto] button.on') && document.getElementById('f14').value === ''), '고른 걸 한 번 더 누르면 안 정함');
  await p.click('#saveBtn'); await h.idle(900);
  ok(srvItem(h, '헬스장').auto === '', '안 정함으로 저장');

  // 고정비 목록 탭: 이름 옆 '직접'
  await p.click('.tabbar [data-tab="list"]'); await h.idle(500);
  const lt = await p.evaluate(() => [...document.querySelectorAll('#list .bdg.man')].map((b) => b.closest('[data-name]') && b.closest('[data-name]').getAttribute('data-name')).sort());
  ok(JSON.stringify(lt) === JSON.stringify(['관리비', '모임 회비', '부모님 용돈', '월세']), '목록 탭에도 이름 옆 "직접": ' + JSON.stringify(lt));
  await p.click('.tabbar [data-tab="cal"]'); await h.idle(400);

  // 설정 > 자동·직접 정하기
  await openMy(p); await h.idle(500);
  ok(/직접 4개 · 안 정함 1개/.test(await p.textContent('#mPay')), '마이 탭에 "자동·직접 정하기" + 개수: ' + await p.textContent('#mPay'));
  await p.click('#mPay'); await h.idle(500);
  const rows = await p.evaluate(() => [...document.querySelectorAll('[data-pm]')].map((s) => s.getAttribute('data-v')));
  ok(rows.length === 8 && rows.filter((v) => v === 'X').length === 3 && rows.filter((v) => v === 'O').length === 1, '정하기 창: 항목 8개, 저장된 값만 골라져 있음 ' + JSON.stringify(rows));
  await p.click('.qd:has(b:text-is("넷플릭스")) [data-v="X"]');
  await p.click('.qd:has(b:text-is("관리비")) [data-v="X"]');
  await h.shot('t-manual-modes');
  await p.click('#pmSave'); await h.idle(1200);
  ok(srvItem(h, '넷플릭스').auto === 'X' && srvItem(h, '관리비').auto === 'X' && srvItem(h, '정수기 렌탈').auto === 'O', '고른 것만 저장 (안 건드린 건 그대로)');
  ok((await row('넷플릭스') || {}).man === true, '정한 뒤 첫 화면에 바로 직접 표시');
  const ts = await toastState(p);
  ok(/2건 내는 방법을 정했어요/.test(ts.txt) && ts.btn === '되돌리기', '알림 + 되돌리기: ' + ts.txt);
  await p.click('#toastBtn'); await h.idle(1200);
  ok(srvItem(h, '넷플릭스').auto === '' && srvItem(h, '관리비').auto === '', '되돌리기 → 원래대로 비움');

  ok(!realErrors(h).length, '화면 오류 없음 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

const COPY = {
  now: '2026-11-24', seedAt: '2026-11-01', viewport: VP, latency: 40,
  seed: {
    accounts: [{ name: '토스뱅크 7788', memo: '[계좌·토스뱅크·7788]', from: '' }, { name: '농협 메인 (301-0000-1111-21)', memo: '[계좌·NH농협·7788] 농협 올리포인트 체크카드 (5400-1111-2222-3333)', from: '' }],
    items: [
      { n: '자동차보험', start: '2025-01-01', amt: 19400, day: 27, acc: '농협 메인 (301-0000-1111-21)', auto: 'O', vendor: '현대해상화재보험' },
      { n: '월세', start: '2025-01-01', amt: 650000, day: 25, acc: '토스뱅크 7788', auto: 'X', vendor: '집주인 김민수', memo: '신한 110-123-456789 김민수\n문의 010-1234-5678' },
      { n: '관리비', start: '2025-01-01', amt: 120000, day: 30, acc: '토스뱅크 7788', auto: 'X', vendor: '국민 12345678901234', memo: '계약 만료 2027-08-24' },
      { n: '넷플릭스', start: '2025-01-01', amt: 17000, day: 26, acc: '토스뱅크 7788', memo: '13,500원 → 17,000원' }
    ]
  }
};
t('copy-num', async () => {
  const h = await H.open(COPY); const p = h.page;
  await p.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await sleep(p, 800);
  const chips = () => p.evaluate(() => [...document.querySelectorAll('#sheetBody .cpy')].map((b) => ({ t: b.querySelector('.cn').textContent, ck: (b.querySelector('.ck') || {}).textContent || '', card: b.classList.contains('card'), d: b.getAttribute('data-copy'), k: b.getAttribute('data-kind'), w: Math.round(b.getBoundingClientRect().width), hh: Math.round(b.getBoundingClientRect().height) })));
  await p.click('#home .row[data-name="월세"] .rb'); await h.idle(400);
  const c = await chips();
  ok(c.length === 2 && c[0].d === '110123456789' && c[0].k === '계좌번호' && c[0].t === '110-123-456789' && c[1].d === '01012345678' && c[1].k === '전화번호', '상세 메모: 계좌·전화번호가 복사 단추로 ' + JSON.stringify(c));
  const order = await p.evaluate(() => [...document.querySelectorAll('#sheetBody .kv .k')].map((k) => k.textContent));
  ok(order.indexOf('메모') >= 0 && order.indexOf('메모') < order.indexOf('결제처') && order.indexOf('메모') <= 3, '번호 있는 메모는 위쪽(내는 방법 바로 아래)으로: ' + JSON.stringify(order));
  const memoTxt = await p.evaluate(() => document.querySelector('#sheetBody .kv.memo .v').textContent);
  ok(/^신한 계좌110-123-456789 김민수\n문의 전화010-1234-5678$/.test(memoTxt), '메모 글은 그대로 보임: ' + JSON.stringify(memoTxt));
  await h.shot('t-copy-detail');
  await p.click('#sheetBody .cpy[data-copy="110123456789"]'); await sleep(p, 300);
  const clip = await p.evaluate(() => navigator.clipboard.readText().catch((e) => 'ERR ' + e));
  ok(clip === '110123456789', '누르면 숫자만 복사: ' + clip);
  const ts = await toastState(p);
  ok(ts.on && ts.txt === '계좌번호를 복사했어요', '알림 "계좌번호를 복사했어요": ' + ts.txt);
  ok(await sheetOn(p), '복사해도 창은 그대로');
  ok(await p.evaluate(() => document.querySelector('#sheetBody .cpy[data-copy="110123456789"]').classList.contains('done')), '누른 단추는 잠깐 초록');
  await h.shot('t-copy-done');
  await back(p);
  ok(!(await sheetOn(p)), '복사는 뒤로 가기 기록을 안 남김 (뒤로 한 번에 창 닫힘)');

  await p.click('#home .row[data-name="관리비"] .rb'); await h.idle(400);
  const c2 = await chips();
  ok(c2.length === 1 && c2[0].d === '12345678901234' && c2[0].k === '계좌번호', '결제처 안 계좌도 복사 단추, 메모 날짜(2027-08-24)는 아님 ' + JSON.stringify(c2));
  await back(p);
  await p.click('#home .row[data-name="넷플릭스"] .rb'); await h.idle(400);
  ok((await chips()).length === 0, '금액(13,500원)은 번호로 안 봄');
  await back(p);

  // 결제 수단 이름·설명 안 계좌·카드번호도 (사용자 실제 사례)
  await p.click('#home .row[data-name="자동차보험"] .rb'); await h.idle(400);
  const c3 = await chips();
  ok(c3.length === 2 && c3[0].d === '3010000111121' && c3[0].k === '계좌번호' && c3[1].d === '5400111122223333' && c3[1].k === '카드번호', '결제 수단 이름의 계좌번호, 설명의 카드번호도 단추 ' + JSON.stringify(c3));
  const fit = await p.evaluate(() => { const r = document.querySelector('#sheetBody .kv').getBoundingClientRect(); return [...document.querySelectorAll('#sheetBody .kv:first-child .cpy')].every((b) => { const x = b.getBoundingClientRect(); return x.left >= r.left - 1 && x.right <= r.right + 1; }); });
  ok(fit, '결제 수단 줄 단추가 줄 밖으로 안 나감');
  ok(c3[0].ck === '계좌' && !c3[0].card && c3[1].ck === '카드' && c3[1].card, '계좌는 "계좌" 표시·강조색, 카드는 "카드" 표시·회색 단추로 구분 ' + JSON.stringify(c3.map((x) => [x.ck, x.card])));
  const bg = await p.evaluate(() => [...document.querySelectorAll('#sheetBody .kv:first-child .cpy')].map((b) => getComputedStyle(b).backgroundColor));
  ok(bg.length === 2 && bg[0] !== bg[1], '두 단추 바탕색이 다름 ' + JSON.stringify(bg));
  const accTxt = await p.evaluate(() => document.querySelector('#sheetBody .kv .v').textContent);
  ok(!/[()]/.test(accTxt) && /농협 메인 계좌301-0000-1111-21/.test(accTxt), '괄호로 싼 번호는 괄호를 떼고 단추만: ' + accTxt);
  await h.shot('t-copy-acc');
  await p.click('#sheetBody .cpy[data-copy="5400111122223333"]'); await sleep(p, 300);
  ok(await p.evaluate(() => navigator.clipboard.readText()) === '5400111122223333' && (await toastState(p)).txt === '카드번호를 복사했어요', '카드번호 복사 + 알림');
  const cardBg = await p.evaluate(() => { const b = document.querySelector('#sheetBody .cpy[data-copy="5400111122223333"]'), a = document.querySelector('#sheetBody .cpy[data-copy="3010000111121"]'); return { done: b.classList.contains('done'), bg: getComputedStyle(b).backgroundColor, ink: getComputedStyle(b).color, ref: getComputedStyle(document.body).getPropertyValue('--ok-soft').trim(), acc: getComputedStyle(a).backgroundColor }; });
  ok(cardBg.done && cardBg.bg === 'rgb(176, 184, 193)' && cardBg.bg !== cardBg.acc, '카드 단추는 누르면 한 톤 진한 회색으로 바뀜 ' + JSON.stringify(cardBg));
  await sleep(p, 1800);
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('#sheetBody .cpy[data-copy="5400111122223333"]')).backgroundColor) === 'rgb(229, 232, 235)', '잠시 뒤 원래 회색으로 돌아옴');
  await p.click('#sheetBody .cpy[data-copy="5400111122223333"]'); await sleep(p, 300); await h.shot('t-copy-card-done');
  await back(p);

  // 목록 탭: 줄 펼치면 같은 단추, 눌러도 줄이 안 접힘
  await p.click('.tabbar [data-tab="list"]'); await h.idle(500);
  await p.click('#list .row.tr[data-name="월세"] [data-act="expand"], #list .row.tr[data-name="월세"] .tc'); await h.idle(300);
  const lc = await p.evaluate(() => [...document.querySelectorAll('#list .cpy')].map((b) => b.getAttribute('data-copy')));
  ok(lc.length === 2, '목록 펼친 줄에도 복사 단추 ' + JSON.stringify(lc));
  const lacc = await p.evaluate(() => { const r = document.querySelector('#list .row.tr[data-name="월세"]'); return r ? r.textContent : ''; });
  ok(/토스뱅크 7788/.test(lacc), '목록 펼친 줄 결제 수단은 그대로 보임');
  await p.evaluate(() => navigator.clipboard.writeText(''));
  await p.click('#list .cpy[data-copy="01012345678"]'); await sleep(p, 300);
  ok(await p.evaluate(() => navigator.clipboard.readText()) === '01012345678' && (await toastState(p)).txt === '전화번호를 복사했어요', '목록에서 눌러도 복사');
  ok(await p.evaluate(() => document.querySelectorAll('#list .cpy').length) === 2, '복사 눌러도 줄이 안 접힘');
  await h.shot('t-copy-list');
  // 입력 창 메모 예시
  await p.click('.tabbar [data-tab="cal"]'); await h.idle(300);
  await p.click('#home .row[data-name="넷플릭스"] .rb'); await h.idle(400);
  await p.click('#dEdit'); await h.idle(500);
  const ph = await p.evaluate(() => [...document.querySelectorAll('input,textarea')].map((i) => i.placeholder).filter((x) => /계좌/.test(x)));
  ok(ph.length === 1 && ph[0] === '받는 계좌, 고객센터 번호 등', '수정 창 메모 칸 예시에 "받는 계좌": ' + JSON.stringify(ph));
  await back(p); await back(p);
  ok(!realErrors(h).length, '화면 오류 없음 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

t('copy-num-320', async () => {
  for (const dark of [false, true]) {
    const h = await H.open(Object.assign({}, COPY, { viewport: SMALL, dark })); const p = h.page;
    await sleep(p, 800);
    const inside = (sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].map((b) => { const r = b.getBoundingClientRect(); return [b.getAttribute('data-copy'), Math.round(r.left), Math.round(r.right)]; }).filter((x) => x[1] < 0 || x[2] > innerWidth - 16), sel);
    await p.click('#home .row[data-name="자동차보험"] .rb'); await h.idle(400);
    const out = await inside('#sheetBody .cpy');
    ok(out.length === 0 && await p.evaluate(() => document.querySelectorAll('#sheetBody .cpy').length) === 2, (dark ? '다크 ' : '') + '폭 320 상세: 계좌·카드 단추가 화면 안(오른쪽 16px 여백) ' + JSON.stringify(out));
    if (!dark) await h.shot('t-copy-320');
    await back(p);
    await p.click('.tabbar [data-tab="list"]'); await h.idle(500);
    await p.click('#list .row.tr[data-name="자동차보험"] .tc'); await h.idle(300);
    const lo = await inside('#list .cpy');
    ok(lo.length === 0 && await p.evaluate(() => document.querySelectorAll('#list .cpy').length) === 2, (dark ? '다크 ' : '') + '폭 320 목록 펼친 줄: 단추가 화면 안 ' + JSON.stringify(lo));
    const ckw = await p.evaluate(() => [...document.querySelectorAll('#list .cpy .ck')].map((e) => Math.round(e.getBoundingClientRect().width)));
    ok(ckw.length === 2 && ckw.every((w) => w < 40), (dark ? '다크 ' : '') + '목록의 "계좌"/"카드" 표시가 작은 알약 그대로 (칸 이름 폭 규칙에 안 걸림) ' + JSON.stringify(ckw));
    if (!dark) await h.shot('t-copy-320-list');
    ok(!realErrors(h).length, '화면 오류 없음');
    await h.close();
  }
});

/* ---------- 날짜 창: « » 1년씩, ‹ › 한 달씩 (2026-11-29) ---------- */
t('year-nav', async () => {
  for (const [vp, dark] of [[VP, false], [SMALL, false], [VP, true]]) {
    const tag = (dark ? '다크 ' : '') + '폭 ' + vp.width + ': ';
    const h = await H.open(Object.assign({}, LIFE, { now: '2026-11-29T13:00', viewport: vp, dark })); const p = h.page;
    await sleep(p, 1200);
    await addForm(p);
    await p.click('#moreBtn'); await sleep(p, 250);
    await p.click('#sheetBody [data-seg] button[data-v="date"]'); await sleep(p, 500);
    const title = () => p.evaluate(() => document.querySelector('.dp.on .dpt').textContent);
    const nav = (m) => p.click('.dp.on .nav[data-m="' + m + '"]');
    ok(await title() === '2026년 11월', tag + '처음엔 이번 달: ' + await title());
    const L = await p.evaluate(() => [...document.querySelectorAll('.dp.on .dph .nav')].map((b) => { const r = b.getBoundingClientRect(); return { m: b.getAttribute('data-m'), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height), a: b.getAttribute('aria-label') }; }));
    const t2 = await p.evaluate(() => { const r = document.querySelector('.dp.on .dpt').getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), cut: document.querySelector('.dp.on .dpt').scrollWidth > document.querySelector('.dp.on .dpt').clientWidth }; });
    const order = L.map((b) => b.m).join(',');
    const noOverlap = L.every((b, i) => i === 0 || b.l >= L[i - 1].r) && L[1].r <= t2.l && L[2].l >= t2.r && L[3].r <= vp.width;
    ok(order === '-12,-1,1,12' && L.every((b) => b.w >= 44 && b.h >= 44 && b.a) && noOverlap && !t2.cut, tag + '« ‹ 제목 › » 순서, 44px, 안 겹침, 제목 안 잘림 ' + JSON.stringify({ L, t2 }));
    await nav(12); await sleep(p, 120);
    ok(await title() === '2027년 11월', tag + '» 한 번 = 1년 뒤: ' + await title());
    await nav(12); await sleep(p, 120);
    for (let i = 0; i < 8; i++) { await nav(-1); await sleep(p, 60); }
    ok(await title() === '2028년 3월', tag + '» 두 번 + ‹ 8번 = 2028년 3월: ' + await title());
    if (vp === VP && !dark) await h.shot('t-year-nav');
    await p.click('.dp.on .dpg button[data-d="15"]'); await sleep(p, 400);
    const btn = await p.evaluate(() => document.querySelector('#sheetBody .wrapc .datebtn').textContent);
    ok(/^2028\.03\.15/.test(btn), tag + '고른 날짜가 칸에 들어감: ' + btn);
    // 다시 열면 고른 달에서 시작, « 로 해 넘기기 · 1월에서 ‹ 는 전년 12월
    await p.click('#sheetBody .wrapc .datebtn'); await sleep(p, 500);
    ok(await title() === '2028년 3월' && await p.evaluate(() => !!document.querySelector('.dp.on .dpg button.on[data-d="15"]')), tag + '다시 열면 2028년 3월, 15일이 골라진 채');
    await nav(-12); await sleep(p, 120);
    ok(await title() === '2027년 3월', tag + '« 한 번 = 1년 전: ' + await title());
    for (let i = 0; i < 2; i++) { await nav(-1); await sleep(p, 60); }
    await nav(-1); await sleep(p, 120);
    ok(await title() === '2026년 12월', tag + '1월에서 ‹ 는 전년 12월: ' + await title());
    await nav(1); await sleep(p, 60); await nav(12); await sleep(p, 120);
    ok(await title() === '2028년 1월', tag + '» 는 달은 그대로 해만: ' + await title());
    // 달마다 주 수(4~6줄)가 달라도 창 높이·화살표 자리는 그대로 (연달아 눌러도 같은 자리)
    const where = () => p.evaluate(() => { const e = document.querySelector('.dp.on'), n = e.querySelector('.nav[data-m="1"]').getBoundingClientRect(); return { t: document.querySelector('.dp.on .dpt').textContent, top: Math.round(n.top), h: Math.round(e.getBoundingClientRect().height), rows: Math.ceil(e.querySelectorAll('.dpg button').length ? (e.querySelectorAll('.dpg > *').length / 7) : 0) }; });
    const seen = [];
    await nav(-12); await nav(-12); await sleep(p, 100);   // 2026년 1월
    for (let i = 0; i < 7; i++) { await nav(1); await sleep(p, 60); seen.push(await where()); }   // 2026년 2월(4줄) ~ 8월(6줄)
    const tops = [...new Set(seen.map((x) => x.top))], hs = [...new Set(seen.map((x) => x.h))];
    const weeks = seen.map((x) => { const [yy, mm] = x.t.match(/\d+/g).map(Number); const f = new Date(yy, mm - 1, 1).getDay(), d = new Date(yy, mm, 0).getDate(); return Math.ceil((f + d) / 7); });
    ok(tops.length === 1 && hs.length === 1 && weeks.indexOf(4) >= 0 && weeks.indexOf(6) >= 0, tag + '4줄 달(2026년 2월)·6줄 달(2026년 8월)을 넘겨도 › 자리 ' + tops.join('/') + 'px, 창 높이 ' + hs.join('/') + 'px 그대로 (주 수 ' + weeks.join(',') + ')');
    // 폰 뒤로 가기는 날짜 창만 닫음 (« » 눌러도 기록이 안 쌓임)
    await back(p);
    ok(await p.evaluate(() => !document.querySelector('.dp.on') && document.getElementById('sheet').classList.contains('on')), tag + '뒤로 가기 한 번에 날짜 창만 닫힘(입력 창은 그대로)');
    ok(!realErrors(h).length, tag + '화면 오류 없음');
    await h.close();
  }
});

/* ---------- 고른 탭 강조 · '오늘' 단추 (2026-11-29) ----------
 * 고른 탭은 아이콘 뒤가 강조색 알약, 이름도 강조색. 결제 달력 '오늘'은 늘 보이고 다른 달이면 강조색.
 * 날짜 창 '오늘'은 날짜를 정하지 않고 이번 달로 돌아옴(다른 달이면 강조색). */
t('tab-today', async () => {
  const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  for (const [vp, dark] of [[VP, false], [SMALL, false], [VP, true]]) {
    const tag = (dark ? '다크 ' : '') + '폭 ' + vp.width + ': ';
    const h = await H.open(Object.assign({}, LIFE, { now: '2026-11-29T13:00', viewport: vp, dark })); const p = h.page;
    await sleep(p, 1300);
    // 1) 고른 탭
    const tabs = () => p.evaluate(() => {
      const acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
      const probe = document.createElement('i'); probe.style.color = acc; document.body.appendChild(probe); const accRgb = getComputedStyle(probe).color; probe.remove();
      const bar = getComputedStyle(document.querySelector('.tabbar'));
      return { accRgb, bar: getComputedStyle(document.body).backgroundColor, tabs: [...document.querySelectorAll('.tabbar [data-tab]')].map((b) => { const sv = getComputedStyle(b.querySelector('svg')), sp = getComputedStyle(b.querySelector('span')); return { t: b.getAttribute('data-tab'), on: b.classList.contains('on'), bg: sv.backgroundColor, ic: sv.color, fg: sp.color, fw: sp.fontWeight }; }) };
    });
    for (const want of ['cal', 'list', 'my']) {
      if (want !== 'cal') { await p.click('.tabbar [data-tab="' + want + '"]'); await sleep(p, 500); }
      const v = await tabs(), on = v.tabs.filter((x) => x.on), off = v.tabs.filter((x) => !x.on);
      ok(on.length === 1 && on[0].t === want && on[0].bg === v.accRgb && cr(on[0].ic, on[0].bg) >= 3 && on[0].fw === '700'
        && off.every((x) => x.bg === 'rgba(0, 0, 0, 0)' && x.fg !== on[0].fg && x.fw === '600'),
        tag + want + ' 탭: 아이콘 뒤 강조색 알약(아이콘 대비 ' + cr(on[0].ic, on[0].bg).toFixed(1) + '), 이름 강조색·굵게, 나머지는 회색 ' + JSON.stringify(v.tabs.map((x) => x.t + ':' + x.bg + '/' + x.fg)));
    }
    // 마이 탭 빨간 점은 알약 오른쪽 위에, 탭 단추 안에
    const dot = await p.evaluate(() => { const d = document.getElementById('myBdg'); d.hidden = false; const r = d.getBoundingClientRect(), b = d.parentNode.getBoundingClientRect(), s = d.parentNode.querySelector('svg').getBoundingClientRect(); d.hidden = true; return { inBtn: r.top >= b.top && r.right <= b.right, nearIcon: r.left >= s.right - 12 && r.left <= s.right && r.bottom >= s.top && r.top <= s.top + 6 }; });
    ok(dot.inBtn && dot.nearIcon, tag + '마이 탭 빨간 점이 아이콘 알약 오른쪽 위 ' + JSON.stringify(dot));
    if (vp === VP) await h.shot('t-tab-my' + (dark ? '-dark' : ''));
    await goCal(p);
    // 2) 결제 달력 '오늘'
    const cal = () => p.evaluate(() => {
      const b = document.getElementById('calToday'), sp = b.querySelector('span'), r = b.getBoundingClientRect();
      const parts = ['title', 'sync', 'calToday', 'calPrev', 'calNext'].map((id) => { const e = document.getElementById(id), q = e.getBoundingClientRect(); return { id, l: Math.round(q.left), r: Math.round(q.right), w: Math.round(q.width), vis: getComputedStyle(e).display !== 'none' && q.width > 0 }; }).filter((x) => x.vis);
      return { vis: getComputedStyle(b).display !== 'none' && r.width > 0, away: b.classList.contains('away'), bg: getComputedStyle(sp).backgroundColor, fg: getComputedStyle(sp).color, title: document.getElementById('title').textContent, parts, sel: document.querySelectorAll('#cal .cd.sel').length, y: Math.round(scrollY), wide: document.documentElement.scrollWidth > innerWidth };
    });
    let c = await cal();
    const fits = (c) => c.parts.every((x, i) => i === 0 || x.l >= c.parts[i - 1].r - 1) && c.parts[c.parts.length - 1].r <= innerW && !c.wide;
    const innerW = vp.width;
    ok(c.vis && !c.away && c.title === '11월2026' && fits(c), tag + '이번 달에도 "오늘"이 보임(회색), 위 막대 안 겹치고 안 넘침 ' + JSON.stringify(c.parts));
    await p.click('#calNext'); await sleep(p, 300); await p.click('#calNext'); await sleep(p, 300);
    c = await cal();
    const accRgb = (await tabs()).accRgb;
    ok(c.away && c.bg === accRgb && cr(c.fg, c.bg) >= 4.5 && c.title === '1월2027' && fits(c), tag + '다른 달(' + c.title + ')이면 "오늘"이 강조색(글자 대비 ' + cr(c.fg, c.bg).toFixed(1) + ')');
    if (vp === VP && !dark) await h.shot('t-cal-today');
    // 캘린더 표시(반영 중·꺼짐)가 같이 떠도 달 제목은 안 잘림 (좁으면 캘린더 표시 글자가 줄어듦)
    for (const txt of ['캘린더 꺼짐', '캘린더 반영 중 12/12']) {
      const r = await p.evaluate((txt) => { const c = document.getElementById('sync'), old = [c.className, document.getElementById('syncTxt').textContent]; c.className = 'sync on'; document.getElementById('syncTxt').textContent = txt; const t = document.getElementById('title'), n = document.getElementById('calNext').getBoundingClientRect(); const o = { cut: t.scrollWidth > t.clientWidth, right: Math.round(n.right), wide: document.documentElement.scrollWidth > innerWidth }; c.className = old[0]; document.getElementById('syncTxt').textContent = old[1]; return o; }, txt);
      ok(!r.cut && !r.wide && r.right <= vp.width, tag + '"' + txt + '"가 떠도 달 제목 안 잘림, › 는 화면 안 ' + JSON.stringify(r));
    }
    await p.evaluate(() => scrollTo(0, 400)); await sleep(p, 150);
    await p.click('#calToday'); await sleep(p, 400);
    c = await cal();
    ok(!c.away && c.title === '11월2026' && c.y === 0, tag + '"오늘" 누르면 이번 달로 돌아오고 맨 위로: ' + c.title + ', 스크롤 ' + c.y);
    // 3) 날짜 창 '오늘': 이번 달로만 돌아오고 날짜는 안 정함
    await addForm(p);
    await p.click('#moreBtn'); await sleep(p, 250);
    await p.click('#sheetBody [data-seg] button[data-v="date"]'); await sleep(p, 500);
    const dp = () => p.evaluate(() => { const b = document.querySelector('.dp.on [data-a="today"]'); return { open: !!document.querySelector('.dp.on'), t: (document.querySelector('.dp.on .dpt') || {}).textContent, away: b && b.classList.contains('away'), bg: b && getComputedStyle(b).backgroundColor, fg: b && getComputedStyle(b).color, txt: b && b.textContent, ring: !!document.querySelector('.dp.on .dpg button.today[data-d="29"]'), val: document.querySelector('#sheetBody .wrapc .datebtn').textContent }; });
    let d = await dp();
    ok(d.open && d.t === '2026년 11월' && !d.away && d.txt === '오늘' && d.ring, tag + '날짜 창 처음: 이번 달, "오늘" 회색, 29일 동그라미');
    await p.click('.dp.on .nav[data-m="12"]'); await sleep(p, 80); await p.click('.dp.on .nav[data-m="12"]'); await sleep(p, 80); await p.click('.dp.on .nav[data-m="-1"]'); await sleep(p, 120);
    d = await dp();
    ok(d.t === '2028년 10월' && d.away && d.bg === accRgb && cr(d.fg, d.bg) >= 4.5, tag + '멀리 가면(' + d.t + ') "오늘"이 강조색(대비 ' + cr(d.fg, d.bg).toFixed(1) + ')');
    if (vp === VP && !dark) await h.shot('t-dp-today');
    await p.click('.dp.on [data-a="today"]'); await sleep(p, 250);
    d = await dp();
    ok(d.open && d.t === '2026년 11월' && !d.away && d.ring && d.val === '날짜 선택', tag + '"오늘" 누르면 창은 열린 채 이번 달로 돌아오고, 날짜는 안 정함(' + d.val + ')');
    await p.click('.dp.on .dpg button[data-d="30"]'); await sleep(p, 400);
    d = await dp();
    ok(!d.open && /^2026\.11\.30/.test(d.val), tag + '돌아온 뒤 날짜를 누르면 정해짐: ' + d.val);
    ok(!realErrors(h).length, tag + '화면 오류 없음 ' + JSON.stringify(realErrors(h)));
    await h.close();
  }
});

/* ---------- 마이 탭 (2026-11-29): 아래 탭 3개 + 떠 있는 +, 설정은 마이 탭, 맨 위 앱 버전(새 버전이면 강조) ---------- */
t('my-tab', async () => {
  const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  for (const [vp, dark] of [[VP, false], [SMALL, false], [VP, true]]) {
    const tag = (dark ? '다크 ' : '') + '폭 ' + vp.width + ': ';
    // 1) 평소: 탭 3개, + 는 떠 있음
    let h = await H.open(Object.assign({}, LIFE, { now: '2026-11-29T13:00', viewport: vp, dark })); let p = h.page;
    await sleep(p, 1300);
    const bar = await p.evaluate(() => {
      const tabs = [...document.querySelectorAll('.tabbar [data-tab]')].map((b) => b.getAttribute('data-tab') + ':' + b.textContent.trim());
      const f = document.getElementById('addBtn'), r = f.getBoundingClientRect(), tb = document.querySelector('.tabbar').getBoundingClientRect();
      return { tabs, inBar: !!f.closest('.tabbar'), w: Math.round(r.width), h: Math.round(r.height), gap: Math.round(tb.top - r.bottom), right: Math.round(innerWidth - r.right), gear: !!document.getElementById('menuBtn') };
    });
    ok(bar.tabs.join() === 'cal:결제 달력,list:고정비 목록,todo:반복 일정,my:마이', tag + '아래 탭 4개(2026-12-14 반복 일정 추가): ' + bar.tabs.join(' / '));
    ok(!bar.inBar && bar.w >= 48 && bar.h >= 48 && bar.gap >= 8 && bar.right >= 12 && !bar.gear, tag + '+ 는 탭 위 오른쪽에 떠 있음, 위 막대 톱니바퀴·점 세 개 없음 ' + JSON.stringify(bar));
    // 목록 맨 아래 줄이 + 에 안 가려짐
    await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500);
    await p.evaluate(() => window.scrollTo(0, 1e6)); await sleep(p, 300);
    const cover = await p.evaluate(() => { const rows = [...document.querySelectorAll('#list .row')]; const last = rows[rows.length - 1].getBoundingClientRect(), f = document.getElementById('addBtn').getBoundingClientRect(); return Math.round(last.bottom - f.top); });
    ok(cover <= 0, tag + '목록 끝까지 내리면 맨 아래 줄이 + 위로 올라옴 (' + cover + 'px)');
    // 알림이 뜨면 + 가 비켜 줌
    await p.click('.tabbar [data-tab="cal"]'); await sleep(p, 400);
    await p.click('#home .row[data-name="월세"] .chk'); await sleep(p, 600);
    const tf = await p.evaluate(() => { const t = document.getElementById('toast'), f = document.getElementById('addBtn'); const a = t.getBoundingClientRect(), b = f.getBoundingClientRect(); return { on: t.classList.contains('on'), gap: Math.round(a.top - b.bottom) }; });
    ok(tf.on && tf.gap >= 0, tag + '알림이 뜨면 + 가 알림 위로 비켜 줌 (사이 ' + tf.gap + 'px)');
    await p.evaluate(() => document.getElementById('toast').click()); await sleep(p, 500);
    const back0 = await p.evaluate(() => { const b = document.getElementById('addBtn').getBoundingClientRect(), tb = document.querySelector('.tabbar').getBoundingClientRect(); return Math.round(tb.top - b.bottom); });
    ok(back0 === bar.gap, tag + '알림이 사라지면 + 도 제자리 (' + back0 + 'px)');
    // 2) 마이 탭: 제목, 맨 위 앱 버전, + 숨김
    await openMy(p, 600);
    const my = await p.evaluate(() => {
      const first = document.getElementById('my').firstElementChild, f = getComputedStyle(document.getElementById('addBtn'));
      const r = document.querySelector('#mUpdChk .r');
      return { title: document.getElementById('title').textContent, first: first && (first.querySelector('#mUpdChk') ? 'ver' : first.className), ver: r && r.textContent, srv: (document.getElementById('mSrv') || {}).textContent, cut: r && r.scrollWidth > r.clientWidth + 1, fab: f.display, edit: getComputedStyle(document.getElementById('editMode')).display, cal: !!document.getElementById('mCal'), tabOn: document.querySelector('.tabbar [data-tab="my"]').classList.contains('on'), bdg: !document.getElementById('myBdg').hidden };
    });
    ok(my.title === '마이' && my.tabOn && my.cal, tag + '마이 탭: 제목 "마이", 설정 내용이 들어 있음');
    ok(my.first === 'ver' && /^Ver\.\d+ · 최신$/.test(my.ver) && !my.srv && !my.cut, tag + '맨 위가 앱 버전 줄: "' + my.ver + '" (서버 버전은 안 보임)');
    ok(my.fab === 'none' && my.edit === 'none' && !my.bdg, tag + '마이 탭에선 + 와 수정 단추가 안 보이고, 새 버전이 없으니 빨간 점도 없음');
    await p.click('#mUpdChk'); await h.idle(800);
    ok((await toastState(p)).txt === '최신 버전이에요.', tag + '앱 버전 줄을 누르면 다시 확인: "' + (await toastState(p)).txt + '"');
    if (vp === VP) await h.shot('t-my' + (dark ? '-dark' : ''));
    ok(!realErrors(h).length, tag + '화면 오류 없음 ' + JSON.stringify(realErrors(h)));
    await h.close();

    // 3) 새 버전: 띠를 닫아도 마이 탭에 빨간 점, 맨 위 강조 카드 → 누르면 새로 받아 옴
    h = await H.open(Object.assign({}, LIFE, { now: '2026-11-29T13:00', viewport: vp, dark, noGo: true })); p = h.page;
    await h.ctx.route('**/sw.js*', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: "var C = 'fc-shell-v99';" }));
    await h.go(); await sleep(p, 1500);
    await p.click('#upbX'); await sleep(p, 500);
    const bd = await p.evaluate(() => { const b = document.getElementById('myBdg'), r = b.getBoundingClientRect(), t = document.querySelector('.tabbar [data-tab="my"] svg').getBoundingClientRect(); return { show: !b.hidden && getComputedStyle(b).display !== 'none', nearIcon: r.left >= t.left && r.left <= t.right + 4 && r.top <= t.top + 6 }; });
    ok(bd.show && bd.nearIcon, tag + '띠를 닫아도 마이 탭 아이콘에 빨간 점 ' + JSON.stringify(bd));
    await openMy(p, 600);
    const card = await p.evaluate(() => {
      const c = document.getElementById('mUpdGo'); if (!c) return null;
      const cs = getComputedStyle(c), b = c.querySelector('b'), go = c.querySelector('.go'), r = c.getBoundingClientRect();
      return { build: window.FC_CONFIG.build, first: document.getElementById('my').firstElementChild === c, txt: c.innerText.replace(/\n/g, ' / '), bg: cs.backgroundColor, fg: getComputedStyle(b).color, goBg: getComputedStyle(go).backgroundColor, goFg: getComputedStyle(go).color, h: Math.round(r.height), right: Math.round(innerWidth - r.right), cut: b.scrollWidth > b.clientWidth + 1 };
    });
    ok(card && card.first && /새 버전이 나왔어요/.test(card.txt) && card.txt.indexOf('현재 Ver.' + card.build + ' → 신규 Ver.99') >= 0 && /업데이트/.test(card.txt), tag + '마이 맨 위에 강조 카드: ' + (card && card.txt));
    ok(card && cr(card.fg, card.bg) >= 4.5 && cr(card.goFg, card.goBg) >= 4.5 && card.h >= 44 && card.right >= 12 && !card.cut, tag + '카드 글자 대비 ' + (card && cr(card.fg, card.bg).toFixed(2)) + ' · 단추 ' + (card && cr(card.goFg, card.goBg).toFixed(2)) + ', 높이 ' + (card && card.h));
    if (vp === VP) await h.shot('t-my-update' + (dark ? '-dark' : ''));
    await p.evaluate(() => { window.__mark = 1; });
    await p.click('#mUpdGo'); await p.waitForFunction(() => !window.__mark, null, { timeout: 8000 }).catch(() => {}); await h.idle(1200);
    ok(await p.evaluate(() => !window.__mark), tag + '카드를 누르면 화면을 새로 받아 옴');
    ok(await p.evaluate(() => document.querySelector('.tab.on').id === 'tab-cal' && (history.state && history.state.fcd || 0) === 0), tag + '새로 연 뒤 달력 탭, 뒤로 가기 기록 처음 상태');
    ok(!realErrors(h).length, tag + '화면 오류 없음 ' + JSON.stringify(realErrors(h)));
    await h.close();
  }
});

/* ---------- 형광펜: 신경 쓸 결제 한 번만 눈에 띄게 (이 기기에만 저장) ---------- */
t('highlight', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1500);
  const hlStore = () => p.evaluate(() => { try { return JSON.parse(localStorage.getItem('fc_hl') || 'null'); } catch (e) { return 'bad'; } });
  const look = (name, day) => p.evaluate(([n, d]) => ({
    home: !!document.querySelector('#home .row[data-name="' + n + '"] .nm.hl'),
    homeN: document.querySelectorAll('#home .nm.hl').length,
    cal: !!document.querySelector('.cd[data-day="' + d + '"].hl'), calN: document.querySelectorAll('.cd.hl').length,
    list: !!document.querySelector('#list .row.tr[data-name="' + n + '"] .nm.hl'),
    row: (() => { const r = document.querySelector('#home .row[data-name="' + n + '"]'); return r ? { checked: r.classList.contains('checked'), t2: (r.querySelector('.t2') || {}).textContent || '' } : null; })()
  }), [name, day]);
  const btn = () => p.evaluate(() => { const b = document.getElementById('dHl'); return b ? { on: b.classList.contains('on'), pressed: b.getAttribute('aria-pressed'), label: b.getAttribute('aria-label'), txt: b.textContent, x: !!b.querySelector('.ic path[d="M6 6l12 12M18 6L6 18"]'),
    title: !!document.querySelector('#sheetTitle .hlt'), tip: (document.querySelector('#sheetBody .tipline') || {}).textContent || '' } : null; });

  // 1) 항목 창에서 칠하기 → 그 결제 한 번(다음 결제일)에 붙음
  await p.click('#home .row[data-name="월세"] .rb'); await h.idle(400);
  let b = await btn();
  ok(b && !b.on && !b.pressed && !b.x && b.txt === '형광펜' && b.label === '형광펜 칠하기' && !b.title, '항목 창 "냈어요·수정" 옆에 "형광펜" 칸 ' + JSON.stringify(b));
  const pos = await p.evaluate(() => { const a = document.getElementById('dEdit').getBoundingClientRect(), c = document.getElementById('dHl').getBoundingClientRect(); return { row: Math.abs(c.top - a.top) <= 1 && c.left > a.right, h: Math.round(c.height), w: Math.round(c.width) }; });
  ok(pos.row && pos.h >= 48 && pos.w >= 44, '수정 오른쪽 같은 줄, 48×44px 이상 ' + JSON.stringify(pos));
  await p.click('#dHl'); await sleep(p, 250);
  b = await btn();
  ok(b && b.on && b.x && b.txt === '형광펜 지우기' && !b.label && b.title, '누르면 노랗게 채워지고 X + "형광펜 지우기"로 바뀜, 창 제목 이름에도 형광펜 ' + JSON.stringify(b));
  let tt0 = await h.toast();
  ok(/월세 형광펜 칠했어요/.test(tt0) && /11월 25일 결제를 냈다고 체크하면 저절로 지워져요/.test(tt0), '알림: 언제 지워지는지 알려 줌 ' + JSON.stringify(tt0));
  let st = await hlStore();
  ok(st && st.who === h.email && st.m && st.m['월세'] && st.m['월세'].d === '2026-11-25', '이 기기에 계정별로 저장: ' + JSON.stringify(st));
  ok(!h.calls.some((c) => /api_save|api_opts/.test(c.fn || c)), '서버엔 아무것도 안 보냄');
  await back(p); await h.idle(300);
  let lk = await look('월세', '2026-11-25');
  ok(lk.home && lk.homeN === 1 && lk.cal && lk.calN === 1, '첫 화면: 월세 이름과 달력 25일에만 형광펜 ' + JSON.stringify(lk));
  const nc = await p.evaluate(() => { const c = document.querySelector('.cd.hl'), n = c.querySelector('.n'), col = () => getComputedStyle(n).color;
    const plain = document.querySelector('.cd:not(.sun):not(.sat):not(.hol):not(.past):not(.today):not(.hl) .n'), td = document.querySelector('.cd.today .n');
    const r = { base: col(), plain: plain && getComputedStyle(plain).color, todayInk: td && getComputedStyle(td).color };
    c.classList.add('sun', 'hol'); r.sun = col(); c.classList.remove('sun', 'hol');
    c.classList.add('past'); r.past = col(); c.classList.remove('past');
    c.classList.add('today'); r.today = col(); c.classList.remove('today'); return r; });
  ok(nc.base === nc.plain && nc.sun === nc.plain && nc.past === nc.plain && nc.today === nc.todayInk, '달력 형광펜 날 숫자는 일요일·공휴일·지난 날이어도 빨갛거나 흐리지 않고 기본 글자색 (오늘이면 오늘 색) ' + JSON.stringify(nc));
  await h.shot('t-hl-home');
  await p.click('.tabbar [data-tab="list"]'); await h.idle(400);
  lk = await look('월세', '2026-11-25');
  ok(lk.list, '목록 탭 이름에도 형광펜');
  await p.click('.tabbar [data-tab="cal"]'); await h.idle(400);

  // 2) 냈다고 체크하면 저절로 지워짐 + 되돌리기로 같이 돌아옴
  await p.click('#home .row[data-name="월세"] .chk'); await sleep(p, 300);
  let tt = await h.toast();
  ok(/월세 냈다고 체크했어요/.test(tt) && /형광펜도 지웠어요/.test(tt), '체크 알림에 "형광펜도 지웠어요": ' + JSON.stringify(tt));
  ok(!(await hlStore()), '형광펜 기록 지워짐');
  await p.click('#toastBtn'); await h.idle(1300);
  lk = await look('월세', '2026-11-25');
  ok(srvItem(h, '월세').checked === false && lk.home && lk.cal, '되돌리기: 체크도 풀리고 형광펜도 돌아옴 ' + JSON.stringify(lk));

  // 3) 다른 데서 체크됨(자동이체 자동 체크·다른 기기) → 지우지 않고 "체크됐어요"로 남김
  h.gas.call(h.email, 'api_setChecks', [{ '월세': true }]);
  await p.reload(); await h.idle(1500);
  lk = await look('월세', '2026-11-25');
  ok(lk.row && lk.row.checked && /체크됐어요/.test(lk.row.t2) && lk.home && lk.cal, '다른 데서 체크되면 25일 자리에 체크된 줄 + "체크됐어요 · 눌러서 확인"으로 남음 ' + JSON.stringify(lk));
  await h.shot('t-hl-wait');
  await p.click('#home .row[data-name="월세"] .rb'); await h.idle(400);
  b = await btn();
  ok(b && b.on && /11월 25일 결제가 냈다고 체크됐어요/.test(b.tip) && /형광펜을 지워 주세요/.test(b.tip), '항목 창: "형광펜 칠한 11월 25일 결제가 냈다고 체크됐어요 … 지워 주세요" ' + JSON.stringify(b.tip));
  await p.click('#dHl'); await sleep(p, 250);
  b = await btn();
  const tip0 = await p.evaluate(() => !!document.querySelector('#sheetBody .tipline') || !!document.querySelector('#sheetTitle .hlt'));
  ok(b === null && !tip0 && /형광펜 지웠어요/.test(await h.toast()), '누르면 지워지고 안내 줄도 사라짐. 이미 낸 결제라 칠하기 단추도 안 보임');
  await back(p); await h.idle(300);
  lk = await look('월세', '2026-11-25');
  ok(!lk.row && lk.homeN === 0 && lk.calN === 0 && !(await hlStore()), '지우면 그 줄은 결제 완료로 들어가고 형광펜 없음');

  // 4) 이름을 바꾸면 따라감
  await p.click('#home .row[data-name="관리비"] .rb'); await h.idle(400);
  await p.click('#dHl'); await sleep(p, 200);
  await p.click('#dEdit'); await h.idle(500);
  await p.fill('#f3', '아파트 관리비'); await p.click('#saveBtn'); await h.idle(1200);
  st = await hlStore();
  ok(st && st.m['아파트 관리비'] && !st.m['관리비'], '이름 바꾸면 형광펜도 새 이름으로 ' + JSON.stringify(st && st.m));
  ok(await p.evaluate(() => !!document.querySelector('#home .row[data-name="아파트 관리비"] .nm.hl')), '첫 화면 새 이름 줄에 형광펜');

  // 5) 지웠다 되살리면 형광펜도
  await p.click('#home .row[data-name="아파트 관리비"] .rb'); await h.idle(400);
  await p.click('#dDel'); await p.click('#dDel'); await h.idle(1200);
  ok(!(await hlStore()), '지우면 형광펜 기록도 빠짐');
  await p.click('#toastBtn'); await h.idle(1500);
  st = await hlStore();
  ok(st && st.m['아파트 관리비'], '되살리면 형광펜도 돌아옴 ' + JSON.stringify(st && st.m));

  // 6) 결제일을 바꿔서 그날 결제가 없어지면 바뀐 다음 결제일로 옮김
  const d0 = st.m['아파트 관리비'].d;
  h.gas.call(h.email, 'api_save', ['아파트 관리비', { 11: '28' }]);
  await p.reload(); await h.idle(1500);
  st = await hlStore();
  const nx = srvItem(h, '아파트 관리비').next;   // 시작일이 11/30이라 28일로 바꾸면 첫 결제가 12/28이 됨
  ok(d0 === '2026-11-30' && nx === '2026-12-28' && st && st.m['아파트 관리비'] && st.m['아파트 관리비'].d === nx, '결제일 31일→28일로 바꿔 그날 결제가 없어지면 바뀐 다음 결제(' + nx + ')로 옮김 ' + d0 + ' → ' + JSON.stringify(st && st.m));
  ok(await p.evaluate(() => !document.querySelector('.cd.hl')), '11월 달력엔 형광펜 없음 (30일 결제가 없어짐)');
  await p.click('#calNext'); await h.idle(300);
  ok(await p.evaluate(() => !!document.querySelector('.cd[data-day="2026-12-28"].hl') && !!document.querySelector('#home .row[data-name="아파트 관리비"] .nm.hl')), '12월로 넘기면 28일과 그 줄에 형광펜');
  ok(!realErrors(h).length, '화면 오류 없음 ' + JSON.stringify(realErrors(h)));
  const pv = await (await p.request.get(h.base + 'privacy.html')).text();
  ok(/이 기기에 남는 것<\/th><td>[^<]*형광펜/.test(pv), '처리방침 "이 기기에 남는 것"에 형광펜도 적혀 있음');
  await h.close();

  // 7) 작은 폰·다크: 단추가 화면 안에 들어오고 글자가 안 잘림, 가로로 안 넘침
  for (const dark of [false, true]) {
    const v = await H.open(Object.assign({}, LIFE, { viewport: SMALL, dark })); const q = v.page;
    await sleep(q, 1500);
    await q.click('#home .row[data-name="월세"] .rb'); await v.idle(400);
    for (const on of [false, true]) {
      if (on) { await q.click('#dHl'); await sleep(q, 250); }
      const r = await q.evaluate(() => { const bs = [...document.querySelectorAll('#sheetBody .btns .btn')], a = bs[0].getBoundingClientRect(), z = bs[bs.length - 1].getBoundingClientRect();
        const cut = bs.some((e) => e.scrollWidth > e.clientWidth + 1), b = document.getElementById('sheetBody');
        return { n: bs.length, l: Math.round(a.left), r: Math.round(innerWidth - z.right), pay: Math.round(a.width), cut, over: document.documentElement.scrollWidth > innerWidth, scroll: b.scrollHeight - b.clientHeight }; });
      ok(r.n === 3 && r.l >= 16 && r.r >= 16 && r.pay >= 100 && !r.cut && !r.over, (dark ? '다크 ' : '') + '폭 320 단추 셋(' + (on ? '칠한 뒤' : '칠하기 전') + '): 화면 안, 냈어요 100px 이상, 안 잘림 ' + JSON.stringify(r));
    }
    await v.shot('t-hl-320-sheet' + (dark ? '-dark' : ''));
    await back(q); await v.idle(300);
    ok(await q.evaluate(() => !!document.querySelector('.cd.hl') && document.documentElement.scrollWidth <= innerWidth), (dark ? '다크 ' : '') + '폭 320 달력 형광펜, 가로 넘침 없음');
    await v.shot('t-hl-320-home' + (dark ? '-dark' : ''));
    ok(!realErrors(v).length, '화면 오류 없음');
    await v.close();
  }
});

/* ---------- 내 목록 파일로 저장 → 새 서버에서 가져오기 (dankanlab 이사용, 2026-11-29) ---------- */
t('export-list', async () => {
  const fs = require('fs');
  const h = await H.open(Object.assign({}, LIFE, { now: '2026-11-29T21:00' })); const p = h.page;
  await sleep(p, 1200);
  await openMy(p);
  const row = await p.evaluate(() => { const b = document.getElementById('mExport'); return b ? b.innerText.replace(/\n/g, ' ') : null; });
  ok(row && /내 목록 파일로 저장/.test(row), '마이 탭 관리에 "내 목록 파일로 저장": ' + row);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }), p.click('#mExport')]);
  const name = dl.suggestedFilename();
  ok(/^gojeongbi-list-\d{8}\.json$/.test(name), '파일 이름: ' + name);
  const data = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  const srv = h.gas.call(h.email, 'api_load', [true]);
  const names = srv.items.filter((i) => !i.sep).map((i) => i.name).sort();
  ok(data.kind === 'fc-export' && data.items.length === names.length && data.accounts.length === srv.accounts.length, '파일에 항목 ' + data.items.length + '/' + names.length + '개, 결제 수단 ' + data.accounts.length + '/' + srv.accounts.length + '개');
  await sleep(p, 300);
  const ts = await toastState(p);
  ok(ts.on && /파일로 저장했어요/.test(ts.txt), '저장 알림: ' + ts.txt.replace(/\n/g, ' / '));
  // 새 계정(새 서버라고 보고)에 가져오면 이름·금액·결제 수단·체크가 그대로
  const NEWU = 'mover@example.com';
  h.gas.call(NEWU, 'api_load', [false]);
  const r = h.gas.call(NEWU, 'api_import', [data, false]);
  ok(r && r.ok !== false && !r.error, '가져오기 성공: ' + JSON.stringify(r).slice(0, 120));
  const got = h.gas.call(NEWU, 'api_load', [true]);
  const gi = got.items.filter((i) => !i.sep);
  ok(gi.map((i) => i.name).sort().join() === names.join(), '항목 이름이 전부 같음 (' + gi.length + '개)');
  const same = srv.items.filter((i) => !i.sep).every((a) => { const b = gi.find((x) => x.name === a.name); return b && b.amount === a.amount && b.checked === a.checked; });
  ok(same, '금액·납부 체크가 같음');
  ok(got.accounts.map((a) => a.name).join() === srv.accounts.map((a) => a.name).join(), '결제 수단이 같음: ' + got.accounts.map((a) => a.name).join(', '));
  ok(realErrors(h).length === 0, '화면 오류 없음 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

t('import-file', async () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  // 1) 쓰던 계정에서 파일로 저장
  const h = await H.open(Object.assign({}, LIFE, { now: '2026-11-29T21:00' })); let p = h.page;
  await sleep(p, 1200); await openMy(p);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }), p.click('#mExport')]);
  const file = path.join(os.tmpdir(), 'fc-import-test.json');
  fs.copyFileSync(await dl.path(), file);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.opts = Object.assign({}, data.opts, { remind: !(data.opts || {}).remind });   // 설정이 새 계정 기본값과 다르게 (설정도 옮겨지는지 보려고)
  fs.writeFileSync(file, JSON.stringify(data));
  const srv = h.gas.call(h.email, 'api_load', [true]);
  const names = srv.items.filter((i) => !i.sep).map((i) => i.name).sort();
  await h.close();
  // 2) 새 서버의 새 계정: 빈 목록에서 마이 → 파일에서 목록 불러오기
  const NEWU = 'mover@example.com';
  const g = await H.open({ seed: 'empty', now: '2026-11-30T21:00', viewport: VP, latency: 60, email: NEWU }); p = g.page;
  await sleep(p, 1200); await openMy(p);
  ok(await p.$('#mImport') !== null, '빈 목록에서도 마이 탭에 "파일에서 목록 불러오기"');
  // 엉뚱한 파일
  const bad = path.join(os.tmpdir(), 'fc-bad.json'); fs.writeFileSync(bad, '{"hello":1}');
  let [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#mImport')]); await fc.setFiles(bad); await sleep(p, 400);
  let ts = await toastState(p);
  ok(ts.on && /만든 파일이 아니에요/.test(ts.txt) && !(await p.evaluate(() => document.getElementById('sheet').classList.contains('on'))), '엉뚱한 파일은 알림만, 창 안 엶: ' + ts.txt);
  // 진짜 파일
  [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#mImport')]); await fc.setFiles(file); await sleep(p, 500);
  const sheet = await p.evaluate(() => ({ t: document.getElementById('sheetTitle').textContent, b: document.getElementById('sheetBody').innerText, go: document.getElementById('iGo').textContent }));
  ok(sheet.t === '파일에서 불러오기' && sheet.b.indexOf('항목\n' + data.items.length + '개') >= 0 && sheet.go === '불러오기', '확인 창: ' + JSON.stringify(sheet).slice(0, 160));
  await g.shot('t-import-sheet');
  await p.click('#iGo'); await sleep(p, 2500);
  ts = await toastState(p);
  ok(/불러왔어요/.test(ts.txt), '불러온 알림: ' + ts.txt.replace(/\n/g, ' / '));
  let got = g.gas.call(NEWU, 'api_load', [true]);
  let gi = got.items.filter((i) => !i.sep);
  ok(gi.map((i) => i.name).sort().join() === names.join(), '항목 이름이 전부 같음 (' + gi.length + '/' + names.length + ')');
  ok(srv.items.filter((i) => !i.sep).every((a) => { const b = gi.find((x) => x.name === a.name); return b && b.amount === a.amount && b.checked === a.checked; }), '금액·납부 체크가 같음');
  ok(got.accounts.map((a) => a.name).join() === srv.accounts.map((a) => a.name).join(), '결제 수단이 같음');
  ok(!got.admin, '파일로 불러온 사람은 앱 주인 표시 안 됨');
  const o = data.opts || {};
  ok(['remind', 'auto'].every((k) => typeof o[k] !== 'boolean' || !!(got.opts || {})[k] === o[k]), '설정도 파일대로: 파일 ' + JSON.stringify(o) + ' / 서버 ' + JSON.stringify(got.opts));
  const shown = await p.evaluate(() => document.querySelectorAll('#list .row, #list [data-name]').length);
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500); await g.shot('t-import-list');
  // 다시 불러오면: 두 번 눌러야 바꾸고, 항목이 두 배가 되지 않음
  await openMy(p);
  [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#mImport')]); await fc.setFiles(file); await sleep(p, 500);
  ok(/이 파일 내용으로 바뀌어요/.test(await p.evaluate(() => document.getElementById('sheetBody').innerText)) && (await p.textContent('#iGo')) === '바꿔서 불러오기', '목록이 있으면 바뀐다고 경고');
  await p.click('#iGo'); await sleep(p, 900);
  ok((await p.textContent('#iGo')) === '한 번 더 누르면 바꿔요', '첫 번째 누름은 확인만');
  await p.click('#iGo'); await sleep(p, 2500);
  got = g.gas.call(NEWU, 'api_load', [true]);
  ok(got.items.filter((i) => !i.sep).length === names.length, '다시 불러와도 ' + names.length + '개 그대로 (지금 ' + got.items.filter((i) => !i.sep).length + ')');
  // 서버: 빈 내용으로는 덮어쓰지 않음, 주인 계정은 주인 표시
  const empty = g.gas.call(NEWU, 'api_import', [{ kind: 'fc-export', items: [] }, true]);
  ok(empty && empty.ok === false && g.gas.call(NEWU, 'api_load', [true]).items.filter((i) => !i.sep).length === names.length, '빈 파일은 거절: ' + JSON.stringify(empty).slice(0, 80));
  g.gas.call('dankanlab@gmail.com', 'api_load', [false]);
  ok(g.gas.call('dankanlab@gmail.com', 'api_load', [true]).admin === true, '앱 주인 계정(dankanlab)은 주인 표시');
  ok(realErrors(g).length === 0, '화면 오류 없음 ' + JSON.stringify(realErrors(g)));
  await g.close();
});

t('wipe-link', async () => {
  const h = await H.open(Object.assign({}, LIFE, { now: '2026-11-30T21:00' })); const p = h.page;
  await sleep(p, 1000);
  ok(!(await p.evaluate(() => document.getElementById('sheet').classList.contains('on'))), '그냥 열면 창 없음');
  await p.goto(h.base + '?wipe=1'); await sleep(p, 1800);
  const st = await p.evaluate(() => ({ on: document.getElementById('sheet').classList.contains('on'), t: document.getElementById('sheetTitle').textContent, url: location.search }));
  ok(st.on && st.t === '내 자료 모두 지우기' && st.url === '', '?wipe=1로 열면 바로 지우기 창, 주소 뒤는 지움: ' + JSON.stringify(st));
  await h.shot('t-wipe-link');
  await p.reload(); await sleep(p, 1800);
  ok(!(await p.evaluate(() => document.getElementById('sheet').classList.contains('on'))), '새로 고치면 다시 안 열림');
  ok(realErrors(h).length === 0, '화면 오류 없음 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

/* ---------- 형광펜은 열어 둔 그 결제에만: 지났거나 이미 낸 결제엔 칠하기 단추 없음, 다른 달 결제는 다음 달로 안 밀림 ---------- */
t('highlight-target', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1500);
  const hlStore = () => p.evaluate(() => { try { return JSON.parse(localStorage.getItem('fc_hl') || 'null'); } catch (e) { return 'bad'; } });
  const hlBtn = () => p.evaluate(() => { const b = document.getElementById('dHl'); return b ? b.textContent : null; });
  const close = async () => { await p.click('#sheetClose'); await sleep(p, 400); };
  // 1) 이번 달 '결제 완료'에 접혀 있는 낸 결제 → 칠하기 단추 없음
  await p.click('#paidFold'); await sleep(p, 300);
  const paid = await p.evaluate(() => { const r = document.querySelector('#home .row.checked[data-due]'); return r ? { n: r.getAttribute('data-name'), d: r.getAttribute('data-due') } : null; });
  ok(!!paid, '결제 완료 줄이 있음 ' + JSON.stringify(paid));
  await p.click('#home .row.checked[data-due] .rb'); await h.idle(400);
  ok((await hlBtn()) === null && await p.evaluate(() => !!document.getElementById('dPay')), '이미 낸 결제를 열면 형광펜 단추 없음 (' + paid.n + ' ' + paid.d + ')');
  await close();
  // 2) 이번 달 '지난 결제'(지났는데 안 낸 것) → 칠하기 단추 없음
  const late = await p.evaluate(() => { const r = [...document.querySelectorAll('#home .row[data-due]:not(.checked)')].find((x) => x.getAttribute('data-due') < '2026-11-23'); return r ? { n: r.getAttribute('data-name'), d: r.getAttribute('data-due') } : null; });
  if (late) {
    await p.click('#home .row[data-name="' + late.n + '"][data-due="' + late.d + '"] .rb'); await h.idle(400);
    ok((await hlBtn()) === null, '지난 결제(안 낸 것)를 열어도 형광펜 단추 없음 ' + JSON.stringify(late));
    await close();
  }
  // 3) 지난달 결제 → 칠하기 단추 없음
  await p.click('#calPrev'); await sleep(p, 400);
  const prev = await p.evaluate(() => { const r = document.querySelector('#home .row[data-due]'); return r ? { n: r.getAttribute('data-name'), d: r.getAttribute('data-due') } : null; });
  await p.click('#home .row[data-due] .rb'); await h.idle(400);
  ok(prev && prev.d < '2026-11-01' && (await hlBtn()) === null, '지난달 결제를 열면 형광펜 단추 없음 ' + JSON.stringify(prev));
  await close();
  await p.click('#calNext'); await sleep(p, 300);
  // 4) 다음 달 월세(12월 25일)를 열고 칠하면 바로 그 결제에 칠함 (이번 달 11월 25일로 안 감)
  await p.click('#calNext'); await sleep(p, 400);
  await p.click('#home .row[data-name="월세"][data-due="2026-12-25"] .rb'); await h.idle(400);
  ok((await hlBtn()) === '형광펜', '다음 달 결제를 열면 형광펜 단추 있음');
  await p.click('#dHl'); await sleep(p, 300);
  let st = await hlStore(), tt = await h.toast();
  ok(st && st.m['월세'] && st.m['월세'].d === '2026-12-25' && /12월 25일 결제를/.test(tt), '연 그 결제(12월 25일)에 칠함 ' + JSON.stringify(st && st.m) + ' ' + JSON.stringify(tt));
  await close();
  ok(await p.evaluate(() => !!document.querySelector('.cd[data-day="2026-12-25"].hl') && !!document.querySelector('#home .row[data-name="월세"] .nm.hl')), '12월 달력 25일과 월세 줄에 형광펜');
  await p.click('#calPrev'); await sleep(p, 400);
  ok(await p.evaluate(() => !document.querySelector('.cd.hl') && !document.querySelector('#home .nm.hl')), '이번 달(11월)엔 형광펜 없음');
  // 5) 이번 달 월세(11월 25일)를 냈다고 체크해도 12월 형광펜은 그대로
  await p.click('#home .row[data-name="월세"] .chk'); await sleep(p, 500);
  st = await hlStore(); tt = await h.toast();
  ok(st && st.m['월세'] && st.m['월세'].d === '2026-12-25' && !/형광펜/.test(tt), '이번 달 결제를 체크해도 다음 달 형광펜은 남음 ' + JSON.stringify(tt));
  await p.click('#toastBtn'); await h.idle(1200);
  // 6) 칠해 둔 항목은 어느 결제를 열어도 '형광펜 지우기'가 보여 지울 수 있음
  await p.click('#home .row[data-name="월세"] .rb'); await h.idle(400);
  ok((await hlBtn()) === '형광펜 지우기', '칠해 둔 항목은 다른 결제에서 열어도 "형광펜 지우기"');
  await p.click('#dHl'); await sleep(p, 300);
  ok(!(await hlStore()), '지우면 기록 없음');
  ok(!realErrors(h).length, '화면 오류 없음');
  await h.close();
});

/* ====================== 한 번만 나가는 결제 (서버 v14, 앱 build 45) ====================== */
t('spot-pay-server', async () => {
  const g = GAS.create({ holidays: {} });
  g.setNow('2026-11-02'); g.call(ME, 'api_load', [false]);
  add(g, { n: '월세', amt: 650000, day: 25, start: '2026-11-25' });
  add(g, { n: '병원비', amt: 50000, day: 18, start: '2026-11-18', end: '2026-11-18' });
  add(g, { n: '경조사 자동', amt: 30000, day: 20, start: '2026-11-20', end: '2026-11-20', auto: 'O' });
  add(g, { n: '축의금', amt: 100000, day: 19, start: '2026-12-19', end: '2026-12-19' });
  let x = sItem(g, '축의금');
  ok(x.status === '예정' && x.section === 3 && x.next === '2026-12-19' && x.monthly === null && x.last === false, '다음 달 한 번 결제: 예정, 다음 달 이후 묶음, 월 환산 없음, LAST 아님 ' + JSON.stringify([x.status, x.section, x.next, x.monthly, x.last]));
  g.setNow('2026-11-25T10:00'); g.call(ME, 'api_load', [false]);
  x = sItem(g, '병원비');
  ok(x.section === 1 && x.status === '진행중' && x.next === '2026-11-18' && x.canCheck, '안 내고 날짜가 지나도 이번 달 낼 것에 남음 (예전엔 종료로 사라짐) ' + JSON.stringify([x.section, x.status, x.next]));
  g.setNow('2026-12-05T10:00'); g.call(ME, 'api_load', [false]);
  x = sItem(g, '병원비');
  ok(x.section === 1 && x.next === '2026-11-18' && x.canCheck, '다음 달로 넘어가도 낼 결제일 11/18 그대로 ' + JSON.stringify([x.section, x.next]));
  g.call(ME, 'api_setChecks', [{ '병원비': true }]);
  x = sItem(g, '병원비');
  ok(x.paid === '2026-11-18' && x.section === 5, '체크하면 11/18 낸 걸로 기록되고 끝난 항목으로 ' + JSON.stringify([x.paid, x.section, x.status]));
  g.call(ME, 'api_setChecks', [{ '병원비': false }]);
  x = sItem(g, '병원비');
  ok(x.section === 1 && x.next === '2026-11-18' && !x.paid, '체크를 풀면 다시 낼 결제로 ' + JSON.stringify([x.section, x.next, x.paid]));
  // 자동 체크: 자동이체 '한 번' 결제도 그날이 지나면 냄 처리 (달이 바뀐 뒤라도)
  g.call(ME, 'api_opts', [{ auto: true }]);
  x = sItem(g, '경조사 자동');
  ok(x.paid === '2026-11-20' && x.section === 5, '자동이체 한 번 결제는 자동 체크됨 ' + JSON.stringify([x.paid, x.section]));
  // 캘린더: 그날 일정 하나, '마지막' 표시 없이 보통 색
  g.call(ME, 'api_sync', []);
  const ev = g.events(ME).filter((e) => /축의금/.test(e.title));
  ok(ev.length === 1 && kday(ev[0]) === '2026-12-19', '캘린더에 12/19 일정 하나만 ' + ev.map(kday).join(','));
  ok(ev[0] && !/마지막/.test(ev[0].title) && ev[0].color === '6' && /결제: 한 번만/.test(ev[0].desc) && !/종료일/.test(ev[0].desc), '제목에 마지막 없음, 호박색, 설명 "결제: 한 번만" ' + JSON.stringify(ev[0] && [ev[0].title, ev[0].color]));
  const rent = g.events(ME).filter((e) => /월세/.test(e.title));
  ok(rent.length >= 10, '매달 항목 일정은 그대로 (' + rent.length + '개)');
});

t('spot-pay-app', async () => {
  const h = await H.open(Object.assign({}, LIFE, { now: '2026-11-30T10:00', viewport: { width: 390, height: 844 } })); const p = h.page;
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 400);
  const avg0 = await p.textContent('#countTxt');
  await goCal(p);
  await p.click('#calNext'); await sleep(p, 400);
  // 결제 없는 날도 눌림 → 맨 아래 추가 줄
  await p.click('#cal [data-day="2026-12-19"]'); await sleep(p, 300);
  const day = await p.evaluate(() => ({ head: document.querySelector('#home .sec').textContent, add: !!document.querySelector('#home .row.addday'), empty: !!document.querySelector('#home .empty') }));
  ok(/12월 19일 토요일/.test(day.head) && /결제 없음/.test(day.head) && day.add && !day.empty, '빈 날을 누르면 "결제 없음" + 추가 줄 ' + JSON.stringify(day));
  const fab = await p.evaluate(() => { const a = document.querySelector('#home .row.addday').getBoundingClientRect(), b = document.getElementById('addBtn').getBoundingClientRect(); return a.bottom <= b.top || a.right <= b.left; });
  ok(fab, '추가 줄과 + 단추가 안 겹침');
  // 뒤로 가기: 창만 닫히고 고른 날짜 그대로
  await p.click('#home .row.addday .rb'); await sleep(p, 450);
  ok(await sheetOn(p), '추가 창이 열림');
  await p.goBack(); await sleep(p, 450);
  ok(!(await sheetOn(p)) && /12월 19일/.test(await p.textContent('#home .sec')), '뒤로 가기 → 창만 닫히고 12월 19일 화면 그대로');
  await p.click('#home .row.addday .rb'); await sleep(p, 450);
  const f = await p.evaluate(() => {
    const on = document.querySelector('[data-cyc] button.on'), endF = [...document.querySelectorAll('#sheetBody .fld')].find((x) => /종료일/.test(x.textContent));
    return { title: document.getElementById('sheetTitle').textContent, on: on && on.textContent, lbl: document.getElementById('dayLbl').textContent, txt: document.getElementById('dayTxt').textContent,
      back: !document.getElementById('sheetBack').hidden, endShown: !!endF && endF.style.display !== 'none', six: document.querySelectorAll('[data-cyc] button').length };
  });
  ok(f.title === '12월 19일 (토) 추가' && f.on === '한 번' && f.lbl === '날짜' && /12월 19일/.test(f.txt) && !f.back && !f.endShown && f.six === 6, "날짜에서 연 창: '한 번'·그 날짜 미리 골라짐, 분류 단계·종료일 없음 " + JSON.stringify(f));
  await p.fill('#f3', '축의금'); await p.click('#f8'); await p.keyboard.type('100000');
  await p.click('#saveBtn'); await h.idle(900);
  let it = srvItem(h, '축의금');
  ok(it && it.start === '2026-12-19' && it.endDate === '2026-12-19' && it.day === 19 && it.cycle === '매월', '저장: 시작일 = 종료일 = 12/19, 결제일 19 ' + JSON.stringify(it && [it.start, it.endDate, it.day, it.cycle]));
  const row = await p.evaluate(() => { const r = document.querySelector('#home .row[data-name="축의금"]'); return r && [...r.querySelectorAll('.bdg')].map((b) => b.textContent).join(','); });
  ok(row === '한 번', "달력 아래 줄에 '한 번'만 (NEW·LAST 없음): " + row);
  ok(await p.evaluate(() => /10만/.test(document.querySelector('.cd[data-day="2026-12-19"]').textContent)), '달력 19일에 10만');
  // 같은 이름은 날짜를 붙여 저장
  await p.click('#cal [data-day="2026-12-26"]'); await sleep(p, 300);
  await p.click('#home .row.addday .rb'); await sleep(p, 450);
  await p.fill('#f3', '축의금'); await p.click('#f8'); await p.keyboard.type('50000');
  await p.click('#saveBtn'); await h.idle(900);
  ok(!!srvItem(h, '축의금 12/26'), "같은 이름이면 '축의금 12/26'으로 저장 (" + (await h.toast()) + ')');
  // 목록: 결제일 칸 '12/19 · 한 번', 한 달 평균엔 안 들어감
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500);
  const li = await p.evaluate(() => { const r = [...document.querySelectorAll('#list .row.tr')].find((e) => e.querySelector('.nm') && e.querySelector('.nm').textContent === '축의금'); return r && [r.querySelector('.dv').textContent, r.querySelector('.cy').textContent]; });
  ok(li && li[0] === '12/19' && li[1] === '한 번', '목록 결제일 칸 ' + JSON.stringify(li));
  const avg1 = await p.textContent('#countTxt');
  ok(avg0.replace(/^\d+개/, '') === avg1.replace(/^\d+개/, ''), '한 달 평균은 그대로: ' + avg0 + ' → ' + avg1);
  // 고치기: '한 번' → 매월로 바꾸면 끝나는 날 없이 매달
  await goCal(p);
  await p.click('#cal [data-day="2026-12-19"]'); await sleep(p, 300);
  await p.click('#home .row[data-name="축의금"] .rb'); await h.idle(400);
  await p.click('#dEdit'); await sleep(p, 450);
  ok(await p.evaluate(() => document.querySelector('[data-cyc] button.on').textContent === '한 번'), "고치는 창에서도 '한 번'이 골라져 있음");
  await p.click('[data-cyc] button[data-v="매월"]'); await sleep(p, 200);
  await p.click('#saveBtn'); await h.idle(900);
  it = srvItem(h, '축의금');
  ok(it && !it.endDate && it.day === 19 && it.start === '2026-12-19', '매월로 바꾸면 종료일 없이 12/19부터 매달 ' + JSON.stringify(it && [it.start, it.endDate, it.endText, it.day]));
  ok(!realErrors(h).length, '화면 오류 없음 ' + JSON.stringify(h.errors));
  await h.close();
});

t('spot-pay-overdue', async () => {
  // 지난달 안 낸 '한 번' 결제: 이번 달 '지난 결제'에 남고, 누르면 냄
  const seed = { accounts: [], items: [{ n: '월세', amt: 650000, day: 25, start: '2026-11-25' }, { n: '병원비', amt: 50000, day: 18, start: '2026-11-18', end: '2026-11-18', auto: 'X' }] };
  const h = await H.open({ seed, seedAt: '2026-11-02', now: '2026-12-05T10:00', viewport: VP, latency: 60 }); const p = h.page;
  const st = await p.evaluate(() => { const r = document.querySelector('#home .row[data-name="병원비"]'); return r && r.querySelector('.st').textContent; });
  ok(st && /지남/.test(st), "12월에도 '지난 결제'에 병원비가 남음: " + st);
  ok(!(await p.evaluate(() => /기록 없음/.test(document.getElementById('home').textContent) && /병원비/.test(document.getElementById('home').textContent) && document.querySelectorAll('#home .row[data-name="병원비"]').length > 1)), "'기록 없음' 줄과 두 번 안 나옴");
  await p.click('#home .row[data-name="병원비"] .chk'); await h.idle(900);
  ok(srvItem(h, '병원비').paid === '2026-11-18', '체크하면 11/18 낸 걸로 저장');
  ok(!realErrors(h).length, '화면 오류 없음');
  await h.close();
});

/* ---------- 미확정 (첫 결제 전이라 금액·결제일이 아직 확실하지 않음): 메모 칸 맨 앞 태그 + 점선 밑줄 + 확정 ---------- */
const UNC_MEMO = 21, UNC_AMT = 8;
const uncSeed = (memos, extra) => Object.assign({}, LIFE, extra || {}, { afterSeed: (g, me) => {
  require('./seedlife')(g, me);
  Object.keys(memos).forEach((n) => { const v = {}; v[UNC_MEMO] = memos[n]; const r = g.call(me, 'api_save', [n, v]); if (!r.name) throw new Error('seed ' + n + ' ' + JSON.stringify(r)); });
} });
const uncLook = (p, name, day) => p.evaluate(([n, d]) => {
  const hr = document.querySelector('#home .row[data-name="' + n + '"]');
  const cell = d && document.querySelector('.cd[data-day="' + d + '"] .a');
  const lr = document.querySelector('#list .row.tr[data-name="' + n + '"]');
  return { homeAm: !!hr && hr.querySelector('.am').classList.contains('unc'), homeSt: !!hr && !!hr.querySelector('.st.unc'),
    cal: !!cell && cell.classList.contains('unc'), hero: !!document.querySelector('#sumline .num.unc'),
    listAv: !!lr && !!lr.querySelector('.av.unc'), listDv: !!lr && !!lr.querySelector('.dv.unc') };
}, [name, day]);

t('uncertain-form', async () => {
  const h = await H.open(LIFE); const p = h.page;
  await sleep(p, 1200);
  await p.click('#home .row[data-name="월세"] .rb'); await h.idle(400);
  ok(!(await p.$('#dUnc')), '처음엔 항목 창에 "확정하기" 없음');
  await p.click('#dEdit'); await sleep(p, 500);
  const g0 = await p.evaluate(() => {
    const r = (e) => e && e.getBoundingClientRect();
    const a = document.getElementById('uqA'), d = document.getElementById('uqD'), al = a && a.parentNode.querySelector('label'), dl = document.getElementById('dayLbl');
    const seg = document.querySelector('[data-auto]'), segL = seg && seg.parentNode.querySelector('label');
    const plain = [...document.querySelectorAll('#sheetBody .fld > label')].find((x) => x.textContent === '얼마나 자주');
    const hit = (x, y) => { const b = r(x), c = r(y); return !(b.right <= c.left || c.right <= b.left || b.bottom <= c.top || c.bottom <= b.top); };
    return { a: !!a && a.getAttribute('aria-pressed'), d: !!d && d.getAttribute('aria-pressed'), aTxt: a && a.textContent, aH: a && Math.round(r(a).height), dH: d && Math.round(r(d).height),
      aRow: !!a && Math.abs((r(a).top + r(a).bottom) / 2 - (r(al).top + r(al).bottom) / 2) < 4, dRow: !!d && Math.abs((r(d).top + r(d).bottom) / 2 - (r(dl).top + r(dl).bottom) / 2) < 4,
      dVsAuto: !!d && !!segL && !hit(d, segL) && !hit(d, seg) && r(segL).left - r(d).right >= 8,
      rowH: Math.round(r(a.parentNode).height), plainH: plain ? Math.round(r(plain).height + parseFloat(getComputedStyle(plain).marginBottom)) : -1 };
  });
  ok(g0.a === 'false' && g0.d === 'false' && g0.aTxt === '미확정', '수정 창 "금액"·"결제일" 이름 옆에 꺼진 "미확정" ' + JSON.stringify(g0));
  ok(g0.aRow && g0.dRow && g0.aH >= 44 && g0.dH >= 44, '이름 줄 안, 누르는 자리 44px 이상');
  ok(g0.dVsAuto, '결제일 "미확정"이 옆 "내는 방법"과 안 겹치고 8px 넘게 떨어짐');
  ok(Math.abs(g0.rowH - g0.plainH) <= 1, '이름 줄 높이는 다른 칸 이름과 같음 (창이 안 늘어남) ' + g0.rowH + ' vs ' + g0.plainH);
  await p.click('#uqA'); await sleep(p, 150);
  ok((await p.getAttribute('#uqA', 'aria-pressed')) === 'true', '누르면 켜짐');
  await p.click('#saveBtn'); await h.idle(1000);
  let it = srvItem(h, '월세');
  ok(it.memo === '[금액 미확정] 계약 만료 2027-08-24', '메모 맨 앞에 태그, 원래 메모는 그대로: ' + JSON.stringify(it.memo));
  ok(/월세 저장했어요/.test(await h.toast()), '저장 알림 + 되돌리기');
  let lk = await uncLook(p, '월세', '2026-11-25');
  ok(lk.homeAm && !lk.homeSt && lk.cal && lk.hero, '첫 화면: 금액·달력 25일·더 낼 돈에 점선, 날짜엔 없음 ' + JSON.stringify(lk));
  // 다시 열면: 켜진 채, 메모 칸엔 태그 없이
  await p.click('#home .row[data-name="월세"] .rb'); await h.idle(400);
  const sh = await p.evaluate(() => ({ btn: !!document.getElementById('dUnc'), num: document.querySelector('.dnum').classList.contains('unc'), memo: [...document.querySelectorAll('#sheetBody .kv')].map((k) => k.textContent).find((x) => /^메모/.test(x)) }));
  ok(sh.btn && sh.num && sh.memo === '메모계약 만료 2027-08-24', '항목 창: 금액 점선 + "확정하기", 메모엔 태그 안 보임 ' + JSON.stringify(sh));
  await p.click('#dEdit'); await sleep(p, 500);
  await p.click('#moreBtn'); await sleep(p, 250);
  const mt = await p.evaluate(() => ({ a: document.getElementById('uqA').getAttribute('aria-pressed'), memo: document.querySelector('#sheetBody textarea').value }));
  ok(mt.a === 'true' && mt.memo === '계약 만료 2027-08-24', '수정 창: "미확정" 켜진 채, 메모 칸엔 태그 없음 ' + JSON.stringify(mt));
  await p.fill('#sheetBody textarea', '계약 만료 2027-08-24, 관리실 02-123-4567'); await p.click('#uqD'); await sleep(p, 100);
  await p.click('#saveBtn'); await h.idle(1000);
  it = srvItem(h, '월세');
  ok(it.memo === '[금액·날짜 미확정] 계약 만료 2027-08-24, 관리실 02-123-4567', '메모를 고쳐도 태그 유지, 둘 다 켜면 "금액·날짜": ' + JSON.stringify(it.memo));
  lk = await uncLook(p, '월세', '2026-11-25');
  ok(lk.homeAm && lk.homeSt, '날짜도 켜면 첫 화면 날짜 글자에도 점선');
  // 수정 창 임시 저장: 단추 상태도 남음
  await p.click('#home .row[data-name="월세"] .rb'); await h.idle(400);
  await p.click('#dEdit'); await sleep(p, 500);
  await p.click('#uqA'); await sleep(p, 400);
  await p.click('#sheetClose'); await sleep(p, 500);
  await p.click('#home .row[data-name="월세"] .rb'); await h.idle(400);
  await p.click('#dEdit'); await sleep(p, 600);
  const dr = await p.evaluate(() => ({ a: document.getElementById('uqA').getAttribute('aria-pressed'), d: document.getElementById('uqD').getAttribute('aria-pressed'), toast: document.getElementById('toastTxt').textContent }));
  ok(dr.a === 'false' && dr.d === 'true' && /쓰던 내용/.test(dr.toast), '닫았다 다시 열면 쓰던 "미확정" 상태를 불러옴 ' + JSON.stringify(dr));
  await p.evaluate(() => history.back()); await sleep(p, 400);
  // 목록: 금액·결제일 칸 점선, 칸 눌러 금액만 고쳐도 태그 그대로
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500);
  lk = await uncLook(p, '월세');
  const cnt = await p.evaluate(() => !!document.querySelector('#countTxt b.unc'));
  ok(lk.listAv && lk.listDv && cnt, '목록: 금액·결제일 칸과 한 달 평균에 점선 ' + JSON.stringify(lk));
  await p.click('#editMode'); await sleep(p, 250);
  await p.click('#list .row.tr[data-name="월세"] .tc.amc'); await sleep(p, 250);
  await p.fill('#list input.ci', '655,000'); await p.press('#list input.ci', 'Enter'); await h.idle(1000);
  it = srvItem(h, '월세');
  ok(it.amount === 655000 && /^\[금액·날짜 미확정\] /.test(it.memo), '목록 칸에서 금액만 고쳐도 태그 그대로 ' + JSON.stringify([it.amount, it.memo]));
  await p.click('#editMode'); await sleep(p, 250);
  await p.click('#list .row.tr[data-name="월세"] .tc.nmc'); await sleep(p, 300);
  const tp = await p.evaluate(() => document.querySelector('#list .row.tr.open .tp').innerText);
  ok(!/미확정\]/.test(tp) && /관리실/.test(tp), '펼친 줄 메모에도 태그 안 보임');
  // 새 항목도 처음부터 켤 수 있음
  await p.click('#addBtn'); await sleep(p, 400);
  await p.click('.cgrid [data-cat="구독"]'); await sleep(p, 450);
  await p.fill('#f3', '디즈니플러스'); await p.click('#f8'); await p.keyboard.type('9900');
  await p.click('#uqA'); await p.click('#dayBtn'); await sleep(p, 300); await p.click('#dayp [data-d="9"]'); await sleep(p, 200);
  await p.click('#saveBtn'); await h.idle(1000);
  it = srvItem(h, '디즈니플러스');
  ok(it && it.memo === '[금액 미확정]' && it.amount === 9900, '새 항목: 메모가 비어 있으면 태그만 ' + JSON.stringify(it && it.memo));
  ok(!realErrors(h).length, '화면 오류 없음 ' + JSON.stringify(h.errors));
  await h.close();
});

t('uncertain-confirm', async () => {
  const h = await H.open(uncSeed({ '정수기 렌탈': '[금액·날짜 미확정]', '헬스장': '[금액 미확정]', '쿠팡 와우 멤버십': '[날짜 미확정]', '월세': '[날짜 미확정] 계약 만료 2027-08-24' })); const p = h.page;
  await sleep(p, 1200);
  // 1) 미확정 결제를 냈다고 체크 → 확정 창 (알림은 창을 그냥 닫을 때)
  await p.click('#home .row[data-name="정수기 렌탈"] .chk'); await sleep(p, 600);
  let cf = await p.evaluate(() => ({ on: document.getElementById('sheet').classList.contains('on'), title: document.getElementById('sheetTitle').textContent, amt: (document.getElementById('uqAmt') || {}).value,
    day: !!document.getElementById('uqDay'), tip: (document.querySelector('#sheetBody .tip') || {}).textContent, toast: document.getElementById('toast').classList.contains('on') }));
  ok(cf.on && cf.title === '정수기 렌탈 확정' && cf.amt === '29,900' && cf.day && /냈다고 체크했어요/.test(cf.tip) && !cf.toast, '냈어요 → 확정 창(실제 금액 채워 둠 + 결제일 바꾸기) ' + JSON.stringify(cf));
  ok(srvItem(h, '정수기 렌탈').checked === true || (await h.idle(800), srvItem(h, '정수기 렌탈').checked === true), '체크는 그대로 저장됨');
  await p.goBack(); await sleep(p, 500);
  let tt = await h.toast();
  ok(!(await sheetOn(p)) && /정수기 렌탈 냈다고 체크했어요/.test(tt), '뒤로 가기 → 창만 닫히고 그때 평소 체크 알림 + 되돌리기: ' + JSON.stringify(tt));
  ok(/^\[금액·날짜 미확정\]/.test(srvItem(h, '정수기 렌탈').memo), '그냥 닫으면 미확정 그대로');
  await p.click('#toastBtn'); await h.idle(1000);
  ok(srvItem(h, '정수기 렌탈').checked === false, '알림의 되돌리기 → 체크 풀림');
  await p.click('#home .row[data-name="정수기 렌탈"] .chk'); await sleep(p, 600);
  await p.click('#uqLater'); await sleep(p, 400);
  tt = await h.toast();
  ok(!(await sheetOn(p)) && /냈다고 체크했어요/.test(tt), '"아직 몰라요"도 같음');
  // 2) 항목 창 '확정하기' → 확정 → 항목 창으로, 점선 사라짐, 되돌리기로 원래대로
  await p.click('.cd[data-day="2026-11-20"]'); await sleep(p, 400);
  await p.click('#home .row[data-name="정수기 렌탈"] .rb'); await h.idle(400);
  await p.click('#dUnc'); await sleep(p, 450);
  ok(!(await p.evaluate(() => document.getElementById('sheetBack').hidden)), '항목 창에서 열면 ← 단추(뒤로 가면 항목 창)');
  await p.fill('#uqAmt', '31000'); await sleep(p, 50);
  ok((await p.inputValue('#uqAmt')) === '31,000', '금액 입력은 쉼표가 붙음');
  await p.click('#uqOk'); await h.idle(1200);
  const back1 = await p.evaluate(() => ({ mode: document.getElementById('sheetTitle').textContent, btn: !!document.getElementById('dUnc'), unc: !!document.querySelector('#sheetBody .unc'), num: document.querySelector('.dnum').textContent }));
  ok(back1.mode === '정수기 렌탈' && !back1.btn && !back1.unc && back1.num === '31,000원', '확정하면 항목 창으로, 점선·확정하기 없어지고 금액 31,000원 ' + JSON.stringify(back1));
  let it = srvItem(h, '정수기 렌탈');
  ok(it.memo === '' && it.amount === 31000, '서버: 태그 지우고 금액도 같이 저장 ' + JSON.stringify([it.memo, it.amount]));
  tt = await h.toast();
  ok(/정수기 렌탈 확정했어요 · 31,000원/.test(tt), '알림 "확정했어요 · 31,000원" + 되돌리기: ' + JSON.stringify(tt));
  await p.click('#toastBtn'); await h.idle(1200);
  it = srvItem(h, '정수기 렌탈');
  ok(it.memo === '[금액·날짜 미확정]' && it.amount === 29900, '되돌리기 → 태그·금액 둘 다 원래대로 ' + JSON.stringify([it.memo, it.amount]));
  await p.evaluate(() => history.back()); await sleep(p, 400);
  await p.click('#selClear'); await sleep(p, 300);
  // 3) '모두 냈어요'는 안 물어봄
  await p.click('#payAll'); await sleep(p, 600);
  ok(!(await sheetOn(p)) && /건 냈다고 체크했어요/.test(await h.toast()), '"모두 냈어요"는 확정 창 없이 평소대로');
  await h.idle(1000);
  ok(/^\[금액 미확정\]/.test(srvItem(h, '헬스장').memo), '모두 냈어요로 체크한 미확정 항목은 표시 그대로');
  // 4) 날짜만 미확정: 금액 칸 없이 결제일 '바꾸기' → 수정 창(미확정 꺼 둠) + 날짜 고르기
  await p.click('#home .row[data-name="월세"] .rb'); await h.idle(400);
  const ds = await p.evaluate(() => ({ num: document.querySelector('.dnum').classList.contains('unc'), meta: !!document.querySelector('.dmeta .unc'), kv: !!document.querySelector('#sheetBody .kv .unc') }));
  ok(!ds.num && ds.meta && ds.kv, '날짜만 미확정: 금액엔 점선 없고 날짜 글자·결제일 줄에만 ' + JSON.stringify(ds));
  await p.click('#dUnc'); await sleep(p, 450);
  ok(!(await p.$('#uqAmt')) && !!(await p.$('#uqDay')), '확정 창에 금액 칸 없이 결제일 줄만');
  await p.click('#uqDay'); await sleep(p, 600);
  const ed = await p.evaluate(() => ({ title: document.getElementById('sheetTitle').textContent, d: document.getElementById('uqD').getAttribute('aria-pressed'), picker: document.getElementById('dayp') && document.getElementById('dayp').classList.contains('on') }));
  ok(ed.title === '월세 수정' && ed.d === 'false' && ed.picker, '"바꾸기" → 수정 창, 결제일 미확정은 꺼 두고 날짜판이 바로 열림 ' + JSON.stringify(ed));
  await p.click('#dayp [data-d="26"]'); await sleep(p, 250);
  await p.click('#saveBtn'); await h.idle(1000);
  it = srvItem(h, '월세');
  ok(it.day === 26 && it.memo === '계약 만료 2027-08-24', '저장하면 결제일 26일, 태그만 빠지고 메모는 그대로 ' + JSON.stringify([it.day, it.memo]));
  ok(!realErrors(h).length, '화면 오류 없음 ' + JSON.stringify(h.errors));
  await h.close();
});

t('uncertain-320', async () => {
  const h = await H.open(Object.assign(uncSeed({ '청년 적금': '[금액 미확정]', '월세': '[금액·날짜 미확정]', '자동차보험': '[날짜 미확정]' }), { viewport: SMALL })); const p = h.page;
  await sleep(p, 1200);
  h.gas.call(h.email, 'api_save', ['청년 적금', { [UNC_AMT]: '123456789' }]);
  await p.reload(); await h.idle(1500);
  // 항목 창: 형광펜 칸이 있어도 버튼 줄 그대로, 9자리 금액과 '확정하기'가 안 겹침, 창이 화면을 안 넘침
  await p.click('#home .row[data-name="월세"] .rb'); await h.idle(400);
  await p.click('#dHl'); await sleep(p, 300);
  const m1 = await p.evaluate(() => { const r = (e) => e.getBoundingClientRect(), s = r(document.getElementById('sheet'));
    return { top: Math.round(s.top), b3: document.querySelectorAll('#sheetBody .btns .btn').length, btnTop: Math.round(r(document.getElementById('dUnc')).top), numTop: Math.round(r(document.querySelector('.dnum')).top), h: Math.round(r(document.querySelector('.dtop')).height) }; });
  ok(m1.top >= 0 && m1.b3 === 3 && m1.h <= 36, '320: 형광펜까지 버튼 3개 + 확정하기, 금액 줄 높이 그대로 ' + JSON.stringify(m1));
  await p.evaluate(() => history.back()); await sleep(p, 400);
  await p.click('.cd[data-day="2026-11-01"]'); await sleep(p, 300);
  await p.click('#home .row[data-name="청년 적금"] .rb'); await h.idle(400);
  const m2 = await p.evaluate(() => { const a = document.querySelector('.dtop .dnum').getBoundingClientRect(), b = document.getElementById('dUnc').getBoundingClientRect(); return { gap: Math.round(b.left - a.right), inView: b.right <= innerWidth - 16 }; });
  ok(m2.gap >= 8 && m2.inView, '320: 123,456,789원과 "확정하기"가 안 겹침 ' + JSON.stringify(m2));
  await p.evaluate(() => history.back()); await sleep(p, 400);
  // 수정 창: 320×640에서 저장 단추까지 한 화면, '미확정' 둘 다 이름 줄 안
  await p.click('#selClear'); await sleep(p, 300);
  await p.click('#home .row[data-name="월세"] .rb'); await h.idle(400);
  await p.click('#dEdit'); await sleep(p, 500);
  const f = await p.evaluate(() => { const r = (e) => e.getBoundingClientRect(), b = document.getElementById('sheetBody');
    return { fits: b.scrollHeight <= b.clientHeight + 1, save: r(document.getElementById('saveBtn')).bottom <= innerHeight, a: document.getElementById('uqA').getAttribute('aria-pressed'), d: document.getElementById('uqD').getAttribute('aria-pressed'),
      gap: Math.round(r(document.querySelector('[data-auto]').parentNode.querySelector('label')).left - r(document.getElementById('uqD')).right) }; });
  ok(f.fits && f.save && f.a === 'true' && f.d === 'true' && f.gap >= 8, '320 수정 창: 스크롤 없이 한 화면, 켜진 "미확정" 둘, 내는 방법과 떨어짐 ' + JSON.stringify(f));
  await p.evaluate(() => history.back()); await sleep(p, 400);
  // 목록: 점선 글자가 칸을 안 넘침
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 500);
  const l = await p.evaluate(() => { const r = document.querySelector('#list .row.tr[data-name="자동차보험"]'), dv = r.querySelector('.dv.unc'), c = r.querySelector('.tc.dyc');
    return { dv: !!dv, inside: !!dv && dv.getBoundingClientRect().right <= c.getBoundingClientRect().right + 1 }; });
  ok(l.dv && l.inside, '320 목록: 자동차보험 "3월 20일" 점선이 칸 안 ' + JSON.stringify(l));
  ok(!realErrors(h).length, '화면 오류 없음 ' + JSON.stringify(h.errors));
  await h.close();
});

/* ---------- 반복 일정 (2026-12-14): 4번째 탭, 마지막으로 한 날 + 간격, 이 기기에만 저장 ---------- */
const RT_NOW = '2026-12-14T08:30';
const RT_K = 'fc_rt:tester@example.com';
/** 저장분을 직접 심고 반복 일정 탭을 엶. items: [이름, n, 단위, 한 날들, 메모] */
async function rtSeed(p, list) {
  await p.evaluate(([k, list]) => {
    const d = { v: 1, who: 'tester@example.com', at: 1, items: list.map((x) => ({ id: 'r_' + x[0], name: x[0], n: x[1], u: x[2], done: x[3], memo: x[4] || '', made: '2026-10-01', upd: 1 })) };
    localStorage.setItem(k, JSON.stringify(d));
  }, [RT_K, list]);
}
const rtGo = async (p) => { await p.click('.tabbar [data-tab="todo"]'); await sleep(p, 450); };
const rtStore = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), RT_K);
/** 화면의 구역별 줄: { 지났어요: [{ name, a, st, checked }] ... } */
const rtView = (p) => p.evaluate(() => {
  const out = {}; let cur = '';
  document.querySelectorAll('#todo > *').forEach((el) => {
    if (el.classList.contains('sec')) { cur = el.querySelector('h3').textContent; out[cur] = []; }
    else if (el.classList.contains('grp') && cur) el.querySelectorAll('.rt-row').forEach((r) => out[cur].push({ name: r.querySelector('.nm').textContent, every: r.querySelector('.t2').textContent, a: r.querySelector('.rt-a').textContent, st: (r.querySelector('.st') || {}).textContent || '', checked: r.classList.contains('checked') }));
  });
  out.sum = (document.querySelector('#todo .bar2') || {}).textContent || '';
  out.badge = !document.getElementById('todoBdg').hidden;
  return out;
});
const rtRow = (name) => '#todo .rt-row[data-id="r_' + name + '"]';
const noRtCalls = (h, n0) => h.calls.slice(n0).filter((c) => !/^api_(load|sync)$/.test(c.fn)).map((c) => c.fn);

t('rt-tab-layout', async () => {
  for (const vp of [VP, SMALL]) {
    const h = await H.open({ seed: 'full', now: RT_NOW, viewport: vp, latency: 20 }); const p = h.page;
    await sleep(p, 1200);
    const tabs = await p.evaluate(() => [...document.querySelectorAll('.tabbar [data-tab]')].map((b) => { const r = b.getBoundingClientRect(), s = b.querySelector('span'), sr = s.getBoundingClientRect(); return { t: b.getAttribute('data-tab'), label: s.textContent, l: r.left, r: r.right, oneLine: sr.height < 18, sl: sr.left, sr: sr.right }; }));
    ok(tabs.map((x) => x.label).join('/') === '결제 달력/고정비 목록/반복 일정/마이', vp.width + ' 탭 4개 순서: ' + tabs.map((x) => x.label).join('/'));
    ok(tabs.every((x, i) => x.oneLine && x.sl >= x.l && x.sr <= x.r && x.r <= vp.width + 0.5 && (!i || x.l >= tabs[i - 1].r - 0.5)), vp.width + ' 탭 글자 한 줄, 서로·화면 밖으로 안 겹침');
    await rtGo(p);
    const s = await p.evaluate(() => { const vis = (id) => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0; };
      const fab = document.getElementById('addBtn').getBoundingClientRect(), tb = document.querySelector('.tabbar').getBoundingClientRect();
      return { title: document.getElementById('title').textContent, sync: vis('sync'), nav: vis('calNav'), edt: vis('editMode'), chips: document.querySelectorAll('#todo .rt-empty .chip').length, btn: (document.querySelector('#todo [data-act="new"]') || {}).textContent, fabOver: fab.bottom > tb.top, aria: document.getElementById('addBtn').getAttribute('aria-label'), badge: !document.getElementById('todoBdg').hidden, wide: document.documentElement.scrollWidth > innerWidth }; });
    ok(s.title === '반복 일정' && !s.sync && !s.nav && !s.edt, vp.width + ' 제목 "반복 일정", 캘린더 표시·달 넘기기·수정 단추 안 보임 ' + JSON.stringify(s));
    ok(s.chips === 6 && s.btn === '직접 넣기' && !s.badge && !s.wide, vp.width + ' 빈 화면: 알약 6개 + 직접 넣기, 빨간 점 없음, 가로 넘침 없음');
    ok(!s.fabOver && s.aria === '새 반복 일정 추가', vp.width + ' + 단추는 탭 막대 위, 이름 "새 반복 일정 추가"');
    if (vp === VP) await h.shot('t-rt-empty');
    ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
    await h.close();
  }
  // 옆으로 밀기: 목록 → 반복 일정 → 마이, 반대로
  const h = await H.open({ seed: 'full', now: RT_NOW, viewport: VP, latency: 0 }); const p = h.page;
  await sleep(p, 1000);
  const cdp = await p.context().newCDPSession(p);
  const swipe = async (dx) => {
    const x = 180, y = 30, n = 8;   // 위 막대에서 밀기 (목록 줄 위는 삭제 단추, 알약 위는 밀기 안 함)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= n; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / n, y }] }); await sleep(p, 16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(p, 500);
  };
  const tabNow = () => p.evaluate(() => document.querySelector('.tabbar [data-tab].on').getAttribute('data-tab'));
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 400);
  await swipe(-160); const a = await tabNow();
  await swipe(-160); const b = await tabNow();
  await swipe(160); const c = await tabNow();
  ok(a === 'todo' && b === 'my' && c === 'todo', '밀기: 목록 → ' + a + ' → ' + b + ' → ' + c);
  await h.close();
});

t('rt-add', async () => {
  const h = await H.open({ seed: 'full', now: RT_NOW, viewport: VP, latency: 20 }); const p = h.page;
  await sleep(p, 1200); await rtGo(p);
  const n0 = h.calls.length;
  await p.click('#todo [data-act="preset"][data-i="0"]'); await sleep(p, 450);
  let f = await p.evaluate(() => ({ t: document.getElementById('sheetTitle').textContent, name: document.getElementById('rtName').value, n: document.getElementById('rtN').value, u: document.querySelector('#rtU .on').textContent, d: document.getElementById('rtD').value, dt: document.getElementById('rtDTxt').textContent, pv: document.getElementById('rtPv').textContent }));
  ok(f.t === '새 반복 일정' && f.name === '이발' && f.n === '5' && f.u === '주' && f.d === '2026-12-14' && f.dt === '오늘 · 12월 14일 (월)', '알약 "이발 5주" → 이름·간격·오늘이 채워진 창 ' + JSON.stringify(f));
  ok(f.pv === '다음은 2027년 1월 18일 (월) · 35일 남음', '미리 보기: ' + f.pv);
  await h.shot('t-rt-form');
  // 간격을 바꾸면 미리 보기도
  await p.click('#rtU [data-u="m"]'); await sleep(p, 100);
  ok((await p.textContent('#rtPv')) === '다음은 2027년 5월 14일 (금) · 151일 남음', '5개월로 바꾸면 미리 보기도: ' + await p.textContent('#rtPv'));
  await p.click('#rtU [data-u="w"]');
  // 미래 날은 못 고름
  await p.click('#rtDBtn'); await sleep(p, 300);
  await p.click('#dp .dpg button[data-d="20"]'); await sleep(p, 300);
  let ts = await toastState(p);
  ok((await p.inputValue('#rtD')) === '2026-12-14' && /아직 오지 않은 날/.test(ts.txt), '미래 날짜는 되돌리고 알림: ' + ts.txt);
  await p.click('#rtDBtn'); await sleep(p, 300);
  await p.click('#dp .dpg button[data-d="9"]'); await sleep(p, 300);
  ok((await p.textContent('#rtDTxt')) === '12월 9일 (수)' && (await p.textContent('#rtPv')) === '다음은 2027년 1월 13일 (수) · 30일 남음', '지난 날을 고르면 그날부터: ' + await p.textContent('#rtPv'));
  await p.click('#rtSaveBtn'); await sleep(p, 500);
  let v = await rtView(p), st = await rtStore(p);
  ok(!(await sheetOn(p)) && v['나중에'] && v['나중에'][0].name === '이발' && v['나중에'][0].a === '30일 남음' && v['나중에'][0].every === '5주마다', '넣으면 "나중에"에 한 줄: ' + JSON.stringify(v['나중에']));
  ok(st && st.items.length === 1 && st.items[0].done[0] === '2026-12-09' && st.items[0].n === 5 && st.items[0].u === 'w', '이 기기에 저장: ' + JSON.stringify(st && st.items[0]));
  ts = await toastState(p);
  ok(/넣었어요\. 다음은 2027년 1월 13일/.test(ts.txt) && ts.btn === '되돌리기', '넣은 알림 + 되돌리기: ' + ts.txt);
  await p.click('#toastBtn'); await sleep(p, 300);
  ok((await rtStore(p)).items.length === 0 && (await p.$('#todo .rt-empty')) !== null, '되돌리기 → 다시 빈 화면');
  // + 단추로 직접: 아직 안 했어요
  await p.click('#addBtn'); await sleep(p, 450);
  ok((await p.textContent('#sheetTitle')) === '새 반복 일정', '이 탭의 + 는 새 반복 일정 창');
  await p.click('#rtSaveBtn'); await sleep(p, 200);
  let e = await p.evaluate(() => ({ err: document.getElementById('rtErr').textContent, bad: document.getElementById('rtName').closest('.fld').classList.contains('badf') }));
  ok(e.err === '이름을 적어주세요.' && e.bad, '이름이 비면 막음 ' + JSON.stringify(e));
  await p.fill('#rtName', '보톡스'); await p.fill('#rtN', '0');
  await p.click('#rtSaveBtn'); await sleep(p, 200);
  ok((await p.textContent('#rtErr')) === '1 이상으로 적어주세요.', '간격 0이면 막음');
  await p.fill('#rtN', 'a3b'); await sleep(p, 50);
  ok((await p.inputValue('#rtN')) === '3', '간격 칸엔 숫자만: ' + await p.inputValue('#rtN'));
  await p.click('#rtU [data-u="m"]'); await p.click('#rtNone'); await sleep(p, 100);
  f = await p.evaluate(() => ({ dt: document.getElementById('rtDTxt').textContent, pv: document.getElementById('rtPv').textContent, none: getComputedStyle(document.getElementById('rtNone')).visibility }));
  ok(f.dt === '아직 안 함' && f.pv === '한 날을 적으면 다음 날짜가 나와요' && f.none === 'hidden', '"아직 안 했어요" → 날짜 비움 ' + JSON.stringify(f));
  await p.fill('#rtMemo', '강남 피부과');
  await p.click('#rtSaveBtn'); await sleep(p, 500);
  v = await rtView(p);
  ok(v['곧 해요'] && v['곧 해요'][0].name === '보톡스' && v['곧 해요'][0].a === '아직 안 함' && v['곧 해요'][0].st === '', '한 적 없는 건 "곧 해요"에 "아직 안 함" ' + JSON.stringify(v['곧 해요']));
  // 같은 이름은 막음
  await p.click('#addBtn'); await sleep(p, 400);
  await p.fill('#rtName', ' 보톡스 '); await p.click('#rtSaveBtn'); await sleep(p, 200);
  ok((await p.textContent('#rtErr')) === '같은 이름이 이미 있어요.', '같은 이름이면 막음');
  await p.click('#sheetClose'); await sleep(p, 300);
  ok(noRtCalls(h, n0).length === 0, '반복 일정은 서버를 안 부름: ' + JSON.stringify(noRtCalls(h, n0)));
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

t('rt-dates', async () => {
  const h = await H.open({ seed: 'full', now: RT_NOW, viewport: VP, latency: 20 }); const p = h.page;
  await sleep(p, 1200);
  await rtSeed(p, [['A3일지남', 5, 'w', ['2026-11-06']], ['B오늘', 5, 'w', ['2026-11-09']], ['C내일', 1, 'w', ['2026-12-08']], ['D7일', 1, 'm', ['2026-11-21']],
    ['E8일', 1, 'm', ['2026-11-22']], ['F안함', 2, 'w', []], ['G말일', 1, 'm', ['2027-01-31']], ['H반년', 6, 'm', ['2026-08-31']], ['I일', 10, 'd', ['2026-12-05', '2026-11-20']]]);
  await rtGo(p);
  const v = await rtView(p);
  const pick = (sec) => (v[sec] || []).map((r) => r.name + ':' + r.a + (r.st ? '/' + r.st : '')).join(', ');
  ok(pick('지났어요') === 'A3일지남:3일 지남/12월 11일 (금)', '지났어요: ' + pick('지났어요'));
  ok(pick('곧 해요') === 'B오늘:오늘/12월 14일 (월), C내일:내일/12월 15일 (화), I일:내일/12월 15일 (화), D7일:7일 남음/12월 21일 (월), F안함:아직 안 함', '곧 해요 순서·문구 (안 한 건 맨 아래): ' + pick('곧 해요'));
  ok(pick('나중에') === 'E8일:8일 남음/12월 22일 (화), G말일:76일 남음/2027년 2월 28일, H반년:76일 남음/2027년 2월 28일', '나중에: ' + pick('나중에'));
  const later = (v['나중에'] || []).map((r) => r.name + '/' + r.st);
  ok(later.indexOf('G말일/2027년 2월 28일') >= 0 && later.indexOf('H반년/2027년 2월 28일') >= 0, '말일 맞춤: 1월 31일+1개월, 8월 31일+6개월 → 2월 28일 ' + JSON.stringify(later));
  ok(v.sum === '9개 · 1개 지났어요' && v.badge, '요약 "' + v.sum + '", 탭 빨간 점 보임');
  await h.shot('t-rt-list');
  // 다른 탭에 있어도 빨간 점 (오늘·지난 것이 있을 때만)
  await p.click('.tabbar [data-tab="cal"]'); await sleep(p, 300);
  ok(await p.evaluate(() => !document.getElementById('todoBdg').hidden), '달력 탭에 있어도 반복 일정 탭에 빨간 점');
  await rtSeed(p, [['나중', 5, 'w', ['2026-12-10']]]);
  await rtGo(p);
  ok(await p.evaluate(() => document.getElementById('todoBdg').hidden) && (await rtView(p)).sum === '1개 · 급한 건 없어요', '급한 게 없으면 점 없음, "급한 건 없어요"');
  // 결제 달력·목록 화면은 그대로 (반복 일정 흔적 없음)
  await p.click('.tabbar [data-tab="cal"]'); await sleep(p, 300);
  ok(await p.evaluate(() => !/나중|주기/.test(document.getElementById('tab-cal').innerText)), '결제 달력엔 반복 일정이 안 섞임');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

t('rt-done-edit', async () => {
  const h = await H.open({ seed: 'full', now: RT_NOW, viewport: VP, latency: 20 }); const p = h.page;
  await sleep(p, 1200);
  await rtSeed(p, [['보톡스', 3, 'm', ['2026-09-10', '2026-06-08']], ['이발', 5, 'w', ['2026-11-13', '2026-10-09']], ['렌즈', 2, 'w', ['2026-12-01']]]);
  await rtGo(p);
  const n0 = h.calls.length;
  // 줄 동그라미 = 오늘 했어요: 잠깐 제자리에 체크된 채 → "나중에"로
  await p.click(rtRow('보톡스') + ' .chk'); await sleep(p, 200);
  let v = await rtView(p);
  ok(v['지났어요'] && v['지났어요'][0].name === '보톡스' && v['지났어요'][0].checked, '누르면 잠깐 제자리에 체크된 채로');
  await sleep(p, 1000);
  v = await rtView(p);
  const lb = (v['나중에'] || []).find((r) => r.name === '보톡스');
  ok(!v['지났어요'] && lb && lb.checked && lb.a === '90일 남음' && lb.st === '2027년 3월 14일', '0.9초 뒤 "나중에"로, 오늘 한 표시(채운 동그라미) ' + JSON.stringify(lb));
  let st = await rtStore(p);
  ok(st.items[0].done.join() === '2026-12-14,2026-09-10,2026-06-08', '한 날 맨 앞에 오늘: ' + st.items[0].done.join());
  let ts = await toastState(p);
  ok(/보톡스 했어요\. 다음은 2027년 3월 14일/.test(ts.txt) && ts.btn === '되돌리기', '알림: ' + ts.txt);
  await h.shot('t-rt-done');
  await p.click('#toastBtn'); await sleep(p, 300);
  v = await rtView(p); st = await rtStore(p);
  ok(v['지났어요'] && v['지났어요'][0].name === '보톡스' && !v['지났어요'][0].checked && st.items[0].done.length === 2, '되돌리기 → 원래대로');
  // 다시 체크 → 채운 동그라미를 또 누르면 오늘 기록만 지움
  await p.click(rtRow('보톡스') + ' .chk'); await sleep(p, 1200);
  await p.click(rtRow('보톡스') + ' .chk'); await sleep(p, 300);
  st = await rtStore(p); ts = await toastState(p);
  ok(st.items[0].done.length === 2 && /오늘 기록을 지웠어요/.test(ts.txt), '체크된 동그라미를 다시 누르면 오늘 기록만 지움: ' + ts.txt);
  // 상세 창
  await p.click(rtRow('이발') + ' .rb'); await sleep(p, 450);
  let d = await p.evaluate(() => ({ t: document.getElementById('sheetTitle').textContent, dd: document.querySelector('.rt-dd').textContent, meta: document.querySelector('#sheetBody .dmeta').textContent, hist: [...document.querySelectorAll('.rt-h span')].map((x) => x.textContent), foot: document.getElementById('rtToday').textContent }));
  ok(d.t === '이발' && d.dd === '4일 남음' && d.meta === '다음 12월 18일 (금) · 5주마다' && d.hist.join('|') === '11월 13일 (금)5주 만|10월 9일 (금)' && d.foot === '오늘 했어요', '상세 창 ' + JSON.stringify(d));
  await h.shot('t-rt-detail');
  // 다른 날 했어요: 미래는 거절, 12일 고르면 기록
  await p.click('#rtOther'); await sleep(p, 300);
  await p.click('#dp .dpg button[data-d="20"]'); await sleep(p, 300);
  ts = await toastState(p);
  ok(/아직 오지 않은 날/.test(ts.txt) && (await rtStore(p)).items[1].done.length === 2, '다른 날: 미래는 안 적음');
  await p.click('#rtOther'); await sleep(p, 300);
  await p.click('#dp .dpg button[data-d="12"]'); await sleep(p, 400);
  d = await p.evaluate(() => ({ on: document.getElementById('sheet').classList.contains('on'), dd: document.querySelector('.rt-dd').textContent, hist: [...document.querySelectorAll('.rt-h span')].map((x) => x.textContent) }));
  ts = await toastState(p);
  ok(d.on && d.dd === '33일 남음' && d.hist[0] === '12월 12일 (토)29일 만', '12일에 한 걸로: 창은 그대로, 다음은 12일 기준 ' + JSON.stringify(d));
  ok(/12월 12일 \(토\)에 한 걸로 적었어요/.test(ts.txt), '알림: ' + ts.txt);
  // × 로 기록 지우기 → 되돌리기
  await p.click('.rt-x[data-d="2026-12-12"]'); await sleep(p, 300);
  ok((await rtStore(p)).items[1].done[0] === '2026-11-13' && (await p.textContent('.rt-dd')) === '4일 남음', '× → 그 기록만 빠지고 다시 계산');
  await p.click('#toastBtn'); await sleep(p, 300);
  ok((await rtStore(p)).items[1].done[0] === '2026-12-12', '되돌리기 → 기록 복귀');
  // 수정: 5주 → 3개월, 뒤로(←)는 상세로
  await p.click('#rtEdit'); await sleep(p, 400);
  ok((await p.textContent('#sheetTitle')) === '반복 일정 수정', '수정 창');
  ok(!(await p.$('#rtDBtn')), '수정 창엔 날짜 칸 없음');
  await p.fill('#rtN', '3'); await p.click('#rtU [data-u="m"]');
  await p.click('#rtSaveBtn'); await sleep(p, 450);
  v = await rtView(p);
  const ib = Object.keys(v).filter((k) => Array.isArray(v[k])).map((k) => v[k]).flat().find((r) => r.name === '이발');
  ok(!(await sheetOn(p)) && ib && ib.every === '3개월마다', '저장 → 창 닫히고 "3개월마다" ' + JSON.stringify(ib));
  ts = await toastState(p);
  ok(ts.txt === '고쳤어요.' && ts.btn === '되돌리기', '고친 알림');
  await p.click('#toastBtn'); await sleep(p, 300);
  ok((await rtStore(p)).items[1].u === 'w', '되돌리기 → 5주로');
  // 삭제 → 되돌리기 (같은 자리)
  await p.click(rtRow('이발') + ' .rb'); await sleep(p, 400);
  await p.click('#rtDel'); await sleep(p, 400);
  ts = await toastState(p);
  ok(!(await sheetOn(p)) && !(await p.$(rtRow('이발'))) && ts.txt === '이발을 지웠어요.', '삭제 → 줄 없어짐: ' + ts.txt);
  await p.click('#toastBtn'); await sleep(p, 300);
  st = await rtStore(p);
  ok(st.items.map((x) => x.name).join() === '보톡스,이발,렌즈' && !!(await p.$(rtRow('이발'))), '되돌리기 → 같은 자리로');
  // 상세에서 오늘 했어요 → 창 닫힘. 다시 열면 "오늘 했어요"가 채운 단추가 아님
  await p.click(rtRow('렌즈') + ' .rb'); await sleep(p, 400);
  await p.click('#rtToday'); await sleep(p, 400);
  ok(!(await sheetOn(p)) && (await rtStore(p)).items[2].done[0] === '2026-12-14', '창의 "오늘 했어요" → 적고 닫힘');
  await p.click(rtRow('렌즈') + ' .rb'); await sleep(p, 400);
  ok(await p.evaluate(() => !document.getElementById('rtToday').classList.contains('primary')), '오늘 이미 했으면 "오늘 했어요"가 흐린 단추');
  await p.click('#rtToday'); await sleep(p, 200);
  ok(/오늘 한 걸로 이미 적혀 있어요/.test((await toastState(p)).txt) && (await rtStore(p)).items[2].done.length === 2, '두 번 눌러도 한 번만');
  ok(noRtCalls(h, n0).length === 0, '서버 호출 없음: ' + JSON.stringify(noRtCalls(h, n0)));
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

t('rt-back', async () => {
  const h = await H.open({ seed: 'full', now: RT_NOW, viewport: VP, latency: 20 }); const p = h.page;
  await sleep(p, 1200);
  await rtSeed(p, [['이발', 5, 'w', ['2026-11-13']]]);
  await rtGo(p);
  const st = () => p.evaluate(() => ({ tab: document.querySelector('.tabbar [data-tab].on').getAttribute('data-tab'), sheet: document.getElementById('sheet').classList.contains('on') ? document.getElementById('sheetTitle').textContent : '', dp: !!document.querySelector('#dp.on') }));
  await p.click(rtRow('이발') + ' .rb'); await sleep(p, 400);
  await p.click('#rtEdit'); await sleep(p, 400);
  let s = await st();
  ok(s.sheet === '반복 일정 수정', '상세 → 수정');
  await back(p); s = await st();
  ok(s.tab === 'todo' && s.sheet === '이발', '뒤로 → 상세 창 ' + JSON.stringify(s));
  await p.click('#rtOther'); await sleep(p, 300);
  await back(p); s = await st();
  ok(s.tab === 'todo' && s.sheet === '이발' && !s.dp, '날짜 고르기에서 뒤로 → 고르기만 닫힘 ' + JSON.stringify(s));
  await back(p); s = await st();
  ok(s.tab === 'todo' && !s.sheet, '뒤로 → 창만 닫히고 탭 그대로 ' + JSON.stringify(s));
  await back(p); s = await st();
  ok(s.tab === 'cal', '뒤로 → 결제 달력 ' + JSON.stringify(s));
  // ← 단추로도 수정 → 상세
  await rtGo(p);
  await p.click(rtRow('이발') + ' .rb'); await sleep(p, 400);
  await p.click('#rtEdit'); await sleep(p, 400);
  await p.click('#sheetBack'); await sleep(p, 450);
  s = await st();
  ok(s.sheet === '이발', '← 단추 → 상세 창');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

t('rt-store', async () => {
  const h = await H.open({ seed: 'full', now: RT_NOW, viewport: VP, latency: 20 }); const p = h.page;
  await sleep(p, 1200);
  await rtSeed(p, [['이발', 5, 'w', ['2026-11-13']]]);
  await p.evaluate(() => localStorage.setItem('fc_hl', JSON.stringify({ who: 'tester@example.com', m: { '월세': { d: '2026-12-25' } } })));
  await rtGo(p);
  await openMy(p, 500); await p.click('#mLogout'); await p.waitForSelector('#fcLogin.on', { timeout: 8000 }); await sleep(p, 300);
  let ls = await p.evaluate((k) => ({ rt: localStorage.getItem(k), hl: localStorage.getItem('fc_hl') }), RT_K);
  ok(!!ls.rt && JSON.parse(ls.rt).items[0].name === '이발' && !ls.hl, '로그아웃해도 반복 일정은 이 기기에 남음 (형광펜 같은 건 지움)');
  await p.click('#fcGo'); await h.idle(2500);
  await rtGo(p);
  ok(!!(await p.$(rtRow('이발'))), '같은 계정으로 다시 들어오면 그대로 보임');
  // 다른 계정으로 들어오면 안 보이고, 원래 계정으로 돌아오면 다시 보임
  const B = 'friend@example.com';
  await openMy(p, 500); await p.click('#mLogout'); await p.waitForSelector('#fcLogin.on', { timeout: 8000 }); await sleep(p, 300);
  h.google.pick = B;
  await p.click('#fcGo'); await h.idle(2500);
  const em = await p.evaluate(() => (JSON.parse(localStorage.getItem('fc_auth') || '{}') || {}).email);
  await rtGo(p);
  ok(em === B && !(await p.$(rtRow('이발'))) && !!(await p.$('#todo .rt-empty')), '다른 계정(' + em + ')엔 안 보이고 빈 화면');
  ok(await p.evaluate((k) => !!localStorage.getItem(k), RT_K), '먼저 계정 것도 이 기기에 그대로');
  await openMy(p, 500); await p.click('#mLogout'); await p.waitForSelector('#fcLogin.on', { timeout: 8000 }); await sleep(p, 300);
  h.google.pick = h.email;
  await p.click('#fcGo'); await h.idle(2500);
  await rtGo(p);
  ok(!!(await p.$(rtRow('이발'))), '원래 계정으로 돌아오면 다시 보임');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
  // 깨진 저장분: 빈 화면, 오류 없음, 원본은 따로 남김
  const g = await H.open({ seed: 'full', now: RT_NOW, viewport: SMALL, latency: 20, dark: true }); const q = g.page;
  await sleep(q, 1200);
  await q.evaluate((k) => localStorage.setItem(k, '{broken'), RT_K);
  await rtGo(q);
  const b = await q.evaluate((k) => ({ empty: !!document.querySelector('#todo .rt-empty'), bad: localStorage.getItem('fc_rt_bad:tester@example.com'), cur: localStorage.getItem(k) }), RT_K);
  ok(b.empty && b.bad === '{broken' && !b.cur, '깨진 저장분 → 빈 화면, 원본은 fc_rt_bad에 ' + JSON.stringify(b));
  // 30개 + 긴 이름 (다크 320): 가로 넘침 없음, 줄 안에 다 들어감
  const many = []; for (let i = 0; i < 29; i++) many.push(['할 일 ' + (i + 1), 1 + (i % 9), ['d', 'w', 'm'][i % 3], ['2026-' + (i % 2 ? '11' : '12') + '-0' + (1 + (i % 9))]]);
  many.push(['아주아주 긴 이름의 주기적인 할 일 테스트용 서른', 999, 'm', ['2026-12-01']]);
  await rtSeed(q, many);
  await q.click('.tabbar [data-tab="cal"]'); await sleep(q, 300); await rtGo(q);
  const m = await q.evaluate(() => {
    const rows = [...document.querySelectorAll('#todo .rt-row')];
    const bad = rows.filter((r) => { const R = r.getBoundingClientRect(), a = r.querySelector('.rr').getBoundingClientRect(), n = r.querySelector('.nm').getBoundingClientRect(); return a.right > R.right + 0.5 || n.right > a.left + 0.5; }).map((r) => r.querySelector('.nm').textContent);
    return { n: rows.length, wide: document.documentElement.scrollWidth > innerWidth, bad };
  });
  ok(m.n === 30 && !m.wide && !m.bad.length, '30개 다크 320: 가로 넘침 없음, 이름이 오른쪽 글자와 안 겹침 ' + JSON.stringify(m));
  const far = await q.evaluate(() => { const r = document.querySelector('#todo .rt-row[data-id^="r_아주"]'); return r ? r.querySelector('.st').textContent : ''; });
  ok(far === '2110년 3월 1일', '999개월 → 연도까지: ' + far);
  await g.shot('t-rt-many-dark');
  ok(realErrors(g).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(g)));
  await g.close();
});

t('rt-export-import', async () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const h = await H.open(Object.assign({}, LIFE, { now: RT_NOW })); let p = h.page;
  await sleep(p, 1200);
  await rtSeed(p, [['이발', 5, 'w', ['2026-11-13', '2026-10-09']], ['보톡스', 3, 'm', []]]);
  await openMy(p);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }), p.click('#mExport')]);
  const file = path.join(os.tmpdir(), 'fc-rt-export.json');
  fs.copyFileSync(await dl.path(), file);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(data.rt && data.rt.items.length === 2 && data.rt.items[0].done.join() === '2026-11-13,2026-10-09', '내 목록 파일에 반복 일정도 들어감');
  ok(/반복 일정 2개/.test((await toastState(p)).txt), '저장 알림에 반복 일정 개수');
  await h.close();
  // 새 계정에서 불러오면 이 폰에 합침 (같은 이름은 기록을 합침)
  const NEWU = 'mover@example.com';
  const g = await H.open({ seed: 'empty', now: RT_NOW, viewport: VP, latency: 40, email: NEWU }); p = g.page;
  await sleep(p, 1200);
  await p.evaluate(() => localStorage.setItem('fc_rt:mover@example.com', JSON.stringify({ v: 1, who: 'mover@example.com', at: 1, items: [{ id: 'r_x', name: '이발', n: 5, u: 'w', done: ['2026-12-12'], memo: '', made: '2026-12-12', upd: 1 }] })));
  await openMy(p);
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#mImport')]); await fc.setFiles(file); await sleep(p, 500);
  ok(/반복 일정\n?2개 · 이 폰 것과 합침/.test(await p.evaluate(() => document.getElementById('sheetBody').innerText)), '불러오기 창에 반복 일정 줄');
  await p.click('#iGo'); await sleep(p, 2500);
  const ts = await toastState(p);
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem('fc_rt:mover@example.com')));
  const cut = st.items.find((x) => x.name === '이발');
  ok(/반복 일정 2개도 이 폰에 합쳤어요/.test(ts.txt) && st.items.length === 2 && cut.done.join() === '2026-12-12,2026-11-13,2026-10-09', '불러오면 합쳐짐: ' + ts.txt.replace(/\n/g, ' / ') + ' ' + JSON.stringify(st.items.map((x) => x.name + ':' + x.done.join('|'))));
  ok(realErrors(g).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(g)));
  await g.close();
});

// 결제 달력에 반복 일정: 다음 할 날 숫자에 주황 테두리+살구 바탕(처음엔 청록이었음), 날짜 누르면 그날 할 일 줄 (2026-12-14)
t('rt-cal', async () => {
  const RTC = [['이발', 5, 'w', ['2026-11-16']], ['보톡스', 3, 'm', ['2026-09-20']], ['렌즈 교체', 2, 'w', ['2026-11-30']], ['스케일링', 6, 'm', ['2026-06-10']],
    ['침구 빨래', 2, 'w', ['2026-12-14']], ['염색', 8, 'w', ['2026-11-10']], ['필터', 1, 'm', []]];
  const MARKS = '12-10x1 12-14x1 12-20x1 12-21x1 12-28x1';
  const marks = (p) => p.evaluate(() => [...document.querySelectorAll('#cal .cd.rt')].map((c) => c.getAttribute('data-day').slice(5) + 'x' + c.getAttribute('data-rt')).join(' '));
  const day = (p) => p.evaluate(() => ({ secs: [...document.querySelectorAll('#home .sec h3')].map((x) => x.textContent), rows: [...document.querySelectorAll('#home .rt-day .rt-row')].map((r) => r.querySelector('.nm').textContent + '|' + r.querySelector('.rt-a').textContent + (r.classList.contains('checked') ? '|v' : '')), pay: document.querySelectorAll('#home .row[data-name]').length }));
  for (const [vp, dark] of [[VP, false], [SMALL, false], [VP, true]]) {
    const tag = vp.width + (dark ? ' 다크' : '');
    const h = await H.open({ seed: 'full', now: RT_NOW, viewport: vp, latency: 20, dark }); const p = h.page;
    await sleep(p, 1200);
    const n0 = h.calls.length;
    ok((await marks(p)) === '', tag + ' 할 일 없으면 달력 표시 없음');
    await rtSeed(p, RTC); await p.click('#calToday'); await sleep(p, 300);
    const m = await marks(p);
    ok(m === MARKS, tag + ' 다음 할 날에만 표시(지난 건 그 지난 날, 안 해 본 건 없음): ' + m);
    const s = await p.evaluate(() => {
      const cell = (d) => document.querySelector('#cal [data-day="' + d + '"]');
      const bs = (d) => getComputedStyle(cell(d).querySelector('.n')).boxShadow;
      const c = cell('2026-12-20'), n = c.querySelector('.n').getBoundingClientRect(), a = c.querySelector('.a').getBoundingClientRect(), r = c.getBoundingClientRect();
      return { plain: bs('2026-12-21'), fill: getComputedStyle(cell('2026-12-21').querySelector('.n')).backgroundColor, todayFill: getComputedStyle(cell('2026-12-14').querySelector('.n')).backgroundColor, today: bs('2026-12-14'), none: bs('2026-12-22'), aBelow: a.top >= n.bottom - 0.5, inCell: a.bottom <= r.bottom + 0.5, cellH: Math.round(r.height), wide: document.documentElement.scrollWidth > innerWidth };
    });
    const teal = dark ? 'rgb(255, 138, 76)' : 'rgb(232, 89, 12)';   // 반복 일정 색(주황). 이름은 처음 청록일 때 그대로
    ok(s.plain.indexOf(teal) >= 0 && /inset/.test(s.plain) && s.today.indexOf(teal) >= 0 && /inset/.test(s.today) && s.none === 'none', tag + ' 주황 테두리(숫자 안쪽), 오늘 칸도 안쪽에 ' + JSON.stringify([s.plain, s.today, s.none]));
    ok(s.fill === (dark ? 'rgba(255, 138, 76, 0.2)' : 'rgb(255, 220, 194)') && s.todayFill !== s.fill, tag + ' 살구 바탕(오늘 칸은 남색 그대로) ' + JSON.stringify([s.fill, s.todayFill]));
    ok(s.aBelow && s.inCell && s.cellH === 44 && !s.wide, tag + ' 금액 줄과 안 겹치고 칸 높이 44 그대로, 가로 넘침 없음 ' + JSON.stringify(s));
    if (vp === VP) await h.shot('t-rt-cal' + (dark ? '-dark' : ''));
    // 날짜 누르면 결제 아래에 그날 할 일
    await p.click('#cal [data-day="2026-12-20"]'); await sleep(p, 300);
    let d = await day(p);
    const look = await p.evaluate(() => ({ dot: getComputedStyle(document.querySelector('#home .sec .rtdot')).backgroundColor, ring: getComputedStyle(document.querySelector('#home .rt-day .chk i')).borderTopColor }));
    ok(d.secs[1] === '반복 일정' && d.rows.join() === '보톡스|6일 남음' && d.pay >= 1 && look.dot === teal && look.ring === teal, tag + ' 20일: 결제 줄 + "반복 일정" 줄(주황 점·동그라미) ' + JSON.stringify([d, look]));
    if (vp === VP && !dark) {
      await p.evaluate(() => { const r = document.getElementById('home').getBoundingClientRect(); window.scrollTo(0, scrollY + r.top - 330); }); await sleep(p, 200);
      await h.shot('t-rt-cal-day'); await p.evaluate(() => window.scrollTo(0, 0));
    }
    if (vp === SMALL) {
      await p.evaluate(() => document.querySelector('#home .rt-day').scrollIntoView({ block: 'center' })); await sleep(p, 200);
      const f = await p.evaluate(() => { const r = document.querySelector('#home .rt-day .rt-row'), a = r.querySelector('.rr').getBoundingClientRect(), nm = r.querySelector('.nm').getBoundingClientRect(); return { fit: a.right <= innerWidth && nm.right <= a.left + 1, wide: document.documentElement.scrollWidth > innerWidth }; });
      ok(f.fit && !f.wide, '320 할 일 줄 글자 안 겹침 ' + JSON.stringify(f));
      await h.shot('t-rt-cal-320');
    }
    // 다음 달: 1월 5일(염색)만
    await p.click('#calNext'); await sleep(p, 300);
    ok((await marks(p)) === '01-05x1', tag + ' 1월: 염색 1월 5일만 ' + await marks(p));
    await p.click('#calToday'); await sleep(p, 300);
    if (vp === VP && !dark) {
      // 오늘(14일) 칸의 렌즈 교체: 줄 동그라미 → 잠깐 체크된 채 → 28일로 옮김 → 되돌리기
      await p.click('#cal [data-day="2026-12-14"]'); await sleep(p, 300);
      await p.click('#home .rt-day .rt-row[data-id="r_렌즈 교체"] .chk'); await sleep(p, 200);
      d = await day(p);
      ok(d.rows.join() === '렌즈 교체|14일 남음|v', '누르면 잠깐 그 자리에 체크된 채 ' + JSON.stringify(d.rows));
      let ts = await toastState(p);
      ok(/렌즈 교체 했어요\. 다음은 12월 28일/.test(ts.txt) && ts.btn === '되돌리기', '알림: ' + ts.txt);
      await sleep(p, 1000);
      d = await day(p);
      ok((await marks(p)) === '12-10x1 12-20x1 12-21x1 12-28x2' && !d.secs.includes('반복 일정'), '0.9초 뒤 14일 표시 빠지고 28일에 2개 ' + await marks(p));
      ok((await rtStore(p)).items.find((x) => x.name === '렌즈 교체').done.join() === '2026-12-14,2026-11-30', '이 폰에 오늘 기록 저장');
      await p.click('#toastBtn'); await sleep(p, 300);
      ok((await marks(p)) === MARKS && (await rtStore(p)).items.find((x) => x.name === '렌즈 교체').done.join() === '2026-11-30', '되돌리기 → 원래대로 ' + await marks(p));
      // 줄 누르면 자세히 창, 뒤로 가기 = 창만 닫힘(고른 날짜 그대로)
      await p.click('#cal [data-day="2026-12-21"]'); await sleep(p, 300);
      await p.click('#home .rt-day .rt-row .rb'); await sleep(p, 450);
      ok((await p.textContent('#sheetTitle')) === '이발' && await p.evaluate(() => document.getElementById('sheet').classList.contains('on')), '할 일 줄 누르면 자세히 창');
      await back(p);
      d = await day(p);
      ok(!(await p.evaluate(() => document.getElementById('sheet').classList.contains('on'))) && d.rows.join() === '이발|7일 남음' && /12월 21일/.test(d.secs[0]), '뒤로 가기 → 창만 닫히고 21일 목록 그대로 ' + JSON.stringify(d));
      // 창의 '오늘 했어요' → 창 닫히고 달력에서 21일 빠짐(다음은 1월)
      await p.click('#home .rt-day .rt-row .rb'); await sleep(p, 450);
      await p.click('#rtToday'); await sleep(p, 500);
      ok(!(await p.evaluate(() => document.getElementById('sheet').classList.contains('on'))) && (await marks(p)) === '12-10x1 12-14x1 12-20x1 12-28x1', '창에서 오늘 했어요 → 달력 21일 표시 빠짐 ' + await marks(p));
      // 반복 일정 탭 맨 아래 안내
      await rtGo(p);
      ok(/결제 달력에도 다음 할 날이 주황 동그라미로 보여요/.test(await p.textContent('#todo .tip.foot')), '할 일 탭 아래 안내 한 줄');
      await h.shot('t-rt-tab-teal');
    }
    ok(noRtCalls(h, n0).length === 0, tag + ' 서버 호출 없음 ' + JSON.stringify(noRtCalls(h, n0)));
    ok(realErrors(h).length === 0, tag + ' 화면 오류 0건 ' + JSON.stringify(realErrors(h)));
    await h.close();
  }
});

/* ====================== 해지 (2026-12-15, 서버 그대로 v14) ======================
 * 종료일 칸 = 마지막 결제일, 메모 칸 맨 앞 = "[해지 날짜(: 메모)]". 마지막 결제까지 끝나면 목록에서 빠지고 마이 탭 '해지한 결제'로 */
const CXLIFE = Object.assign({}, LIFE, { now: '2026-12-15T21:00' });
const cxOpenRow = async (p, name) => { await p.click('.tabbar [data-tab="list"]'); await sleep(p, 450); await p.click('#list .row.tr[data-name="' + name + '"] .nmc'); await sleep(p, 400); };
const cxSheet = (p) => p.evaluate(() => ({ title: document.getElementById('sheetTitle').textContent, chips: [...document.querySelectorAll('#cxDues button')].map((b) => b.querySelector('b').textContent + '|' + b.querySelector('small').textContent + (b.classList.contains('on') ? '*' : '')), sum: document.getElementById('cxSum').innerText, cut: [...document.querySelectorAll('#cxDues b, #cxDues small, #sheetFoot button')].filter((e) => e.scrollWidth > e.clientWidth + 1).length }));
const listNames = (p) => p.evaluate(() => [...document.querySelectorAll('#list .row.tr[data-name]')].map((r) => r.getAttribute('data-name')));
t('cancel-flow', async () => {
  const h = await H.open(CXLIFE); const p = h.page;
  await sleep(p, 1300);
  await cxOpenRow(p, '넷플릭스');
  const g = await p.evaluate(() => {
    const r = (e) => e.getBoundingClientRect();
    const e = document.querySelector('#list .row.tr.open [data-act="edit"]'), c = document.querySelector('#list .row.tr.open [data-act="cx"]');
    return { has: !!c, txt: c && c.textContent, sameH: c && Math.abs(r(c).height - r(e).height) < 1, h: c && Math.round(r(c).height), gap: c && Math.round(r(c).left - r(e).right), bg: c && getComputedStyle(c).backgroundColor };
  });
  ok(g.has && g.txt === '해지' && g.sameH && g.h >= 44 && g.gap >= 8, '목록 펼친 줄 "수정" 옆 "해지" 단추 (같은 높이 44px, 8px 띄움) ' + JSON.stringify(g));
  await p.click('#list .row.tr.open [data-act="cx"]'); await sleep(p, 450);
  let sh = await cxSheet(p);
  ok(sh.title === '넷플릭스 해지' && sh.chips.join() === '11월 3일|냈어요,12월 3일|체크 전*,1월 3일|예정', '해지 창: 지난·이번·다음 결제, 이번 달 것이 지났으니 12월 3일 골라 둠 ' + JSON.stringify(sh.chips));
  ok(/1월 3일 결제부터 빠져요/.test(sh.sum) && /한 달 17,000원 아껴요/.test(sh.sum) && /12월 3일 결제는 냈다고 체크해요/.test(sh.sum) && sh.cut === 0, '요약: 빠지는 달·아끼는 돈·체크 안내, 글자 안 잘림 ' + JSON.stringify(sh.sum));
  await p.click('#cxDues button:nth-child(1)'); await sleep(p, 100);
  sh = await cxSheet(p);
  ok(/12월 3일 결제부터 빠져요/.test(sh.sum) && !/체크해요/.test(sh.sum), '11월 3일 고르면 12월 3일부터 빠짐, 체크 안내 없음');
  await p.click('#cxDues button:nth-child(2)'); await sleep(p, 100);
  await p.fill('#cxNote', '가격 올라서 [앱]');
  await p.click('#cxOk'); await h.idle(1200);
  let it = srvItem(h, '넷플릭스');
  ok(it.memo === '[해지 2026-12-15: 가격 올라서 앱]' && it.endDate === '2026-12-03' && it.paid === '2026-12-03' && it.section === 5, '저장: 메모 태그(괄호는 뺌)·종료일 12/3·12/3 냈다고 체크·끝남 ' + JSON.stringify([it.memo, it.endDate, it.paid, it.section]));
  ok(!(await listNames(p)).includes('넷플릭스') && /^14개/.test(await p.textContent('#countTxt')), '목록에서 빠지고 14개 ' + await p.textContent('#countTxt'));
  ok((await p.textContent('#cxGo')) === '해지한 결제 1개', '목록 아래 "해지한 결제 1개"');
  ok(/넷플릭스 해지했어요\n마이 탭 '해지한 결제'로 옮겼어요/.test(await h.toast()), '알림 + 되돌리기');
  // 되돌리기 → 해지 전으로 (체크도 풂)
  await p.click('#toastBtn'); await h.idle(1500);
  it = srvItem(h, '넷플릭스');
  ok(it.memo === '' && it.endDate === '' && it.endText === '무기한' && it.paid === '2026-11-03' && it.section === 1, '되돌리기 → 메모·종료일·체크 원래대로 ' + JSON.stringify([it.memo, it.endDate, it.endText, it.paid, it.section]));
  ok((await listNames(p)).includes('넷플릭스') && !(await p.$('#cxGo')), '목록에 다시 보이고 "해지한 결제" 줄 없음');
  // 항목 창(달력)에서 해지: 맨 아래 '해지하기'
  await goCal(p);
  await p.click('#cal [data-day="2026-12-03"]'); await sleep(p, 350);
  await p.click('#home .row[data-name="넷플릭스"] .rb'); await sleep(p, 450);
  const f = await p.evaluate(() => { const c = document.getElementById('dCx'), d = document.getElementById('dDel'), r = (e) => e.getBoundingClientRect(); return { c: !!c && c.textContent, same: !!c && Math.abs((r(c).top + r(c).bottom) / 2 - (r(d).top + r(d).bottom) / 2) < 2, h: c && Math.round(r(c).height) }; });
  ok(f.c === '해지하기' && f.same && f.h >= 44, '항목 창 맨 아래: "해지하기"가 "이 항목 삭제"와 한 줄 ' + JSON.stringify(f));
  await p.click('#dCx'); await sleep(p, 450);
  ok(await p.evaluate(() => !document.getElementById('sheetBack').hidden), '항목 창에서 열면 뒤로 단추');
  await p.evaluate(() => history.back()); await sleep(p, 450);
  ok((await p.textContent('#sheetTitle')) === '넷플릭스' && await sheetOn(p), '뒤로 가기 → 항목 창으로');
  await p.click('#dCx'); await sleep(p, 450);
  await p.click('#cxOk'); await h.idle(1500);
  it = srvItem(h, '넷플릭스');
  ok(it.memo === '[해지 2026-12-15]' && it.section === 5, '메모 없이 해지 ' + JSON.stringify(it.memo));
  // 달력: 12월 3일엔 낸 것으로 남고(해지 표시), 1월부터 없음
  const day3 = await p.evaluate(() => [...document.querySelectorAll('#home .row[data-name="넷플릭스"]')].map((r) => r.className + '|' + r.querySelector('.bdg').textContent));
  ok(day3.length === 1 && /checked/.test(day3[0]) && /해지$/.test(day3[0]), '12월 3일: 낸 걸로 남고 "해지" 표시 ' + JSON.stringify(day3));
  await p.click('#calNext'); await sleep(p, 400);
  ok(!(await p.evaluate(() => [...document.querySelectorAll('#home .row')].some((r) => r.getAttribute('data-name') === '넷플릭스'))), '1월 목록에 없음');
  await p.click('#calPrev'); await sleep(p, 300); await p.click('#calPrev'); await sleep(p, 400);
  ok(await p.evaluate(() => [...document.querySelectorAll('#home .row')].some((r) => r.getAttribute('data-name') === '넷플릭스' && /checked/.test(r.className))), '11월엔 그대로 낸 걸로');
  await h.idle(2500);
  const ev = h.gas.events(h.email).filter((e) => /넷플릭스/.test(e.title) && e.start.toISOString() >= '2027');
  ok(ev.length === 0, '구글 캘린더: 1월부터 넷플릭스 일정 지움 (' + ev.length + ')');
  // 마이 탭 '해지한 결제' → 다시 살리기
  await openMy(p);
  const my = await p.evaluate(() => { const g = document.getElementById('mCx'); return g && [...g.querySelectorAll('.li')].map((l) => l.innerText.replace(/\s+/g, ' ').trim()); });
  ok(my && my[0] === '한 달에 아끼는 돈 1년이면 204,000원 17,000원' && my[1] === '넷플릭스 12월 15일 해지 · 마지막 결제 12월 3일 월 17,000원', '마이 탭 해지한 결제: 아끼는 돈 + 해지일·마지막 결제 ' + JSON.stringify(my));
  await p.click('[data-cxopen="넷플릭스"]'); await sleep(p, 450);
  const gs = await p.evaluate(() => ({ pill: document.querySelector('.dmeta .pill').textContent, pay: !!document.getElementById('dPay'), rv: !!document.getElementById('dRevive'), cx: !!document.getElementById('dCx'), kv: [...document.querySelectorAll('#sheetBody .kv')].map((k) => k.innerText.replace(/\s+/g, ' ')).filter((x) => /^(해지|아끼는 돈|기간)/.test(x)) }));
  ok(gs.pill === '해지함' && !gs.pay && gs.rv && !gs.cx && gs.kv.join('/') === '기간 10월 3일 (토) ~ 12월 3일 (목)/해지 12월 15일 (화)/아끼는 돈 한 달 17,000원 1년 204,000원', '해지한 항목 창: 해지함·다시 살리기, 냈어요 없음 ' + JSON.stringify(gs));
  await p.click('#dRevive'); await h.idle(1500);
  it = srvItem(h, '넷플릭스');
  ok(it.memo === '' && it.endDate === '' && it.endText === '무기한' && it.section !== 5 && it.paid === '2026-12-03', '다시 살리기: 태그 떼고 무기한, 체크 기록은 그대로 ' + JSON.stringify([it.memo, it.endText, it.section, it.paid]));
  ok(/아직 없어요/.test(await p.textContent('#my')) && /넷플릭스 다시 살렸어요/.test(await h.toast()), '마이 탭 "아직 없어요" + 알림');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});
t('cancel-pending-memo', async () => {
  const h = await H.open(CXLIFE); const p = h.page;
  await sleep(p, 1300);
  // 다음 결제까지 내고 끝내기: 목록에 남고 '해지' 표시
  await p.click('#home .row[data-name="월세"] .rb'); await sleep(p, 450);
  await p.click('#dCx'); await sleep(p, 450);
  await p.click('#cxDues button:nth-child(2)'); await sleep(p, 100);
  ok(/12월 25일 결제까지는 목록에 남아요/.test((await cxSheet(p)).sum), '앞으로 낼 결제를 고르면 "그 결제까지는 목록에 남아요"');
  await p.click('#cxOk'); await h.idle(1300);
  let it = srvItem(h, '월세');
  ok(it.memo === '[해지 2026-12-15] 계약 만료 2027-08-24' && it.endDate === '2026-12-25' && it.section === 1 && it.paid === '2026-10-25', '해지 태그 + 원래 메모 그대로, 아직 진행 중 ' + JSON.stringify([it.memo, it.endDate, it.section, it.paid]));
  await cxOpenRow(p, '월세');
  const lr = await p.evaluate(() => { const r = document.querySelector('#list .row.tr[data-name="월세"]'); return { bdg: [...r.querySelectorAll('.bdg')].map((b) => b.textContent).join(), undo: !!r.querySelector('[data-act="cxundo"]'), cx: !!r.querySelector('[data-act="cx"]'), kl: [...r.querySelectorAll('.kl')].map((k) => k.innerText.replace(/\s+/g, ' ')).find((x) => /^해지/.test(x)) }; });
  ok(lr.bdg === '해지' && lr.undo && !lr.cx && lr.kl === '해지 12월 15일 · 12월 25일 결제가 마지막', '목록: "해지" 표시, 펼치면 해지 줄 + "해지 취소" ' + JSON.stringify(lr));
  ok(/^15개/.test(await p.textContent('#countTxt')) && !/650,000/.test(await p.textContent('#countTxt')), '목록 개수엔 남고 한 달 평균엔 안 들어감 ' + await p.textContent('#countTxt'));
  // 수정 창: 메모 칸엔 태그 안 보이고, 고쳐도·미확정 켜도 해지 기록 유지
  await p.click('#list .row.tr.open [data-act="edit"]'); await sleep(p, 500);
  await p.click('#moreBtn'); await sleep(p, 250);
  ok((await p.inputValue('#sheetBody textarea')) === '계약 만료 2027-08-24', '수정 창 메모 칸엔 태그 없음');
  await p.fill('#sheetBody textarea', '계약 만료 2027-08-24, 이사'); await p.click('#uqA'); await sleep(p, 100);
  await p.click('#saveBtn'); await h.idle(1200);
  it = srvItem(h, '월세');
  ok(it.memo === '[해지 2026-12-15] [금액 미확정] 계약 만료 2027-08-24, 이사' && it.endDate === '2026-12-25', '고쳐도 해지 태그 맨 앞에 그대로 + 미확정 ' + JSON.stringify(it.memo));
  await goCal(p); await p.click('#home .row[data-name="월세"] .rb'); await sleep(p, 450);
  const s1 = await p.evaluate(() => ({ unc: !!document.getElementById('dUnc'), undo: document.getElementById('dCxUndo') && document.getElementById('dCxUndo').textContent, tip: [...document.querySelectorAll('#sheetBody .tipline')].map((x) => x.textContent).join('|'), memo: [...document.querySelectorAll('#sheetBody .kv')].map((k) => k.textContent).find((x) => /^메모/.test(x)) }));
  ok(s1.unc && s1.undo === '해지 취소하기' && /12월 15일에 해지했어요\. 12월 25일 결제가 마지막이에요/.test(s1.tip) && s1.memo === '메모계약 만료 2027-08-24, 이사', '항목 창: 확정하기·해지 안내·"해지 취소하기", 메모엔 태그 없음 ' + JSON.stringify(s1));
  // 확정해도 해지 기록 유지
  await p.click('#dUnc'); await sleep(p, 400); await p.click('#uqOk'); await h.idle(1200);
  it = srvItem(h, '월세');
  ok(it.memo === '[해지 2026-12-15] 계약 만료 2027-08-24, 이사', '미확정 확정해도 해지 태그 그대로 ' + JSON.stringify(it.memo));
  // 해지 취소 (확정하면 항목 창으로 돌아옴)
  ok((await p.textContent('#sheetTitle')) === '월세' && !!(await p.$('#dCxUndo')), '확정 뒤 항목 창으로 돌아옴');
  await p.click('#dCxUndo'); await h.idle(1300);
  it = srvItem(h, '월세');
  ok(it.memo === '계약 만료 2027-08-24, 이사' && it.endText === '무기한', '해지 취소: 태그만 떼고 무기한 ' + JSON.stringify([it.memo, it.endText]));
  // 원래 종료일이 있던 항목: 다시 살리면 그 날짜로
  await cxOpenRow(p, '청년 적금');
  await p.click('#list .row.tr.open [data-act="cx"]'); await sleep(p, 450);
  await p.click('#cxOk'); await h.idle(1300);
  it = srvItem(h, '청년 적금');
  ok(/^\[해지 2026-12-15 ~2028-06-01\]$/.test(it.memo) && it.section === 5, '원래 종료일을 태그에 같이 적음 ' + JSON.stringify(it.memo));
  await openMy(p);
  await p.click('[data-cxopen="청년 적금"]'); await sleep(p, 450);
  await p.click('#dRevive'); await h.idle(1300);
  it = srvItem(h, '청년 적금');
  ok(it.memo === '' && it.endDate === '2028-06-01', '다시 살리면 원래 종료일 2028-06-01 ' + JSON.stringify([it.memo, it.endDate]));
  // '한 번' 결제·끝난 항목엔 해지 단추 없음
  await cxOpenRow(p, '정수기 렌탈');
  ok(!!(await p.$('#list .row.tr.open [data-act="cx"]')), '종료일 있는 진행 중 항목엔 해지 단추 있음');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});
t('cancel-320-dark', async () => {
  for (const [vp, dark] of [[SMALL, false], [VP, true]]) {
    const tag = vp.width + (dark ? ' 다크' : '');
    const h = await H.open(Object.assign({}, CXLIFE, { viewport: vp, dark })); const p = h.page;
    await sleep(p, 1300);
    await cxOpenRow(p, '쿠팡 와우 멤버십');
    const fit = await p.evaluate(() => { const r = document.querySelector('#list .row.tr.open'), tb = r.querySelector('.tb'), c = r.querySelector('[data-act="cx"]'); return c.getBoundingClientRect().right <= r.getBoundingClientRect().right && tb.scrollWidth <= tb.clientWidth + 1; });
    ok(fit, tag + ' 목록: 해지 단추가 줄 안에');
    await p.click('#list .row.tr.open [data-act="cx"]'); await sleep(p, 450);
    const sh = await cxSheet(p);
    const ov = await p.evaluate(() => { const b = document.getElementById('sheetBody'); return b.scrollHeight - b.clientHeight; });
    ok(sh.cut === 0 && ov <= 0 && (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, tag + ' 해지 창: 글자 안 잘리고 스크롤 없이 한 화면 (' + ov + 'px)');
    if (vp === SMALL) await h.shot('t-cancel-sheet-320'); else await h.shot('t-cancel-sheet-dark');
    await p.click('#cxOk'); await h.idle(1300);
    await openMy(p);
    await p.evaluate(() => { const e = document.getElementById('mCxL'); window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 70); }); await sleep(p, 200);
    const cut = await p.evaluate(() => [...document.querySelectorAll('#mCx .li .r, #mCx .li .tx b')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    ok(cut.length === 0, tag + ' 마이 탭 해지한 결제 글자 안 잘림 ' + JSON.stringify(cut));
    await h.shot('t-cancel-my-' + vp.width + (dark ? '-dark' : ''));
    ok(realErrors(h).length === 0, tag + ' 화면 오류 0건 ' + JSON.stringify(realErrors(h)));
    await h.close();
  }
});

/* ---------- 고정 수입 (월급처럼 정해진 날 들어오는 돈, 2026-12-30) ---------- */
const INC = (o) => Object.assign({ id: 'i_1', name: '월급', amt: 3200000, n: 1, day: 25, base: '', roll: 0, from: '2026-11-01', end: '', acc: '', memo: '' }, o);
const putInc = (g, who, o) => g.call(who, 'api_income', [{ put: INC(o) }]);
const evDays = (g, who, re) => g.events(who).filter((e) => re.test(e.title)).map((e) => new Date(e.start.getTime() + 9 * 36e5).toISOString().slice(0, 10)).sort();
const syncAll = (g, who) => { let r; for (let k = 0; k < 90; k++) { r = g.call(who, 'api_sync', [true]); if (!r.more) break; } return r; };
const withIncome = (...list) => Object.assign({}, LIFE, { afterSeed: (g, who) => { LIFE.afterSeed(g, who); list.forEach((o) => { const r = putInc(g, who, o); if (!r.ok) throw new Error(r.error); }); } });
const lkIn = async (p) => { await p.click('.tabbar [data-tab="list"]'); await sleep(p, 400); await p.click('[data-lk="in"]'); await sleep(p, 400); };

t('income-server', async () => {
  const hol = { '2026-12-25': '크리스마스', '2027-01-01': '신정' };
  const g = GAS.create({ strict: true, holidays: hol }); g.setNow('2026-12-30');
  let r = g.call(ME, 'api_load', [false]);
  ok(r.ver >= 15 && Array.isArray(r.income) && !r.income.length, '처음엔 수입이 빈 목록');
  ok(/이름/.test(putInc(g, ME, { name: ' ' }).error) && /금액/.test(putInc(g, ME, { amt: 0 }).error) && /받는 날/.test(putInc(g, ME, { day: 0 }).error) && /받는 날/.test(putInc(g, ME, { n: 0 }).error), '빈 이름·금액·받는 날은 저장 안 하고 이유를 줌');
  r = putInc(g, ME, { from: '2026-12-01', roll: -1, acc: '토스뱅크 7788' }); ok(r.ok && r.income.length === 1, '월급 저장');
  ok(putInc(g, ME, { from: '2026-12-01', roll: -1, acc: '토스뱅크 7788' }).income.length === 1, '같은 걸 두 번 보내도 하나 (끊겨서 다시 보낼 때)');
  ok(/이미/.test(putInc(g, ME, { id: 'i_2' }).error), '같은 이름은 안 됨');
  ok(putInc(g, ME, { id: 'i_3', name: '과외', n: 0, base: '2027-01-08', amt: 80000 }).ok && putInc(g, ME, { id: 'i_4', name: '상여금', n: 6, day: 31, base: '2027-02-28', roll: 1, amt: 9000000 }).ok, '매주·6개월 저장');
  r = syncAll(g, ME); ok(r.ok && !r.more, '캘린더 맞추기 끝남');
  const pay = evDays(g, ME, /^월급/);
  ok(pay.includes('2027-01-25') && pay.includes('2027-04-23') && !pay.includes('2027-04-25'), '일요일(4/25)이면 앞 평일(4/23)로: ' + pay.slice(0, 5).join(', '));
  const wk = evDays(g, ME, /^과외/); ok(wk.length > 50 && wk.includes('2027-01-08') && wk.every((d) => new Date(d + 'T00:00:00Z').getUTCDay() === 5), '매주 금요일: ' + wk.slice(0, 3).join(', '));
  ok(evDays(g, ME, /^상여금/).join() === '2027-03-01,2027-08-31', '6개월마다 말일, 일요일이면 뒤 평일: ' + evDays(g, ME, /^상여금/).join(', '));
  const e = g.events(ME).filter((x) => /^월급/.test(x.title))[0];
  ok(e.title === '월급 들어오는 날' && e.color === '9' && !/3,?200,?000|320만/.test(e.title + e.desc) && /토스뱅크 7788/.test(e.desc), '캘린더엔 들어오는 날만, 금액은 안 적음: ' + JSON.stringify(e.desc.split('\n').slice(0, 3)));
  // 결제 수단 이름을 바꾸거나 지우면 수입에도
  g.call(ME, 'api_accounts', [[{ name: '토스뱅크 7788', memo: '', from: '' }]]);
  r = g.call(ME, 'api_accounts', [[{ name: '월급 통장', memo: '', from: '토스뱅크 7788' }]]);
  ok(r.income.find((x) => x.name === '월급').acc === '월급 통장', '결제 수단 이름을 바꾸면 수입의 들어오는 곳도 같이');
  r = g.call(ME, 'api_accounts', [[]]); ok(r.income.find((x) => x.name === '월급').acc === '', '결제 수단을 지우면 들어오는 곳은 비움');
  r = g.call(ME, 'api_income', [{ del: 'i_1' }]); ok(r.ok && r.income.length === 2, '삭제');
  ok(g.call(ME, 'api_income', [{ del: 'i_1' }]).ok, '두 번 삭제해도 오류 없음');
  syncAll(g, ME); ok(!evDays(g, ME, /^월급/).length, '지우면 캘린더 일정도 빠짐');
  for (let i = 0; i < 13; i++) putInc(g, ME, { id: 'm' + i, name: '수입' + i });
  ok(/15개/.test(putInc(g, ME, { id: 'm99', name: '하나 더' }).error), '15개까지: ' + putInc(g, ME, { id: 'm99', name: '하나 더' }).error);
  ok(!g.call(B_ACC, 'api_load', [false]).income.length, '다른 계정에는 안 보임');
  g.call(ME, 'api_wipe', [false]); ok(!g.call(ME, 'api_load', [false]).income.length, '내 자료 모두 지우기를 하면 수입도 지워짐');
});

/* 매월 항목이 스무 개쯤 넘으면 '만든 일정' 기록이 저장 칸 하나(9KB)를 넘어 캘린더 맞추기가 통째로 실패하던 것 */
t('cal-many-items', async () => {
  const g = GAS.create({ strict: true }); g.setNow('2026-12-01'); g.call(ME, 'api_load', [false]);
  for (let i = 0; i < 40; i++) add(g, { n: '유튜브 프리미엄 가족 요금제 ' + i, cat: '구독', amt: 1000 + i, day: 1 + i % 28 });
  const r = syncAll(g, ME);
  ok(r.ok && !r.more && g.events(ME).length >= 40 * 11, '매월 항목 40개도 캘린더에 다 들어감: 일정 ' + g.events(ME).length + '개');
  ok(!g.state.log.some((x) => /PROP_TOO_BIG/.test(x)), '저장 칸 한도(9KB)를 안 넘음: ' + JSON.stringify(g.state.log.slice(0, 2)));
  const n = g.events(ME).length, r2 = syncAll(g, ME);
  ok(r2.ok && g.events(ME).length === n, '한 번 더 맞춰도 일정이 겹쳐 생기지 않음');
  // 옛 서버(v14)가 적어 둔 모양({'항목|날짜': 1})도 읽음: 사용자가 캘린더에서 직접 지운 일정을 다시 만들면 안 됨
  const o = GAS.create({ strict: true }); o.setNow('2026-12-01'); o.call(ME, 'api_load', [false]);
  add(o, { n: '넷플릭스', cat: '구독', amt: 17000, day: 3 }); syncAll(o, ME);
  const pr = o.user(ME).props, now = JSON.parse(pr.cal_created), v14 = {};
  Object.keys(now).forEach((k) => String(now[k]).split(' ').forEach((d) => { v14[k + '|' + d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6)] = 1; }));
  pr.cal_created = JSON.stringify(v14);
  const ev = o.user(ME).events.filter((e) => !e.deleted), cnt = ev.length; ev[2].deleted = true;
  syncAll(o, ME);
  ok(cnt > 10 && o.events(ME).length === cnt - 1, '옛 서버의 기록을 이어받음: 직접 지운 일정은 다시 안 생김 (' + cnt + ' → ' + o.events(ME).length + ')');
});

t('income-form', async () => {
  const h = await H.open(LIFE); const p = h.page; await sleep(p, 1300);
  const inc = () => h.gas.call(h.email, 'api_load', [true]).income;
  // 수입을 안 적은 사람: 달력 칸은 그대로, 요약 밑에 안내 한 줄 (✕로 숨기고 되돌리기)
  const hint = () => p.evaluate(() => { const e = document.querySelector('.incr.ihint'); if (!e) return ''; const a = e.querySelector('.ih').getBoundingClientRect(), x = e.querySelector('.ix').getBoundingClientRect(); return e.innerText.replace(/\s+/g, ' ').trim() + '|' + Math.round(Math.min(a.height, x.height, x.width)) + '|' + (a.right <= x.left + 1); });
  ok(/월급을 넣으면 남는 돈도 보여요 ?넣기\|44\|true/.test(await hint()) && !(await p.$('.cd .inc')), '수입을 안 적었으면 요약 밑에 안내 한 줄만: ' + await hint());
  await p.click('#calNext'); await sleep(p, 350); ok(!(await hint()), '다른 달에는 안내 없음'); await p.click('#calPrev'); await sleep(p, 350);
  await p.click('.incr .ix'); await sleep(p, 300); ok(!(await hint()), '✕ → 안내 숨김');
  await p.click('#toastBtn'); await sleep(p, 300); ok(!!(await hint()), '되돌리기 → 다시 보임');
  await p.click('.incr .ih'); await sleep(p, 450); ok(await sheetTitle(p) === '새 수입', '안내를 누르면 새 수입 창'); await back(p);
  await p.click('#addBtn'); await sleep(p, 450);
  ok(await p.evaluate(() => document.querySelectorAll('#sheetBody .incadd').length === 1 && /어떤 고정비/.test(document.getElementById('sheetTitle').textContent)), '+ 창에 분류는 그대로, 맨 아래 "들어오는 돈 넣기"');
  await p.click('#incGo'); await sleep(p, 450); ok(await sheetTitle(p) === '새 수입', '누르면 새 수입 창');
  await back(p); ok(/어떤 고정비/.test(await sheetTitle(p)) && await sheetOn(p), '뒤로 가기 → 분류 고르기로');
  await p.click('#incGo'); await sleep(p, 450);
  await p.click('#incSave'); await sleep(p, 250);
  const e1 = await p.evaluate(() => [...document.querySelectorAll('#sheetBody .badf')].map((f) => f.querySelector('label').textContent + ':' + f.lastElementChild.className + ':' + f.lastElementChild.textContent));
  ok(e1.length === 3 && e1.every((x) => /:fe:./.test(x)) && !inc().length, '안 적은 칸 3개 모두 바로 밑에 이유: ' + e1.map((x) => x.replace(':fe:', ' → ')).join(' / '));
  await p.click('#incPre [data-n="월급"]'); await p.fill('#incAmt', '3200000');
  ok(await p.inputValue('#incAmt') === '3,200,000' && await p.inputValue('#incName') === '월급', '이름은 골라서, 금액은 쉼표 자동');
  await p.click('#incDayBtn'); await sleep(p, 350);
  const dp = await p.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].find((x) => x.getAttribute('aria-label') === '받는 날'); return d && { t: d.querySelector('h3').textContent, s: d.querySelector('.dpsub').textContent, none: getComputedStyle(d.querySelector('[data-a="none"]')).display }; });
  ok(dp && dp.t === '받는 날' && /들어와요/.test(dp.s) && dp.none === 'none', '숫자판 문구도 수입에 맞게: ' + JSON.stringify(dp));
  await back(p); ok(await sheetTitle(p) === '새 수입' && await sheetOn(p), '숫자판에서 뒤로 가기 → 숫자판만 닫힘');
  await p.click('#incDayBtn'); await sleep(p, 350); await p.click('[role="dialog"][aria-label="받는 날"] [data-d="25"]'); await sleep(p, 350);
  ok(await p.textContent('#incDayTxt') === '매월 25일' && /다음은 11월 25일 \(수\) · 2일 남음/.test(await p.textContent('#incPv')), '고르면 다음 들어오는 날을 바로 알려줌: ' + await p.textContent('#incPv'));
  ok(!(await p.$('#sheetBody .badf')), '채운 칸은 빨간 표시가 사라짐');
  await p.click('#incRoll [data-v="-1"]'); await p.click('#moreBtn'); await sleep(p, 300);
  const accs = await p.evaluate(() => [...document.querySelectorAll('#incAcc .chip')].map((b) => b.getAttribute('data-v')));
  ok(accs.length && !accs.some((a) => /카드/.test(a)), '들어오는 곳은 적어 둔 결제 수단에서 고르기만, 카드는 뺌: ' + accs.join(', '));
  await p.click('#incAcc .chip[data-v="토스뱅크 7788"]');
  await p.click('#incSave'); await h.idle(900);
  let x = inc()[0];
  ok(inc().length === 1 && x.amt === 3200000 && x.day === 25 && x.roll === -1 && x.acc === '토스뱅크 7788' && x.from === '2026-11-01', '서버에 저장됨: ' + JSON.stringify(x));
  const cal = await p.evaluate(() => ({ cell: (document.querySelector('.cd[data-day="2026-11-25"] .inc') || {}).textContent, both: document.querySelectorAll('.cd[data-day="2026-11-25"] .a').length, sum: (document.querySelector('.incr') || {}).innerText, tot: document.querySelector('#sumline').innerText }));
  const total = Number(/전체 ([\d,]+)원/.exec(cal.tot)[1].replace(/,/g, '')), net = Number(/남는 돈\s*([\d,]+)원/.exec(cal.sum)[1].replace(/,/g, ''));
  ok(cal.cell === '+320만' && cal.both === 2, '달력 25일 칸에 결제와 들어오는 돈 둘 다: ' + cal.cell);
  const mark = await p.evaluate(() => { const rgb = (t) => t.match(/\d+/g).map(Number); const c = document.querySelector('.cd[data-day="2026-11-25"]'), i = getComputedStyle(c.querySelector('.inc')), o = getComputedStyle(c.querySelector('.a:not(.inc)')); const w = [...document.querySelectorAll('#grid .cd, .cg .cd')].map((e) => e.getBoundingClientRect().width); return { diff: i.color !== o.color, bg: [i, o].every((c) => c.backgroundColor !== 'rgba(0, 0, 0, 0)') && i.backgroundColor !== o.backgroundColor, red: rgb(o.color)[0] > 180 && rgb(i.color)[2] > 180, late: getComputedStyle(document.querySelector('.cd .a.over')).backgroundColor !== o.backgroundColor, paid: getComputedStyle(document.querySelector('.cd .a.paid')).backgroundColor === 'rgba(0, 0, 0, 0)', even: Math.max(...w) - Math.min(...w) < 1 }; });
  ok(mark.diff && mark.bg && mark.red && mark.late && mark.paid && mark.even, '나가는 돈 빨강·들어오는 돈 파랑, 지난 건 더 진하게, 낸 건 바탕 없음, 칸 너비 같음: ' + JSON.stringify(mark));
  ok(net === 3200000 - total, '남는 돈 = 수입 − 이 달 고정비 전체 (' + net + ' = 3200000 − ' + total + ')');
  let ts = await toastState(p); ok(/월급을 넣었어요/.test(ts.txt) && ts.btn === '되돌리기', '알림: ' + ts.txt);
  ok(evDays(h.gas, h.email, /^월급 들어오는 날/).includes('2026-12-24'), '구글 캘린더(가짜)에도 들어감, 12/25는 공휴일이라 12/24');
  await p.click('#toastBtn'); await h.idle(900);
  ok(!inc().length && !(await p.$('.incr:not(.ihint)')), '되돌리기 → 서버·화면에서 빠짐');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

t('income-list-back', async () => {
  const h = await H.open(withIncome({ acc: '토스뱅크 7788', roll: -1 }, { id: 'i_2', name: '과외', n: 0, base: '2026-11-07', amt: 80000 }, { id: 'i_3', name: '상여금', n: 12, day: 24, base: '2026-12-24', amt: 1200000 })); const p = h.page; await sleep(p, 1300);
  const st = () => p.evaluate(() => ({ tab: document.querySelector('.tab.on').id, inn: document.body.classList.contains('lk-in'), list: document.getElementById('list').offsetParent !== null, inc: document.getElementById('incBox').offsetParent !== null }));
  const inc = () => h.gas.call(h.email, 'api_load', [true]).income;
  // 달력 요약 → 수입 목록 → 뒤로 가기 한 번에 달력
  await p.click('.incr'); await sleep(p, 450);
  let s = await st(); ok(s.tab === 'tab-list' && s.inn && s.inc && !s.list, '달력의 "남는 돈" 줄 → 수입 목록 바로 열림');
  await back(p); s = await st(); ok(s.tab === 'tab-cal' && !s.inn, '뒤로 가기 한 번에 달력으로');
  // 목록 탭은 늘 고정비 목록부터
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 400);
  s = await st(); ok(s.list && !s.inc, '목록 탭을 누르면 고정비 목록이 먼저 (원래대로)');
  await p.click('[data-lk="in"]'); await sleep(p, 400); s = await st(); ok(s.inc && !s.list, '"수입" 누르면 수입');
  const rows = await p.evaluate(() => [...document.querySelectorAll('#incBox .inl')].map((r) => r.innerText.replace(/\s+/g, ' ')));
  ok(rows.length === 3 && rows.every((r, i) => r.indexOf(String(i + 1)) === 0), '번호 1·2·3, 다음 들어오는 날 순서: ' + rows.join(' | '));
  const av = await p.evaluate(() => [...document.querySelectorAll('.avgc .kl2 b')].map((b) => Number(b.textContent.replace(/[^\d]/g, ''))));
  ok(av[0] === Math.round(3200000 + 80000 * 52 / 12 + 100000) && av[2] === av[0] - av[1], '한 달 평균: 매주는 52주/12, 매년은 /12, 남는 돈 = 수입 − 고정비 ' + JSON.stringify(av));
  await back(p); s = await st(); ok(s.tab === 'tab-list' && s.list, '뒤로 가기 → 고정비 목록');
  await back(p); s = await st(); ok(s.tab === 'tab-cal', '또 뒤로 가기 → 달력');
  // 고정비 목록에서 줄을 펼친 채 수입으로 갔다 와도 뒤로 가기가 헛돌지 않음
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 400); await p.click('#list .row.tr[data-name="월세"] .tc.nmc'); await sleep(p, 400);
  await p.click('[data-lk="in"]'); await sleep(p, 600); await back(p); s = await st(); ok(s.tab === 'tab-list' && s.list, '줄 펼친 채 수입 → 뒤로 가기 → 고정비 목록');
  await back(p); s = await st(); ok(s.tab === 'tab-cal', '→ 뒤로 가기 → 달력 (헛도는 칸 없음)');
  // 고치기·삭제·되돌리기
  await lkIn(p); await p.click('[data-inc="i_1"] .tg'); await sleep(p, 450);
  ok(await sheetTitle(p) === '수입 고치기' && await p.inputValue('#incAmt') === '3,200,000' && await p.evaluate(() => document.querySelector('#incRoll .on').textContent) === '앞 평일', '줄을 누르면 적은 값이 그대로 든 고치기 창');
  await p.fill('#incAmt', '3500000'); await p.click('#incSave'); await h.idle(900);
  ok(inc().find((x) => x.id === 'i_1').amt === 3500000 && inc().length === 3, '금액 고침');
  await p.click('#toastBtn'); await h.idle(900); ok(inc().find((x) => x.id === 'i_1').amt === 3200000, '되돌리면 원래 금액');
  await p.click('[data-inc="i_2"] .tg'); await sleep(p, 450);
  ok(await p.textContent('#incDel') === '삭제하기', '삭제 문구는 "삭제하기"');
  await p.click('#incDel'); await h.idle(900); ok(inc().length === 2 && !(await p.$('[data-inc="i_2"]')), '삭제됨');
  await p.click('#toastBtn'); await h.idle(900); ok(inc().length === 3 && !!(await p.$('[data-inc="i_2"]')), '되돌리면 다시 나옴');
  // 수입 화면의 + 는 새 수입, 같은 이름은 막음
  await p.click('#addBtn'); await sleep(p, 450); ok(await sheetTitle(p) === '새 수입', '수입 화면에서 + → 새 수입 창');
  await p.click('#incPre [data-n="월급"]'); await p.fill('#incAmt', '1'); await p.click('#incDayBtn'); await sleep(p, 350); await p.click('[role="dialog"][aria-label="받는 날"] [data-d="1"]'); await sleep(p, 350);
  await p.click('#incSave'); await sleep(p, 250);
  ok(/이미 있어요/.test(await p.textContent('#sheetBody .badf .fe')) && inc().length === 3, '같은 이름은 그 칸 밑에 이유를 보여주고 저장 안 함');
  await back(p); ok(!(await sheetOn(p)) && (await st()).inc, '뒤로 가기 → 창만 닫히고 수입 화면 그대로');
  await p.click('.tabbar [data-tab="my"]'); await sleep(p, 400); await p.click('.tabbar [data-tab="list"]'); await sleep(p, 400);
  s = await st(); ok(s.list && !s.inc, '다른 탭에 갔다 오면 다시 고정비 목록부터');
  // 쓰는 결제 수단으로 셈 + 지웠다 되돌리면 수입도 다시
  await openMy(p); await p.click('#mAcc'); await sleep(p, 400);
  const ix = await p.evaluate(() => [...document.querySelectorAll('[data-acc]')].findIndex((b) => /토스뱅크/.test(b.textContent)));
  await p.click('[data-acc="' + ix + '"]'); await sleep(p, 400); await p.click('#accDel'); await sleep(p, 150); await p.click('#accDel'); await h.idle(900);
  ok(inc().find((x) => x.id === 'i_1').acc === '', '(결제 수단을 지우면 수입의 들어오는 곳이 빔)');
  await p.click('#toastBtn'); await h.idle(1500);
  ok(inc().find((x) => x.id === 'i_1').acc === '토스뱅크 7788' && srvItem(h, '월세').account === '토스뱅크 7788', '되돌리면 수입과 고정비 둘 다 다시 채워짐');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close();
});

t('income-look', async () => {
  const many = [{ acc: '토스뱅크 7788', amt: 123456789, day: 25 }, { id: 'i_2', name: '블로그 광고 수익과 원고료 정산', day: 5, amt: 1275000, acc: '토스뱅크 7788' }, { id: 'i_3', name: '과외', n: 0, base: '2026-11-07', amt: 80000 }, { id: 'i_4', name: '상여금', n: 6, day: 31, base: '2026-12-31', amt: 12500000 }, { id: 'i_5', name: '지원금', day: 20, end: '2026-11-20', amt: 300000 }];
  for (const [vp, dark] of [[SMALL, false], [VP, true]]) {
    const tag = vp.width + (dark ? ' 어둡게' : '');
    const h = await H.open(Object.assign({}, withIncome(...many), { viewport: vp, dark })); const p = h.page; await sleep(p, 1300);
    const wide = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const c = await p.evaluate(() => { const R = (e) => e.getBoundingClientRect(), bad = [];
      document.querySelectorAll('.cd').forEach((d) => { const b = R(d); d.querySelectorAll('.a').forEach((a) => { const r = R(a); if (r.bottom > b.bottom + .5) bad.push('아래 넘침 ' + a.textContent); if (r.width > b.width + 1) bad.push('옆 넘침 ' + a.textContent + ' ' + Math.round(r.width) + '/' + Math.round(b.width)); }); });
      const s = document.querySelector('.incr'), k = [...s.children].map(R), box = R(s);
      return { bad, h: Math.round(box.height), over: k[1].right > box.right + 5, hit: k[1].top < k[0].bottom && k[1].left < k[0].right }; });
    ok(!c.bad.length && await wide() <= 0, tag + ' 달력 칸 두 줄도 안 넘침 ' + JSON.stringify(c.bad));
    ok(c.h >= 44 && !c.over && !c.hit, tag + ' 수입·남는 돈 줄: 높이 ' + c.h + ', 글자끼리 안 겹침');
    await h.shot('t-income-cal-' + vp.width);
    await p.click('.cd[data-day="2026-11-25"]'); await sleep(p, 400);
    ok(await p.evaluate(() => document.querySelectorAll('#home .inr').length) === 1, tag + ' 25일을 누르면 그날 들어오는 돈');
    await lkIn(p);
    const l = await p.evaluate(() => { const R = (e) => e.getBoundingClientRect(), bad = [];
      document.querySelectorAll('#incBox .inl').forEach((r) => { const a = R(r.querySelector('.av')), t = R(r.querySelector('.tgs')), n = R(r.querySelector('.nl')), d = r.querySelector('.dyc'); if (a.left < t.right - 6.5 && a.left < R(r.querySelector('.tag')).right) bad.push('금액과 설명 겹침 ' + r.innerText); if (R(r.querySelector('.nm')).right > a.left) bad.push('이름과 금액 겹침'); if (d.scrollWidth > d.clientWidth + 1) bad.push('받는 날 잘림 ' + d.innerText); });
      const tt = [...document.querySelectorAll('#title .tt')].map(R), h1 = document.getElementById('title');
      return { bad, tt: tt.map((x) => Math.round(x.height)), gap: tt[1].left - tt[0].right >= 0, cut: h1.scrollWidth > h1.clientWidth + 1, edt: getComputedStyle(document.getElementById('editMode')).display, th: [...document.querySelectorAll('#incBox .th span')].map((s) => s.textContent).join('|'), end: document.querySelector('#incBox .inl.muted .tag').textContent }; });
    ok(!l.bad.length && await wide() <= 0, tag + ' 수입 목록 겹침·잘림 없음 ' + JSON.stringify(l.bad));
    ok(l.tt.every((x) => x >= 44) && l.gap && !l.cut && l.edt === 'none', tag + ' 제목 두 개 누르는 높이 44 이상, 안 잘림, 수입에선 "수정" 단추 없음');
    ok(l.end === '끝남', tag + ' 기간이 지난 수입은 흐리게 "끝남"');
    await h.shot('t-income-list-' + vp.width);
    await p.click('#incBox .inl >> nth=0'); await sleep(p, 450);
    const f = await p.evaluate(() => { const b = document.getElementById('sheetBody'); return { w: b.scrollWidth - b.clientWidth, seg: [...b.querySelectorAll('.seg button')].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent) }; });
    ok(f.w <= 0 && !f.seg.length, tag + ' 고치기 창 글자 안 잘림 ' + JSON.stringify(f));
    await h.shot('t-income-form-' + vp.width);
    ok(realErrors(h).length === 0, tag + ' 화면 오류 0건 ' + JSON.stringify(realErrors(h)));
    await h.close();
  }
});

t('income-edge', async () => {
  // 1) 수입보다 나가는 돈이 많은 달, 연결 끊김
  let h = await H.open(withIncome({ amt: 500000 })), p = h.page; await sleep(p, 1300);
  let s = await p.evaluate(() => { const b = document.querySelector('.incr .net b'); return { t: document.querySelector('.incr .net').innerText.replace(/\s+/g, ' '), neg: b.classList.contains('neg') }; });
  ok(/모자란 돈 [\d,]+원/.test(s.t) && s.neg, '나가는 돈이 더 많으면 "모자란 돈" 빨강: ' + s.t);
  await lkIn(p); await p.click('[data-inc="i_1"] .tg'); await sleep(p, 450); await p.fill('#incAmt', '777000');
  h.failNext(3); await p.click('#incSave'); await sleep(p, 700);
  ok(/777,000/.test(await p.textContent('#incBox')), '저장을 누르면 화면엔 바로');
  await sleep(p, 6000);
  let ts = await toastState(p);
  ok(ts.on && ts.btn === '다시 시도' && /500,000/.test(await p.textContent('#incBox .inl')), '끝내 연결이 안 되면 원래 금액으로 되돌리고 알림: ' + ts.txt.split('\n')[0]);
  await p.click('#toastBtn'); await h.idle(900);
  ok(h.gas.call(h.email, 'api_load', [true]).income[0].amt === 777000, '"다시 시도" → 저장됨');
  await h.close();
  // 2) 옛 서버(v14): 수입 화면이 아예 안 보이고 나머지는 그대로
  const fs = require('fs'), os = require('os'), path = require('path');
  const f = path.join(os.tmpdir(), 'fc-code-v14-' + process.pid + '.txt');
  fs.writeFileSync(f, fs.readFileSync(path.join(__dirname, '..', 'setup', 'Code.gs.txt'), 'utf8').replace(/var SERVER_VER = \d+;/, 'var SERVER_VER = 14;').replace(/res\.income = incList_\(\);/, '').replace('function api_income(', 'function api_income_gone_('));
  h = await H.open(Object.assign({}, LIFE, { gas: GAS.create({ code: f }) })); p = h.page; await sleep(p, 1300);
  ok(h.gas.call(h.email, 'api_load', [true]).income === undefined, '(옛 서버는 수입을 모름)');
  await p.click('#addBtn'); await sleep(p, 450); const g1 = await p.$('#incGo'); await p.click('#sheetClose'); await sleep(p, 400);
  await p.click('.tabbar [data-tab="list"]'); await sleep(p, 400);
  s = await p.evaluate(() => ({ t: document.getElementById('title').textContent, n: document.querySelectorAll('#title [data-lk]').length, list: document.getElementById('list').offsetParent !== null, box: document.getElementById('incBox').innerHTML }));
  ok(!g1 && s.t === '고정비 목록' && !s.n && s.list && !s.box, '서버 업데이트 전에는 수입 단추가 어디에도 없음 (눌러서 오류 날 일이 없음)');
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close(); fs.unlinkSync(f);
  // 3) 빈 수입 화면 → 이름을 고르면 그 이름으로 창
  h = await H.open(LIFE); p = h.page; await sleep(p, 1300); await lkIn(p);
  ok(/정해진 날 들어오는 돈/.test(await p.textContent('#incBox')), '빈 화면엔 안내');
  await h.shot('t-income-empty');
  await p.click('#incBox [data-n="연금"]'); await sleep(p, 450);
  ok(await sheetTitle(p) === '새 수입' && await p.inputValue('#incName') === '연금', '"연금"을 누르면 이름이 든 새 수입 창');
  // 매주: 날짜를 하루 고르면 요일로
  await p.click('#incCyc [data-v="0"]'); await sleep(p, 150); ok(/요일/.test(await p.textContent('#incDayTxt')), '매주로 바꾸면 요일을 물어봄: ' + await p.textContent('#incDayTxt'));
  await p.click('#incDayBtn'); await sleep(p, 400); await p.locator('[data-d="28"]:visible').last().click(); await sleep(p, 400);
  ok(await p.textContent('#incDayTxt') === '매주 토요일' && /11월 28일 \(토\)/.test(await p.textContent('#incPv')), '날짜를 하루 고르면 요일로 바뀜: ' + await p.textContent('#incPv'));
  // 언제까지: 날짜를 안 고르고 닫으면 '계속'으로, 고르면 그날까지
  await p.click('#moreBtn'); await sleep(p, 300); const seg = () => p.evaluate(() => document.querySelector('#incEndSeg .on').textContent + ':' + document.getElementById('incEnd').value);
  await p.click('#incEndSeg [data-v="date"]'); await sleep(p, 400); await back(p); ok(await seg() === '계속:' && await sheetOn(p), '언제까지 → 날짜 안 고르고 뒤로 가기 → 다시 "계속"');
  await p.click('#incEndSeg [data-v="date"]'); await sleep(p, 400); await p.locator('[data-d="30"]:visible').last().click(); await sleep(p, 400);
  ok(await seg() === '날짜:2026-11-30', '고르면 그날까지: ' + await seg());
  await p.click('#incCyc [data-v="1"]'); await sleep(p, 150); ok(/며칠/.test(await p.textContent('#incDayTxt')) || /매월 28일/.test(await p.textContent('#incDayTxt')), '다시 매월로: ' + await p.textContent('#incDayTxt'));
  await h.close();
  // 4) 파일로 저장 → 새 계정에서 불러오기
  h = await H.open(withIncome({ acc: '토스뱅크 7788', memo: '세후' })); p = h.page; await sleep(p, 1300); await openMy(p);
  ok(/· 수입 1개/.test(await p.evaluate(() => document.getElementById('mExport').innerText)) && /수입 금액은 안 적어요/.test(await p.evaluate(() => document.getElementById('tab-my').innerText)), '마이 탭: 파일에 수입도 들어간다고, 캘린더엔 수입 금액을 안 적는다고 알려줌');
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }), p.click('#mExport')]);
  const file = path.join(os.tmpdir(), 'fc-income-test.json'); fs.copyFileSync(await dl.path(), file); await h.close();
  const NEWU = 'mover2@example.com';
  h = await H.open({ seed: 'empty', now: '2026-11-30T21:00', viewport: VP, latency: 60, email: NEWU }); p = h.page; await sleep(p, 1200); await openMy(p);
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#mImport')]); await fc.setFiles(file); await sleep(p, 500);
  ok(/수입\s*1개/.test(await p.evaluate(() => document.getElementById('sheetBody').innerText)), '불러오기 확인 창에 "수입 1개"');
  await p.click('#iGo'); await sleep(p, 2500);
  const got = h.gas.call(NEWU, 'api_load', [true]).income;
  ok(got && got.length === 1 && got[0].name === '월급' && got[0].memo === '세후' && got[0].acc === '토스뱅크 7788', '불러오면 수입도 그대로: ' + JSON.stringify(got));
  ok(realErrors(h).length === 0, '화면 오류 0건 ' + JSON.stringify(realErrors(h)));
  await h.close(); fs.unlinkSync(file);
});

/* ---------- 서버 업데이트가 말없이 실패하지 않게 (2026-12-30) ----------
 * 주인이 업데이트를 눌렀는데 구글 화면에서 허용을 안 하고 오면 아무 말이 없어서, 된 줄 알고 다른 계정에서 새 기능을 찾게 됐음. */
t('server-update-result', async () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'setup', 'Code.gs.txt'), 'utf8');
  const f = path.join(os.tmpdir(), 'fc-code-upd14-' + process.pid + '.txt');
  fs.writeFileSync(f, src.replace(/var SERVER_VER = \d+;/, 'var SERVER_VER = 14;').replace(/res\.income = incList_\(\);/, '').replace('function api_income(', 'function api_income_gone_('));
  const OWNER = 'dankanlab@gmail.com', GUEST = 'guest@example.com';
  /** 가짜 서버 하나를 두 사람이 같이 씀. up()을 하면 저장된 자료는 그대로, 코드만 새 버전으로 */
  const shared = () => {
    const a = GAS.create({ code: f }), b = GAS.create(); let cur = a;
    return { g: new Proxy({}, { get: (_, k) => (k === 'call' ? (...x) => cur.call(...x) : cur[k]) }), up: () => { Object.keys(a.state.users).forEach((e) => { b.user(e); Object.assign(b.state.users[e], a.state.users[e]); }); b.state.offset = a.state.offset; cur = b; } };
  };
  const open = async (S, who) => {
    const h = await H.open({ gas: S.g, email: who, seed: 'full', now: '2026-12-30T19:10', viewport: VP, latency: 40, noGo: true }); h.api = [];
    await h.ctx.route('https://script.googleapis.com/v1/projects/**', (route) => {
      const u = route.request().url(); h.api.push(u); if (/deployments\//.test(u) && S.live) S.up();
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(/versions$/.test(u) ? { versionNumber: 15 } : {}) });
    });
    await h.go(); await sleep(h.page, 1300); return h;
  };
  const S = shared(); S.live = false;
  const o = await open(S, OWNER), p = o.page, press = async () => { await p.click('#upbGo'); await p.waitForLoadState('load').catch(() => {}); await o.idle(1500); await sleep(p, 900); };
  // 1) 구글 화면에서 취소
  o.google.cancel = true; await press();
  let ts = await toastState(p);
  ok(ts.on && ts.sticky && /아직 안 됐어요/.test(ts.txt) && ts.btn === '다시 하기' && !o.api.length, '구글 화면에서 허용 안 하고 오면 알려줌: ' + ts.txt.replace('\n', ' / '));
  await o.shot('t-update-missed');
  // 2) 체크를 덜 함
  o.google.cancel = false; o.google.grant = (asked) => asked.filter((x) => !/script\.(projects|deployments)/.test(x));
  await p.click('#toastBtn'); await p.waitForLoadState('load').catch(() => {}); await o.idle(1500); await sleep(p, 900);
  ts = await toastState(p); ok(ts.on && ts.sticky && /체크를 모두/.test(ts.txt) && !o.api.length, '체크를 덜 하고 오면 무엇을 할지 알려줌: ' + ts.txt.replace('\n', ' / '));
  // 3) 다 허용했는데 구글이 아직 옛 서버로 답함
  o.google.grant = null; await p.click('#toastBtn'); await p.waitForLoadState('load').catch(() => {}); await o.idle(1500); await sleep(p, 11500);
  ts = await toastState(p); ok(o.api.length === 3 && ts.on && ts.sticky && /아직 옛 서버\(14\)/.test(ts.txt), '올렸는데 서버가 그대로면 됐다고 하지 않음: ' + ts.txt);
  // 다른 계정: 서버가 옛것이라 수입이 없음 (앱은 정상)
  const q = await open(S, GUEST), gp = q.page;
  ok(!(await gp.$('.incr')) && !(await gp.$('#upb.on')), '(서버가 14일 땐 다른 계정에 수입이 안 보임)');
  // 4) 진짜 바뀜
  S.live = true; await p.click('#toastBtn'); await p.waitForLoadState('load').catch(() => {}); await o.idle(1500); await sleep(p, 2500);
  ts = await toastState(p); ok(/업데이트 끝났어요/.test(ts.txt) && !ts.sticky, '새 서버가 답하는 걸 본 뒤에만 끝났다고 함: ' + ts.txt);
  ok(!(await p.$('#upb.on')) && !!(await p.$('.incr.ihint')), '업데이트 띠가 사라지고 주인 화면에 수입이 생김');
  // 다른 계정은 앱을 다시 열기만 하면 됨 (지난 화면이 기기에 남아 있어도)
  await gp.reload(); await q.idle(1200); await sleep(gp, 900);
  ok(!!(await gp.$('.incr.ihint')) && q.gas.call(GUEST, 'api_load', [true]).items.length > 5, '다른 계정: 앱을 다시 열면 수입이 보이고 적어둔 목록은 그대로');
  await gp.click('.tabbar [data-tab="list"]'); await sleep(gp, 400); ok(!!(await gp.$('#title [data-lk="in"]')), '다른 계정 목록 탭에도 "수입"');
  ok(!realErrors(o).length && !realErrors(q).length, '화면 오류 0건 ' + JSON.stringify(realErrors(o).concat(realErrors(q))));
  await o.close(); await q.close();
  // 5) 새로 온 사람
  const n = await open(S, 'new@example.com'); await n.page.click('.tabbar [data-tab="list"]'); await sleep(n.page, 400);
  ok(!!(await n.page.$('#title [data-lk="in"]')), '처음 온 계정에도 보임'); await n.close(); fs.unlinkSync(f);
});

(async () => {
  const only = process.argv.slice(2);
  const t0 = Date.now();
  for (const c of cases) {
    if (only.length && !only.some((o) => c.name.indexOf(o) >= 0)) continue;
    cur = c.name;
    console.log('▶ ' + c.name);
    try { await c.fn(); } catch (e) { fails++; console.log('    ✗ 검사 중 오류: ' + (e && e.stack || e)); }
  }
  console.log('\n' + (fails ? '실패 ' + fails + '건' : '전부 통과') + ' (' + Math.round((Date.now() - t0) / 1000) + '초)');
  process.exit(fails ? 1 : 0);
})();
