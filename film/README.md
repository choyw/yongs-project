# 빛에서 빛으로 — From Light to Light

코드만으로 만든 88초짜리 단편 영상입니다. 촬영 소스, 스톡 영상, 생성형 AI 이미지는 쓰지 않았고,
모든 장면은 GLSL 프래그먼트 셰이더로, 음악은 numpy 신시사이저로 합성했습니다.

| 시간 | 장면 | 셰이더 |
| --- | --- | --- |
| 0:00 | 한 점의 빛 | `shaders/void.glsl` |
| 0:09 | 폭발과 성운 | `shaders/nebula.glsl` |
| 0:20 | 행성의 첫 일출 (대기 단일 산란) | `shaders/planet.glsl` |
| 0:30 | 바다 | `shaders/ocean.glsl` |
| 0:45 | 운해 위의 산맥, 낮에서 황혼으로 | `shaders/mountain.glsl` |
| 0:57 | 밤의 도시 | `shaders/city.glsl` |
| 1:12 | 행성의 밤, 다시 한 점의 빛 | `planet.glsl` / `void.glsl` (mode 1) |

## 구조

- `timeline.js` — 장면 구간, 디졸브, 자막, 장면별 샘플 수
- `engine.js` — 브라우저 쪽 렌더러: 지터 샘플 누적(안티에일리어싱 + 180° 셔터 모션 블러) →
  블룸 피라미드 → 아나모픽 스트릭 → 렌즈 왜곡·색수차 → ACES 톤맵 → 자막 → 필름 그레인
- `render.js` — 헤드리스 Chromium(WebGL2)을 구동해 프레임을 ffmpeg로 보내는 드라이버
- `audio.py` — 사운드트랙 합성 (80 BPM, D단조, 마지막에 D장조로 해결)
- `render_all.sh` — 병렬 청크 렌더 후 영상·음악 합치기

## 다시 만들기

```bash
python3 audio.py out/soundtrack.wav      # 약 15초
./render_all.sh                          # 4코어 CPU 렌더로 1시간 남짓
node render.js still 24.2 frame.png --scale 0.5   # 특정 시점의 스틸
```

필요한 것: Node + Playwright(Chromium), ffmpeg, Python 3 + numpy.

## 글꼴

`fonts/`의 나눔명조와 Cormorant Garamond는 SIL Open Font License 1.1로 배포되는 글꼴입니다.
