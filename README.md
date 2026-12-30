# 고정비 달력

매달 나가는 고정비를 달력으로 보고, 낸 건 체크하고, 결제일을 구글 캘린더에 넣어 주는 앱이에요. 월급처럼 정해진 날 들어오는 돈도 적어 두고 얼마 남는지 볼 수 있어요. 만든 곳: Dankan Lab

- 앱 주소: https://dankanlab.github.io/gojeongbi/
- 개인정보 처리방침: [privacy.html](privacy.html) · 이용약관: [terms.html](terms.html)
- 문의: dankanlab@gmail.com

## 구조

- `index.html` 앱 화면 전부. 구글 로그인(OAuth) 뒤 Apps Script API(`scripts.run`)로 서버 함수를 불러요. 설정은 `window.FC_CONFIG`.
- `manifest.webmanifest`, `sw.js`, `icons/` 홈 화면에 설치되는 웹 앱(PWA) 정보. 배포할 때마다 `sw.js` 캐시 번호와 `FC_CONFIG.build`를 같이 올려요.
- `setup/Code.gs.txt`, `setup/appsscript.json.txt` 서버(구글 Apps Script) 코드와 설정. 사용자 목록은 그 사람 구글 계정 몫의 저장 공간(UserProperties)에만 들어가요.
- `privacy.html`, `terms.html` 처리방침과 약관
- `dev/` 개발용 화면 테스트 도구 (배포와 상관없음). 쓰는 법은 `dev/README.md`
