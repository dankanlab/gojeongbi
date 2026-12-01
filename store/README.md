# 플레이스토어 등록 그림

- `1-cal.png` ~ `4-dark.png`: 휴대전화 스크린샷(1080x1920, 알파 없음). 가짜 자료(dev 테스트 도구 seed 'full')로 찍음.
- `feature-1024x500.png`: 그래픽 이미지.
- 다시 만들기: `dev`에서 `npm install` 뒤 `FC_SHOT_DIR=<폴더> node store/shots.js`로 앱 화면을 찍고, `S=<그 폴더> node store/render.js`로 테두리·문구를 입힌 다음 알파를 빼서(RGB) 저장.
