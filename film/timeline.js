// Shared between the browser engine and the node driver.
(function (root) {
  const FPS = 30;
  const DURATION = 88.0;
  // Scenes overlap where they cross-dissolve: fin/fout are the dissolve lengths.
  const SCENES = [
    { spp: 4, name: 'void',     a: 0.0,  b: 9.0,  fin: 0,   fout: 0,   mode: 0 },
    { spp: 4, name: 'nebula',   a: 9.0,  b: 22.0, fin: 0,   fout: 1.5, mode: 0 },
    { spp: 4, name: 'planet',   a: 20.5, b: 31.0, fin: 1.5, fout: 1.0, mode: 0 },
    { spp: 3, name: 'ocean',    a: 30.0, b: 46.0, fin: 1.0, fout: 1.0, mode: 0 },
    { spp: 3, name: 'mountain', a: 45.0, b: 57.0, fin: 1.0, fout: 0,   mode: 0 },
    { spp: 6, name: 'city',     a: 57.0, b: 73.0, fin: 0,   fout: 1.0, mode: 0 },
    { spp: 4, name: 'planet',   a: 72.0, b: 81.5, fin: 1.0, fout: 1.5, mode: 1 },
    { spp: 4, name: 'void',     a: 80.0, b: 88.0, fin: 1.5, fout: 0,   mode: 1 },
  ];
  const CAPTIONS = [
    { a: 2.6,  b: 7.6,  ko: '처음에, 한 점의 빛이 있었다',        en: 'In the beginning, there was a single point of light' },
    { a: 12.6, b: 18.6, ko: '빛은 흩어져 별이 되고',              en: 'It scattered, and became the stars' },
    { a: 24.9, b: 29.4, ko: '별은 한 세계의 아침이 되었다',        en: 'A star became the morning of a world' },
    { a: 33.2, b: 39.8, ko: '바다는 그 빛을 품었고',              en: 'The sea took the light into itself' },
    { a: 47.2, b: 53.6, ko: '땅은 그 빛을 향해 솟았다',            en: 'The land rose up to meet it' },
    { a: 60.6, b: 67.6, ko: '그리고 우리는, 스스로 빛이 되었다',    en: 'And we, at last, became light ourselves' },
    { a: 80.4, b: 87.0, ko: '빛에서 빛으로',                      en: 'From Light to Light', title: true },
  ];
  const TL = { FPS, DURATION, SCENES, CAPTIONS, FRAMES: Math.round(FPS * DURATION) };
  if (typeof module !== 'undefined' && module.exports) module.exports = TL; else root.TL = TL;
})(typeof window !== 'undefined' ? window : globalThis);
