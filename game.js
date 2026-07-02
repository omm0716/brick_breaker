/*
  ╔═══════════════════════════════════════════════════════════════════╗
  ║                   NEON BREAKER — game.js                          ║
  ║  JavaScript 파일의 역할: 게임의 "동작/로직"을 담당                ║
  ║  HTML이 "뼈대", CSS가 "옷"이라면, JS는 "근육(동작)" 입니다       ║
  ╠═══════════════════════════════════════════════════════════════════╣
  ║  주요 개념                                                         ║
  ║  - Canvas API    : 화면에 도형·이미지를 그리는 HTML5 기술          ║
  ║  - 게임 루프      : 1초에 60번 화면을 다시 그려 애니메이션 구현    ║
  ║  - 이벤트 리스너  : 키보드·마우스 입력을 감지해 반응              ║
  ║  - 충돌 감지      : 공과 벽돌이 겹쳤는지 계산하는 수학적 처리    ║
  ╚═══════════════════════════════════════════════════════════════════╝
*/


// ═══════════════════════════════════════════════════════════════════
//  0. 캔버스 설정
// ═══════════════════════════════════════════════════════════════════

/*
  document.getElementById("gameCanvas")
  → HTML 파일에서 id="gameCanvas"를 가진 <canvas> 태그를 찾아서 가져옴
  const → 값이 바뀌지 않는(재할당 불가) 변수 선언
*/
const canvas = document.getElementById("gameCanvas");

/*
  getContext("2d")
  → 캔버스에서 "2D 그리기 도구(붓)"를 꺼냄
  이 ctx 객체를 통해 선, 원, 사각형, 텍스트를 그릴 수 있음
  ctx 는 context의 약자
*/
const ctx = canvas.getContext("2d");


// ═══════════════════════════════════════════════════════════════════
//  1. Web Audio API — 효과음 합성
// ═══════════════════════════════════════════════════════════════════

/*
  AudioContext: 소리를 만들고 재생하는 브라우저 내장 음향 엔진
  window.AudioContext || window.webkitAudioContext
  → 브라우저마다 이름이 달라서, 둘 중 지원하는 것을 사용
    (|| 는 "또는", 앞이 없으면 뒤를 사용)
*/
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

/*
  playBeep: 짧은 비프음을 재생하는 함수
  매개변수(파라미터):
    freq  → 주파수 (Hz). 높을수록 고음. 기본값 660Hz
    dur   → 재생 시간 (초). 기본값 0.07초
    vol   → 볼륨 (0~1). 기본값 0.18
    type  → 파형 종류: "sine"(부드러움) | "square"(날카로움) | "sawtooth"(거침)
*/
function playBeep(freq = 660, dur = 0.07, vol = 0.18, type = "square") {
    // Oscillator(오실레이터): 특정 주파수의 소리 파형을 만드는 발생기
    const osc  = audioCtx.createOscillator();

    // GainNode: 볼륨(크기)을 조절하는 노드
    const gain = audioCtx.createGain();

    // 오실레이터 → 볼륨 조절 → 스피커(destination)로 연결
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.type = type;

    /*
      audioCtx.currentTime → 현재 재생 시점(초)
      setValueAtTime(값, 시점) → 특정 시점에 값을 설정
    */
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(vol, audioCtx.currentTime);

    /*
      exponentialRampToValueAtTime → 지수적으로(자연스럽게) 볼륨을 줄여
      소리가 "뚝" 끊기지 않고 페이드아웃되게 함
      0.001은 거의 0 (0이면 오류 발생)
    */
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);

    osc.start(audioCtx.currentTime);           // 지금 재생 시작
    osc.stop(audioCtx.currentTime + dur + 0.01); // dur 후에 멈춤
}

// 각 상황별 효과음 함수 (playBeep를 감싸서 기억하기 쉬운 이름으로 제공)
function playPowerUp()    { playBeep(880, 0.12, 0.22, "sine"); setTimeout(() => playBeep(1100, 0.1, 0.18, "sine"), 80); }
function playWallBounce() { playBeep(300, 0.04, 0.10, "sine"); }
function playPaddleHit()  { playBeep(440, 0.05, 0.15, "sine"); }
function playLifeLost()   { playBeep(160, 0.25, 0.22, "sawtooth"); }


// ═══════════════════════════════════════════════════════════════════
//  2. 상수 (절대 바뀌지 않는 값들)
// ═══════════════════════════════════════════════════════════════════

/*
  const로 선언된 상수는 값을 바꿀 수 없음
  게임 내 고정 설정값들을 상수로 관리하면
  나중에 밸런스 조정 시 이 부분만 수정하면 됨
*/

const ORIGINAL_PADDLE_W = 120;   // 패들 기본 너비 (픽셀)
const PADDLE_WIDE_W     = 240;   // 파워아이템 효과 시 패들 너비 (2배)
const WIDE_DURATION     = 8000;  // 파워아이템 지속 시간 (밀리초, 1000ms = 1초)
const POWERUP_CHANCE    = 0.20;  // 벽돌 파괴 시 파워아이템 드롭 확률 (20%)
const POWERUP_SPEED     = 2.5;   // 파워아이템이 아래로 떨어지는 속도 (픽셀/프레임)

/*
  Math.sqrt(32): 32의 제곱근 ≈ 5.66
  공의 기본 속도: dx=4, dy=-4 → 피타고라스 정리로 실제 속력 = √(4²+4²) = √32 ≈ 5.66
  → 패들에 부딪혔을 때 각도가 바뀌어도 속력은 일정하게 유지하기 위해 미리 계산
*/
const BASE_BALL_SPEED = Math.sqrt(32);


// ═══════════════════════════════════════════════════════════════════
//  3. 스테이지 설정
// ═══════════════════════════════════════════════════════════════════

/*
  함수(function): 특정 기능을 묶어서 이름을 붙인 코드 블록
  getStageCfg(s) → 스테이지 번호(s)를 입력받아, 그 스테이지의 설정을 반환
*/
function getStageCfg(s) {
    /*
      return 객체: { 키: 값, ... } 형태로 여러 정보를 묶어서 반환

      Math.min(a, b): a와 b 중 작은 값 선택
      → rows: 스테이지가 높아질수록 벽돌 행이 늘어나되, 최대 8행

      speedMult: 속도 배율
      → 스테이지 1: 1.0배, 스테이지 2: 1.35배, 스테이지 3: 1.70배
    */
    return {
        rows:      Math.min(4 + s, 8),
        cols:      10,
        speedMult: 1 + (s - 1) * 0.35,
        startY:    55,
        message:   s === 1 ? null : `STAGE ${s} - 속도 UP! 벽돌 추가!`
        /*
          삼항 연산자: 조건 ? 참일때값 : 거짓일때값
          s === 1이면 null (메시지 없음), 아니면 스테이지 메시지 문자열

          템플릿 리터럴: 백틱(`)으로 감싸고 ${변수}로 값을 끼워 넣음
        */
    };
}


// ═══════════════════════════════════════════════════════════════════
//  4. 게임 상태 변수들
// ═══════════════════════════════════════════════════════════════════

/*
  let → 값이 나중에 바뀔 수 있는 변수 (const와 달리 재할당 가능)
*/

let gameState  = 'start'; // 현재 게임 상태: 'start'|'playing'|'paused'|'gameover'|'won'
let stage      = 1;       // 현재 스테이지 번호
let score      = 0;       // 현재 점수
let lives      = 3;       // 현재 생명 수
/*
  localStorage: 브라우저에 데이터를 영구적으로 저장하는 공간
  getItem('키') → 저장된 값 가져오기 (없으면 null 반환)
  parseInt(...) → 문자열을 정수로 변환 (localStorage는 항상 문자열로 저장됨)
  || '0'       → null이면 '0'으로 대체 (초기값)
*/
let highScore  = parseInt(localStorage.getItem('neonBreakerHighScore') || '0');
let stageMsg   = null;    // 스테이지 전환 시 표시할 메시지 (없으면 null)
let stageMsgTimer = 0;    // 메시지를 표시할 남은 시간 (밀리초)

// ── 키 수집 및 NEON BREAK 관련 상태 변수들
let keysCollected = {
    red: 0,
    orange: 0,
    yellow: 0,
    green: 0,
    blue: 0
};
let neonBreakActive = false; // NEON BREAK 시전 중 여부
let neonBreakTimer = 0;      // NEON BREAK 남은 연출 시간 (밀리초)

// 변신 로봇 이미지 미리 불러오기
const robotImg = new Image();
robotImg.src = "robot.png";

// 키 획득 현황 UI를 업데이트하는 함수
function updateKeyStatusBar() {
    const colors = ["red", "orange", "yellow", "green", "blue"];
    colors.forEach(color => {
        const count = keysCollected[color];
        const slot = document.getElementById("slot-" + color);
        const countEl = document.getElementById("count-" + color);
        
        if (slot && countEl) {
            countEl.textContent = count;
            if (count > 0) {
                slot.classList.add("active");
            } else {
                slot.classList.remove("active");
            }
        }
    });
}



// ═══════════════════════════════════════════════════════════════════
//  5. 패들 객체
// ═══════════════════════════════════════════════════════════════════

/*
  객체(Object): { 키: 값, ... } 형태로 관련된 데이터를 하나로 묶은 것
  paddle 객체에 패들의 위치, 크기, 속도 정보가 모두 들어있음
*/
const paddle = {
    // (canvas.width - 너비) / 2 → 캔버스 가운데에 배치
    x: (canvas.width - ORIGINAL_PADDLE_W) / 2,
    y: canvas.height - 35,  // 캔버스 바닥에서 35px 위
    width:  ORIGINAL_PADDLE_W,
    height: 14,              // 패들 높이 14px
    speed:  8,               // 키보드로 이동할 때 프레임당 이동 픽셀
    widePaddleTimer: 0       // 와이드 패들 효과 남은 시간 (0이면 비활성)
};


// ═══════════════════════════════════════════════════════════════════
//  6. 공(Ball) 배열
// ═══════════════════════════════════════════════════════════════════

/*
  배열(Array): 여러 값을 순서대로 담는 목록 → []로 표현
  balls 배열에 공 객체들을 담아 다중 공 기능을 구현

  makeBall: 새 공 객체를 만들어서 반환하는 함수
  options = {} → 기본값이 빈 객체, 호출 시 옵션을 주지 않으면 {} 사용
*/
let balls = [];

function makeBall(options = {}) {
    /*
      ?? (널 병합 연산자): 앞의 값이 null 또는 undefined면 뒤의 값 사용
      options.x ?? (paddle.x + ...) → options.x가 없으면 패들 중앙 x좌표 사용
    */
    return {
        x:          options.x  ?? (paddle.x + paddle.width / 2),
        y:          options.y  ?? (paddle.y - 8),
        dx:         options.dx ?? 0,   // x축 속도 (양수=오른쪽, 음수=왼쪽)
        dy:         options.dy ?? 0,   // y축 속도 (음수=위쪽, 양수=아래쪽)
        radius:     8,                  // 반지름 8px
        delay:      options.delay ?? true,        // 출발 전 대기 상태 여부
        delayStart: options.delayStart ?? Date.now(), // 대기 시작 시각 (밀리초)
        active:     true                // 화면에 살아있는 공인지 여부
    };
}


// ═══════════════════════════════════════════════════════════════════
//  7. 파워아이템(Powerup) 배열
// ═══════════════════════════════════════════════════════════════════

/*
  powerups 배열에 떨어지는 파워아이템 객체들을 담음
  각 아이템: { x, y, dy, type, active }
*/
let powerups = [];


// ═══════════════════════════════════════════════════════════════════
//  8. 벽돌(Brick) 설정
// ═══════════════════════════════════════════════════════════════════

const BRICK_W      = 68;   // 벽돌 가로 크기 (px)
const BRICK_H      = 22;   // 벽돌 세로 크기 (px)
const BRICK_PX     = 4;    // 벽돌 가로 간격 (px)
const BRICK_PY     = 4;    // 벽돌 세로 간격 (px)
const BRICK_START_X = 60;  // 첫 번째 벽돌의 시작 x좌표

/*
  배열 안에 객체를 담은 구조
  ROW_COLORS[행 번호] → { fill: 채우기색, border: 테두리색 }
*/
const ROW_COLORS = [
    { fill: "#E05A4E", border: "#9e3e35" }, // 0행: 빨강
    { fill: "#E8A33D", border: "#a6722b" }, // 1행: 주황
    { fill: "#FFD966", border: "#b39848" }, // 2행: 노랑
    { fill: "#2E9E5B", border: "#1f6e3f" }, // 3행: 초록
    { fill: "#00AEEF", border: "#007aab" }, // 4행: 파랑
    { fill: "#C084FC", border: "#7c3aed" }, // 5행: 보라
    { fill: "#FB7185", border: "#be123c" }, // 6행: 분홍
    { fill: "#34D399", border: "#047857" }, // 7행: 민트
];

// 벽돌 데이터를 담을 2차원 배열
let bricks = [];

/*
  initBricks: 벽돌 배열을 새로 초기화하는 함수
  스테이지가 바뀌거나 게임이 시작될 때 호출
*/
function initBricks() {
    bricks = []; // 기존 배열 초기화

    const cfg = getStageCfg(stage); // 현재 스테이지 설정 가져오기

    /*
      중첩 반복문(이중 for문): 2D 그리드를 만들 때 자주 사용
      r → 행(row), c → 열(column)
    */
    for (let r = 0; r < cfg.rows; r++) {
        bricks[r] = []; // r번째 행을 빈 배열로 초기화

        // % (나머지 연산자): r이 ROW_COLORS 개수를 넘어가면 처음 색으로 되돌림
        const colorIdx = r % ROW_COLORS.length;

        for (let c = 0; c < cfg.cols; c++) {
            bricks[r][c] = {
                // 벽돌의 x좌표: 시작점 + (열번호 × (가로크기 + 간격))
                x: BRICK_START_X + c * (BRICK_W + BRICK_PX),
                // 벽돌의 y좌표: 시작점 + (행번호 × (세로크기 + 간격))
                y: cfg.startY + r * (BRICK_H + BRICK_PY),
                width:  BRICK_W,
                height: BRICK_H,
                fill:   ROW_COLORS[colorIdx].fill,
                border: ROW_COLORS[colorIdx].border,
                colorIdx: colorIdx, // 블록의 색상 매핑 인덱스 저장
                status: 1  // 1=살아있음, 0=파괴됨
            };
        }
    }
}


// ═══════════════════════════════════════════════════════════════════
//  9. 게임 초기화 / 시작 / 재시작 함수들
// ═══════════════════════════════════════════════════════════════════

/*
  initStage: 스테이지 시작 시 공통 초기화
  → 벽돌 재생성, 파워아이템 제거, 패들 크기 초기화, 공 1개 배치
*/
function initStage() {
    initBricks();
    powerups = [];

    // 패들을 기본 크기로 되돌리고 화면 가운데에 배치
    paddle.width = ORIGINAL_PADDLE_W;
    paddle.x     = (canvas.width - paddle.width) / 2;
    paddle.widePaddleTimer = 0;

    // balls 배열을 공 1개짜리 배열로 초기화
    balls = [ makeBall() ];
}

/*
  startGame: 처음부터 새 게임 시작
*/
function startGame() {
    stage     = 1;      // 스테이지 1부터
    score     = 0;      // 점수 초기화
    lives     = 3;      // 생명 3개
    stageMsg  = null;

    // 키 수집 현황 초기화
    keysCollected = { red: 0, orange: 0, yellow: 0, green: 0, blue: 0 };
    updateKeyStatusBar();

    // 모바일 일시정지 가상버튼 상태 초기화
    const btnPause = document.getElementById("btn-pause");
    if (btnPause) {
        btnPause.textContent = "⏸ PAUSE";
        btnPause.classList.remove("active");
    }

    initStage();
    gameState = 'playing'; // 상태를 '게임 중'으로 전환
}

/*
  resetGame: 게임 오버 / 클리어 후 재시작
  → 최고 점수를 저장한 뒤 startGame 실행
*/
function resetGame() {
    saveHighScore();
    startGame();
}

/*
  advanceStage: 현재 스테이지의 벽돌을 모두 깼을 때 다음 스테이지로
*/
function advanceStage() {
    stage++; // stage 변수를 1 증가 (stage += 1 과 동일)

    stageMsg      = getStageCfg(stage).message;
    stageMsgTimer = 2200; // 2.2초 동안 메시지 표시

    initStage();

    // 다음 스테이지 속도 배율로 현재 공들의 속도를 갱신
    balls.forEach(b => {
        /*
          forEach: 배열의 각 요소에 대해 함수를 반복 실행
          b → 배열 안의 공 객체 하나
        */
        const cfg = getStageCfg(stage);
        const spd = BASE_BALL_SPEED * cfg.speedMult;

        // 현재 방향(부호)은 유지하면서 속력만 새로운 배율로 바꿈
        b.dx = b.dx >= 0 ?  spd * 0.7 : -spd * 0.7;
        b.dy = b.dy <= 0 ? -spd * 0.7 :  spd * 0.7;
    });
}


// ═══════════════════════════════════════════════════════════════════
//  10. localStorage — 최고 점수 저장
// ═══════════════════════════════════════════════════════════════════

function saveHighScore() {
    /*
      현재 점수가 기존 최고 점수보다 크면 업데이트
    */
    if (score > highScore) {
        highScore = score;
        /*
          localStorage.setItem('키', '값')
          → 브라우저에 영구 저장 (창을 닫아도 유지됨)
          String(highScore) → 숫자를 문자열로 변환 (저장은 항상 문자열)
        */
        localStorage.setItem('neonBreakerHighScore', String(highScore));
    }
}


// ═══════════════════════════════════════════════════════════════════
//  11. 이벤트 리스너 — 키보드 / 마우스 입력
// ═══════════════════════════════════════════════════════════════════

/*
  키 입력 상태를 저장하는 객체
  → 버튼이 눌린 동안 계속 이동하기 위해 상태를 boolean으로 기록
*/
const keys = { left: false, right: false };

/*
  addEventListener(이벤트명, 콜백함수)
  → 특정 이벤트가 발생하면 콜백함수를 실행
  "keydown" → 키가 눌리는 순간 발생
*/
document.addEventListener("keydown", (e) => {
    /*
      e → 이벤트 객체 (Event Object)
      e.key → 어떤 키가 눌렸는지 문자열로 알려줌
    */

    // 방향키 또는 A/D 키로 좌우 이동 상태 활성화
    if (e.key === "ArrowLeft"  || e.key.toLowerCase() === "a") keys.left  = true;
    if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") keys.right = true;

    // 스페이스바: 시작 화면에서 게임 시작
    if (e.key === " " && gameState === 'start')                          startGame();

    // 스페이스바: 게임 오버/승리 화면에서 재시작
    if (e.key === " " && (gameState === 'gameover' || gameState === 'won')) resetGame();

    // ESC: 게임 중에 누르면 일시정지, 일시정지 중에 누르면 재개
    if ((e.key === "Escape" || e.key === "Esc") && gameState === 'playing') {
        gameState = 'paused';
        const btnPause = document.getElementById("btn-pause");
        if (btnPause) btnPause.textContent = "▶ RESUME";
    }
    else if ((e.key === "Escape" || e.key === "Esc") && gameState === 'paused') {
        gameState = 'playing';
        const btnPause = document.getElementById("btn-pause");
        if (btnPause) btnPause.textContent = "⏸ PAUSE";
    }

    // F키: 추가 공 발사
    if ((e.key === "f" || e.key === "F") && gameState === 'playing') {
        spawnExtraBall();
    }
});

/*
  "keyup" → 키를 떼는 순간 발생
  → 키를 떼면 이동 상태 해제 (false)
*/
document.addEventListener("keyup", (e) => {
    if (e.key === "ArrowLeft"  || e.key.toLowerCase() === "a") keys.left  = false;
    if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") keys.right = false;
});

/*
  "mousemove" → 마우스가 움직일 때 발생
  게임 중일 때만 패들을 마우스에 맞춰 이동
*/
// [수정] 마우스 이동 보정: 화면이 CSS로 줄어들었을 때 패들이 마우스 위치를 정확히 따라가도록 비율(scaleX) 적용
canvas.addEventListener("mousemove", (e) => {
    if (gameState !== 'playing') return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width; // 실제 캔버스 크기(800)와 화면에 보이는 크기의 비율
    
    paddle.x = (e.clientX - rect.left) * scaleX - paddle.width / 2; 
    clampPaddle();
});
// [추가] 모바일 터치 이벤트: 손가락으로 패들을 움직일 수 있도록 추가
canvas.addEventListener("touchmove", (e) => {
    if (gameState !== 'playing') return;
    
    e.preventDefault(); // 터치 시 화면이 스크롤되는 현상 방지
    
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const touch = e.touches[0]; // 첫 번째 손가락의 위치
    
    paddle.x = (touch.clientX - rect.left) * scaleX - paddle.width / 2;
    clampPaddle();
}, { passive: false }); // preventDefault()를 사용하기 위해 passive를 false로 설정

// ── 모바일 터치 시 전체 화면 스크롤링 및 흔들림 방지
canvas.addEventListener("touchstart", (e) => {
    if (gameState === 'playing') {
        e.preventDefault();
    }
}, { passive: false });

canvas.addEventListener("touchend", (e) => {
    if (gameState === 'playing') {
        e.preventDefault();
    }
}, { passive: false });

// ── 모바일 가상 터치 제어 버튼 리스너 바인딩 함수
function bindMobileControls() {
    const btnPause = document.getElementById("btn-pause");
    const btnMulti = document.getElementById("btn-multi");

    if (btnPause) {
        const togglePause = (e) => {
            e.preventDefault();
            if (gameState === 'playing') {
                gameState = 'paused';
                btnPause.textContent = "▶ RESUME";
                btnPause.classList.add("active");
            } else if (gameState === 'paused') {
                gameState = 'playing';
                btnPause.textContent = "⏸ PAUSE";
                btnPause.classList.remove("active");
            }
        };
        btnPause.addEventListener("click", togglePause);
        btnPause.addEventListener("touchend", togglePause);
    }

    if (btnMulti) {
        const triggerMulti = (e) => {
            e.preventDefault();
            if (gameState === 'playing') {
                spawnExtraBall();
                if (navigator.vibrate) navigator.vibrate(20); // 햅틱 진동 피드백
            }
        };
        btnMulti.addEventListener("click", triggerMulti);
        btnMulti.addEventListener("touchend", triggerMulti);
    }
}

// readyState 상황에 맞추어 지연 또는 즉시 바인딩 수행
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindMobileControls);
} else {
    bindMobileControls();
}




// [수정] 캔버스 클릭 이벤트: 시작 화면에서도 클릭/터치로 시작할 수 있도록 변경
canvas.addEventListener("click", () => {
    if (gameState === 'start') startGame(); // 시작 화면에서 터치하면 시작
    if (gameState === 'gameover' || gameState === 'won') resetGame();
});


// ═══════════════════════════════════════════════════════════════════
//  12. 패들 관련 함수들
// ═══════════════════════════════════════════════════════════════════

/*
  clampPaddle: 패들이 캔버스 밖으로 나가지 않도록 위치를 제한
  "clamp" = 값을 특정 범위 안에 고정시킨다는 의미
*/
function clampPaddle() {
    if (paddle.x < 0) paddle.x = 0;                                      // 왼쪽 벽
    if (paddle.x + paddle.width > canvas.width) paddle.x = canvas.width - paddle.width; // 오른쪽 벽
}

/*
  updatePaddle: 매 프레임마다 패들 상태 업데이트
  dt → delta time (이전 프레임과 현재 프레임 사이의 시간, 밀리초)
*/
function updatePaddle(dt) {
    // 키가 눌려있는 동안 paddle.x를 speed만큼 증감
    if (keys.left)  paddle.x -= paddle.speed;
    if (keys.right) paddle.x += paddle.speed;
    clampPaddle();

    // 와이드 패들 타이머 감소
    if (paddle.widePaddleTimer > 0) {
        paddle.widePaddleTimer -= dt; // dt만큼 시간이 흘렀으므로 남은 시간 감소

        if (paddle.widePaddleTimer <= 0) {
            // 효과 종료: 패들 너비를 원래대로 복구
            paddle.widePaddleTimer = 0;
            paddle.width = ORIGINAL_PADDLE_W;
            clampPaddle();
        }
    }
}


// ═══════════════════════════════════════════════════════════════════
//  13. 다중 공 — 추가 공 생성
// ═══════════════════════════════════════════════════════════════════

function spawnExtraBall() {
    const cfg = getStageCfg(stage);
    const spd = BASE_BALL_SPEED * cfg.speedMult; // 현재 스테이지 속력

    // 지금 날아다니는 공 중 하나를 기준점으로 삼음
    const ref = balls.find(b => b.active && !b.delay);
    /*
      Array.find(콜백함수) → 조건에 맞는 첫 번째 요소를 반환 (없으면 undefined)
    */

    if (ref) {
        // 기준 공의 위치에서 살짝 다른 각도로 새 공 추가
        balls.push(makeBall({
            x:  ref.x,
            y:  ref.y,
            // Math.random() → 0 이상 1 미만의 난수
            dx:  spd * (Math.random() > 0.5 ? 0.8 : -0.8),
            dy: -spd * 0.6,
            delay: false // 대기 없이 바로 발사
        }));
    } else {
        // 날아다니는 공이 없으면 패들 위에서 새로 시작
        balls.push(makeBall({ delay: true, delayStart: Date.now() }));
    }
}


// ═══════════════════════════════════════════════════════════════════
//  14. 공 1개의 물리(Physics) 업데이트
// ═══════════════════════════════════════════════════════════════════

function updateSingleBall(ball) {
    if (!ball.active) return; // 비활성 공은 처리하지 않음

    // ─── 1초 대기 중일 때: 공이 패들 위에 붙어있음 ───
    if (ball.delay) {
        // 패들 중앙에 공 위치를 맞춤 (패들이 움직여도 따라다님)
        ball.x = paddle.x + paddle.width / 2;
        ball.y = paddle.y - ball.radius;

        // Date.now(): 현재 시각 (1970년 1월 1일부터 경과한 밀리초)
        if (Date.now() - ball.delayStart > 1000) { // 1000ms = 1초가 지나면
            ball.delay = false;
            const cfg = getStageCfg(stage);
            const spd = BASE_BALL_SPEED * cfg.speedMult;
            // 대각선 위로 발사 (dx양수=오른쪽, dy음수=위쪽)
            ball.dx =  spd * 0.7;
            ball.dy = -spd * 0.7;
        }
        return;
    }

    // ─── 공 이동: 속도(dx, dy)만큼 위치(x, y)를 변경 ───
    ball.x += ball.dx;
    ball.y += ball.dy;

    // ─── 벽 충돌 처리 ────────────────────────────────────
    // 왼쪽 벽
    if (ball.x - ball.radius < 0) {
        ball.x  = ball.radius;        // 벽 안으로 파고들지 않게 위치 보정
        ball.dx = Math.abs(ball.dx);  // x속도를 반드시 양수(오른쪽)로 만들어 튕겨내기
        playWallBounce();
    // 오른쪽 벽
    } else if (ball.x + ball.radius > canvas.width) {
        ball.x  = canvas.width - ball.radius;
        ball.dx = -Math.abs(ball.dx); // x속도를 반드시 음수(왼쪽)로
        playWallBounce();
    }

    // 상단 벽
    if (ball.y - ball.radius < 0) {
        ball.y  = ball.radius;
        ball.dy = Math.abs(ball.dy);  // y속도를 반드시 양수(아래)로
        playWallBounce();
    }

    // ─── 벽돌 충돌 감지 — 최소 겹침 방식 ────────────────
    /*
      AABB(Axis-Aligned Bounding Box) 충돌 감지:
      원과 사각형이 겹쳤는지 판정하는 방법

      각 축(X, Y)별로 겹치는 깊이(overlap)를 계산한 뒤,
      가장 깊이가 얕은(작은) 축 방향으로만 튕겨내면
      여러 벽돌이 붙어 있을 때도 자연스럽게 처리됨
    */
    let hitBrick = null;   // 충돌한 벽돌 (없으면 null)
    let minOvlp  = Infinity; // 지금까지 찾은 가장 작은 겹침 깊이
    let hitAxis  = null;   // 충돌 축 ('x' 또는 'y')

    for (let r = 0; r < bricks.length; r++) {
        for (let c = 0; c < bricks[r].length; c++) {
            const br = bricks[r][c];
            if (br.status !== 1) continue; // 이미 파괴된 벽돌은 건너뜀

            // 각 방향으로 겹치는 깊이 계산
            const oL = ball.x + ball.radius - br.x;                   // 왼쪽 겹침
            const oR = (br.x + br.width) - (ball.x - ball.radius);    // 오른쪽 겹침
            const oT = ball.y + ball.radius - br.y;                   // 위쪽 겹침
            const oB = (br.y + br.height) - (ball.y - ball.radius);   // 아래쪽 겹침

            // 4방향 모두 겹쳐야 실제로 충돌한 것
            if (oL > 0 && oR > 0 && oT > 0 && oB > 0) {
                const ox = Math.min(oL, oR); // x축 최소 겹침
                const oy = Math.min(oT, oB); // y축 최소 겹침
                const ov = Math.min(ox, oy); // 전체 최소 겹침

                // 지금까지 찾은 것보다 더 얕은 겹침이면 교체
                if (ov < minOvlp) {
                    minOvlp  = ov;
                    hitBrick = br;
                    hitAxis  = ox < oy ? 'x' : 'y'; // 더 얕은 축 방향으로 튕겨냄
                }
            }
        }
    }

    // 충돌한 벽돌이 있을 때 처리
    if (hitBrick) {
        hitBrick.status = 0;    // 벽돌을 파괴 상태로
        score += 10 * stage;    // 점수 추가 (스테이지가 높을수록 더 많이)
        playBeep(550 + Math.random() * 250, 0.07, 0.18, "square");

        // 파워아이템 드롭 확률 체크 (기존 20%)
        if (Math.random() < POWERUP_CHANCE) {
            powerups.push({ // push → 배열 끝에 항목 추가
                x:    hitBrick.x + hitBrick.width / 2, // 벽돌 중앙에서 낙하
                y:    hitBrick.y + hitBrick.height,
                dy:   POWERUP_SPEED,
                type: 'wide',
                active: true
            });
        }

        // 특수 열쇠 아이템 드롭 확률 체크 (3%)
        if (Math.random() < 0.03) {
            const KEY_COLORS = ["red", "orange", "yellow", "green", "blue"];
            const keyColor = KEY_COLORS[hitBrick.colorIdx % 5];
            powerups.push({
                x:      hitBrick.x + hitBrick.width / 2,
                y:      hitBrick.y + hitBrick.height,
                dy:     POWERUP_SPEED * 0.9, // 열쇠는 약간 더 천천히 떨어지게 해서 시선이 가게 함
                type:   'key',
                keyColor: keyColor, // 'red', 'orange', ...
                fill:   hitBrick.fill,
                border: hitBrick.border,
                active: true
            });
        }


        // 충돌 축에 따라 속도 반전 + 위치 보정
        if (hitAxis === 'x') {
            ball.dx = -ball.dx; // x속도 반전 (좌우로 튕김)
            // 공을 벽돌 바깥으로 밀어내 다음 프레임에 다시 충돌하지 않도록
            ball.x = ball.dx > 0
                ? hitBrick.x + hitBrick.width + ball.radius
                : hitBrick.x - ball.radius;
        } else {
            ball.dy = -ball.dy; // y속도 반전 (상하로 튕김)
            ball.y = ball.dy > 0
                ? hitBrick.y + hitBrick.height + ball.radius
                : hitBrick.y - ball.radius;
        }

        // 남은 벽돌 수 확인 → 0이면 스테이지 클리어
        const remaining = bricks.flat().filter(b => b.status === 1).length;
        /*
          Array.flat()   → 2차원 배열을 1차원으로 평탄화
          Array.filter() → 조건에 맞는 요소만 걸러낸 새 배열 반환
          .length        → 배열의 원소 개수
        */

        if (remaining === 0) {
            saveHighScore();
            if (stage < 3) {
                advanceStage(); // 다음 스테이지로
            } else {
                gameState = 'won'; // 3스테이지까지 클리어 → 승리
            }
        }
        return; // 한 프레임에 하나의 벽돌만 처리
    }

    // ─── 패들 충돌 ───────────────────────────────────────
    if (
        ball.dy > 0 &&                                            // 공이 아래로 내려갈 때만
        ball.y + ball.radius > paddle.y &&                        // 공 아랫면이 패들 윗면보다 아래
        ball.y - ball.radius < paddle.y + paddle.height &&        // 공 윗면이 패들 아랫면보다 위
        ball.x + ball.radius > paddle.x &&                        // 공 오른면이 패들 왼면보다 오른쪽
        ball.x - ball.radius < paddle.x + paddle.width            // 공 왼면이 패들 오른면보다 왼쪽
    ) {
        /*
          패들 어느 위치에 맞았는지에 따라 반사 각도를 다르게 계산
          hit: -1(완전 왼쪽) ~ 0(정중앙) ~ +1(완전 오른쪽)
        */
        const hit  = (ball.x - (paddle.x + paddle.width / 2)) / (paddle.width / 2);
        const ang  = hit * (65 * Math.PI / 180); // 최대 65도 각도로 변환 (라디안)
        /*
          Math.PI = 원주율(약 3.14159...)
          각도(도) × Math.PI / 180 → 라디안 단위로 변환
          (삼각함수는 라디안을 사용)
        */

        const spd  = Math.hypot(ball.dx, ball.dy); // 현재 속력 = √(dx²+dy²)
        ball.dx    = spd * Math.sin(ang);           // sin(각도) × 속력 → 새 x속도
        ball.dy    = -spd * Math.cos(ang);          // cos(각도) × 속력 → 새 y속도 (항상 위로)
        ball.y     = paddle.y - ball.radius;         // 위치 보정 (겹침 방지)
        playPaddleHit();
    }

    // ─── 하단 낙사 ───────────────────────────────────────
    if (ball.y - ball.radius > canvas.height) {
        ball.active = false; // 이 공을 비활성화
    }
}


// ═══════════════════════════════════════════════════════════════════
//  15. 전체 공 배열 업데이트
// ═══════════════════════════════════════════════════════════════════

function updateBalls() {
    // 배열의 각 공에 대해 updateSingleBall 함수 실행
    balls.forEach(updateSingleBall);

    // 활성화된 공이 하나라도 있는지 확인
    const anyActive = balls.some(b => b.active);
    /*
      Array.some(콜백) → 하나라도 조건을 만족하면 true 반환
    */

    if (!anyActive) {
        // 모든 공이 낙사 → 생명 감소
        lives--;
        playLifeLost();

        if (lives > 0) {
            // 생명이 남아있으면 공을 패들 위에 새로 배치
            balls = [ makeBall() ];
        } else {
            // 생명이 0이 되면 게임 오버
            saveHighScore();
            gameState = 'gameover';
        }
    } else {
        // 다중 공 모드에서 낙사한 공만 제거, 살아있는 공은 유지
        if (balls.length > 1) {
            balls = balls.filter(b => b.active);
            // Array.filter() → 조건(active=true)을 만족하는 요소만 남긴 새 배열
        }
    }
}


// ═══════════════════════════════════════════════════════════════════
//  16. 파워아이템 업데이트
// ═══════════════════════════════════════════════════════════════════

function updatePowerups() {
    powerups.forEach(p => {
        if (!p.active) return;
        p.y += p.dy; // 아래로 떨어지기

        // 패들과 충돌 여부 확인 (단순 사각형 겹침)
        if (
            p.y + 10 > paddle.y &&
            p.y      < paddle.y + paddle.height &&
            p.x + 12 > paddle.x &&
            p.x - 12 < paddle.x + paddle.width
        ) {
            p.active = false; // 아이템 제거

            if (p.type === 'wide') {
                // 패들을 2배로 확장하고 타이머 시작
                paddle.width           = PADDLE_WIDE_W;
                paddle.widePaddleTimer = WIDE_DURATION;
                // 패들이 화면 밖으로 나가지 않도록 보정
                if (paddle.x + paddle.width > canvas.width) {
                    paddle.x = canvas.width - paddle.width;
                }
                playPowerUp();
            } else if (p.type === 'key') {
                // 해당 색상의 키 획득
                keysCollected[p.keyColor]++;
                updateKeyStatusBar(); // UI 상태 업데이트

                // 열쇠 획득 시 웅장하고 청아한 아르페지오 효과음
                playBeep(660, 0.08, 0.22, "sine");
                setTimeout(() => playBeep(880, 0.08, 0.20, "sine"), 60);
                setTimeout(() => playBeep(1100, 0.12, 0.18, "sine"), 120);

                // 5색의 키를 모두 모았는지 체크
                checkNeonBreak();
            }
        }

        // 화면 아래로 나가면 비활성화
        if (p.y > canvas.height + 20) p.active = false;
    });

    // 비활성 아이템은 배열에서 제거
    powerups = powerups.filter(p => p.active);
}


// ═══════════════════════════════════════════════════════════════════
//  17. 유틸리티 함수들
// ═══════════════════════════════════════════════════════════════════

/*
  brighten: HEX 색상을 pct% 만큼 밝게 만드는 함수
  hex → "#E05A4E" 형태의 색상 문자열
  pct → 밝기 증가율 (30이면 30% 더 밝게)
*/
function brighten(hex, pct) {
    // hex.slice(1,3) → "#RRGGBB" 문자열에서 RR 부분(2자리) 추출
    // parseInt(..., 16) → 16진수 문자열을 10진수 정수로 변환
    const r = Math.min(255, (parseInt(hex.slice(1,3), 16) * (100+pct) / 100) | 0);
    const g = Math.min(255, (parseInt(hex.slice(3,5), 16) * (100+pct) / 100) | 0);
    const b = Math.min(255, (parseInt(hex.slice(5,7), 16) * (100+pct) / 100) | 0);
    // | 0 → 비트 OR 연산으로 소수점을 버리는 빠른 정수 변환 방법
    // .toString(16) → 10진수를 16진수 문자열로 변환
    // .padStart(2,'0') → 한 자리면 앞에 '0'을 붙여 두 자리로 맞춤 (예: 'f' → '0f')
    return `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}`;
}

/*
  roundRect: 모서리가 둥근 사각형 경로를 ctx에 그리는 함수
  x, y → 좌측상단 좌표
  w, h → 가로, 세로 크기
  r    → 모서리 반지름
*/
function roundRect(x, y, w, h, r) {
    ctx.beginPath(); // 새 경로 시작
    ctx.moveTo(x + r, y); // 시작점 (상단 왼쪽 모서리에서 r만큼 오른쪽)
    // lineTo → 직선으로 이동, quadraticCurveTo → 곡선으로 이동 (제어점, 끝점)
    ctx.lineTo(x + w - r, y);          ctx.quadraticCurveTo(x+w, y, x+w, y+r);
    ctx.lineTo(x + w, y + h - r);      ctx.quadraticCurveTo(x+w, y+h, x+w-r, y+h);
    ctx.lineTo(x + r, y + h);          ctx.quadraticCurveTo(x, y+h, x, y+h-r);
    ctx.lineTo(x, y + r);              ctx.quadraticCurveTo(x, y, x+r, y);
    ctx.closePath(); // 경로를 닫아 완성된 도형으로 만듦
}


// ═══════════════════════════════════════════════════════════════════
//  18. 렌더링(그리기) 함수들
// ═══════════════════════════════════════════════════════════════════

/*
  drawGrid: 배경에 격자 무늬를 그리는 함수
  매우 연한 선들로 공간감과 레트로 느낌을 연출
*/
function drawGrid() {
    // 보라빛이 살짝 도는 격자 — 레트로 사이버펑크 분위기 연출
    ctx.strokeStyle = "rgba(160, 80, 255, 0.045)";
    ctx.lineWidth   = 1;

    // 가로 40px 간격으로 세로선
    for (let x = 0; x < canvas.width; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
    }
    // 세로 40px 간격으로 가로선
    for (let y = 0; y < canvas.height; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
    }

    // 하단 바닥선: 분홍색 네온 라인으로 경계감 강조
    ctx.strokeStyle = "rgba(255, 63, 164, 0.12)";
    ctx.lineWidth   = 1;
    ctx.beginPath();
    ctx.moveTo(0, canvas.height - 1);
    ctx.lineTo(canvas.width, canvas.height - 1);
    ctx.stroke();
}

/*
  drawPaddle: 패들을 그리는 함수
  ─ 기본: 네온 오렌지, 중앙 밝은 빛나는 효과
  ─ 와이드: 초록색 (파워아이템 효과 중)
*/
function drawPaddle() {
    ctx.save();

    const isWide = paddle.widePaddleTimer > 0;

    if (isWide) {
        // 와이드 모드: 초록 네온 발광
        ctx.shadowBlur  = 26;
        ctx.shadowColor = "rgba(74, 222, 128, 0.85)";
    } else {
        // 기본 모드: 네온 오렌지 발광 (2겹 그림자로 강한 빛 표현)
        ctx.shadowBlur  = 20;
        ctx.shadowColor = "rgba(255, 107, 0, 0.9)";
    }

    /*
      중앙 빛나는 효과:
      createLinearGradient를 가로 방향으로 만들고
      양 끝은 어두운 오렌지, 가운데는 밝은 노랑-오렌지
      → 중앙에서 빛이 나오는 것처럼 보임
    */
    const grad = ctx.createLinearGradient(paddle.x, 0, paddle.x + paddle.width, 0);
    if (isWide) {
        grad.addColorStop(0,    "#16a34a"); // 초록 왼쪽
        grad.addColorStop(0.5,  "#86efac"); // 밝은 연두 중앙
        grad.addColorStop(1,    "#16a34a"); // 초록 오른쪽
    } else {
        grad.addColorStop(0,    "#cc3d00"); // 어두운 오렌지 왼쪽
        grad.addColorStop(0.35, "#ff6b00"); // 네온 오렌지
        grad.addColorStop(0.5,  "#ffb347"); // 밝은 황-오렌지 중앙 (하이라이트)
        grad.addColorStop(0.65, "#ff6b00"); // 네온 오렌지
        grad.addColorStop(1,    "#cc3d00"); // 어두운 오렌지 오른쪽
    }
    ctx.fillStyle = grad;

    roundRect(paddle.x, paddle.y, paddle.width, paddle.height, 4);
    ctx.fill();

    // 패들 상단에 얇은 밝은 선 → 입체감 강조
    if (!isWide) {
        ctx.shadowBlur  = 0;
        ctx.strokeStyle = "rgba(255, 200, 100, 0.6)";
        ctx.lineWidth   = 1;
        ctx.beginPath();
        ctx.moveTo(paddle.x + 6, paddle.y + 1);
        ctx.lineTo(paddle.x + paddle.width - 6, paddle.y + 1);
        ctx.stroke();
    }

    // 와이드 남은 시간 게이지 바
    if (isWide) {
        const ratio = paddle.widePaddleTimer / WIDE_DURATION;
        ctx.fillStyle  = "rgba(74,222,128,0.5)";
        ctx.shadowBlur = 0;
        ctx.fillRect(paddle.x, paddle.y - 5, paddle.width * ratio, 3);
    }

    ctx.restore();
}

/*
  drawBalls: balls 배열의 모든 공을 그리는 함수
  ─ 사이버펑크 파란색 공: 밝은 하늘색 중심 → 짙은 파랑 가장자리
  ─ 테두리선과 발광 효과 추가
*/
function drawBalls() {
    balls.forEach(ball => {
        if (!ball.active) return;

        ctx.save();

        /*
          공의 발광 효과:
          shadowBlur=18 이면 빛이 넓게 퍼짐
          shadowColor = 사이버펑크 밝은 파란색
        */
        ctx.shadowBlur  = 18;
        ctx.shadowColor = "rgba(0, 207, 255, 0.85)";

        /*
          원형 그라데이션으로 3D 구체 + 사이버펑크 파란색 표현
          왼쪽 위 하이라이트(밝은 하늘색) → 전체 파란색 → 가장자리 짙은 파랑
        */
        const grad = ctx.createRadialGradient(
            ball.x - ball.radius * 0.4, ball.y - ball.radius * 0.4, 0.5,
            ball.x, ball.y, ball.radius
        );
        grad.addColorStop(0,    "#c0f0ff"); // 하이라이트: 밝은 하늘색
        grad.addColorStop(0.35, "#00cfff"); // 사이버펑크 밝은 파랑
        grad.addColorStop(0.75, "#0060cc"); // 짙은 파랑
        grad.addColorStop(1,    "#001a66"); // 가장자리: 매우 짙은 남색
        ctx.fillStyle = grad;

        ctx.beginPath();
        ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
        ctx.fill();

        // 테두리선: 밝은 하늘색으로 공의 경계를 강조
        ctx.shadowBlur  = 0;
        ctx.strokeStyle = "rgba(100, 220, 255, 0.75)";
        ctx.lineWidth   = 1.5;
        ctx.stroke();

        ctx.restore();
    });
}

/*
  drawBricks: 모든 벽돌을 그리는 함수
*/
function drawBricks() {
    bricks.forEach(row => row.forEach(br => {
        if (br.status !== 1) return; // 파괴된 벽돌은 그리지 않음

        ctx.save();
        ctx.shadowBlur  = 8;
        ctx.shadowColor = br.fill; // 벽돌 색으로 발광

        // 그라데이션으로 입체감 표현
        const grad = ctx.createLinearGradient(br.x, br.y, br.x + br.width, br.y + br.height);
        grad.addColorStop(0, br.fill);
        grad.addColorStop(1, brighten(br.fill, 30)); // 오른쪽 하단은 30% 더 밝게
        ctx.fillStyle = grad;

        roundRect(br.x, br.y, br.width, br.height, 4);
        ctx.fill();

        // 테두리선 그리기
        ctx.shadowBlur  = 0;
        ctx.strokeStyle = br.border;
        ctx.lineWidth   = 1;
        ctx.stroke(); // strokeStyle 색으로 선 그리기
        ctx.restore();
    }));
}

/*
  drawPowerups: 파워아이템을 육각형 모양으로 그리는 함수
*/
function drawPowerups() {
    powerups.forEach(p => {
        if (!p.active) return;

        ctx.save();

        if (p.type === 'key') {
            // 키 코어 아이템: 오각형 보석 스타일로 렌더링
            ctx.shadowBlur  = 16;
            ctx.shadowColor = p.fill; // 해당 키 고유 색상 발광
            ctx.fillStyle   = p.fill;
            ctx.strokeStyle = p.border;
            ctx.lineWidth   = 1.5;

            ctx.beginPath();
            for (let i = 0; i < 5; i++) {
                // 5개의 점을 연결해 정오각형 생성
                const angle = (Math.PI * 2 / 5) * i - Math.PI / 2;
                const px = p.x + 13 * Math.cos(angle);
                const py = p.y + 13 * Math.sin(angle);
                i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // 중앙에 'K' 이니셜 표기
            ctx.shadowBlur   = 0;
            ctx.fillStyle    = "#07051a"; // 바탕 남색과 대조되도록
            ctx.font         = "900 11px 'Orbitron', sans-serif";
            ctx.textAlign    = "center";
            ctx.textBaseline = "middle";
            ctx.fillText("K", p.x, p.y);
            ctx.restore();
            return;
        }

        ctx.shadowBlur  = 12;
        ctx.shadowColor = "rgba(74,222,128,0.8)";
        ctx.fillStyle   = "#4ade80";

        // 육각형: 6개의 꼭짓점을 계산해서 연결
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
            /*
              각도 = (2π/6 × i) - π/6 → 6등분한 각도를 차례로 계산
              x = 중심x + 반지름 × cos(각도)
              y = 중심y + 반지름 × sin(각도)
            */
            const angle = (Math.PI / 3) * i - Math.PI / 6;
            const px = p.x + 12 * Math.cos(angle);
            const py = p.y + 12 * Math.sin(angle);
            i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();

        // 육각형 위에 'W' 글자
        ctx.shadowBlur   = 0;
        ctx.fillStyle    = "#052e16";
        ctx.font         = "bold 11px 'Orbitron', sans-serif";
        ctx.textAlign    = "center";
        ctx.textBaseline = "middle"; // 텍스트의 수직 기준점: 중간
        ctx.fillText("W", p.x, p.y);
        ctx.restore();
    });
}

// 5색의 키가 모두 최소 1개씩 수집되었는지 검사하는 함수
function checkNeonBreak() {
    if (
        keysCollected.red >= 1 &&
        keysCollected.orange >= 1 &&
        keysCollected.yellow >= 1 &&
        keysCollected.green >= 1 &&
        keysCollected.blue >= 1
    ) {
        startNeonBreak();
    }
}


/*
  drawUI: 점수, 생명, 스테이지, 최고점수 등 정보 표시
*/
function drawUI() {
    ctx.save();

    // ── 점수 (좌측 상단) — 보라 네온 글로우
    ctx.textAlign   = "left";
    ctx.font        = '700 17px "Orbitron", sans-serif';
    ctx.fillStyle   = "#e0b4ff";
    ctx.shadowBlur  = 10;
    ctx.shadowColor = "rgba(185, 79, 255, 0.7)";
    ctx.fillText("SCORE", 10, 20);

    ctx.font        = '700 20px "Orbitron", sans-serif';
    ctx.fillStyle   = "#ffffff";
    ctx.shadowBlur  = 12;
    ctx.shadowColor = "rgba(185, 79, 255, 0.8)";
    ctx.fillText(score, 10, 40);

    // ── 생명 (우측 상단) — 분홍 네온 글로우
    ctx.textAlign   = "right";
    ctx.font        = '700 17px "Orbitron", sans-serif';
    ctx.fillStyle   = "#ffb4d4";
    ctx.shadowBlur  = 10;
    ctx.shadowColor = "rgba(255, 63, 164, 0.7)";
    ctx.fillText("LIVES", canvas.width - 10, 20);

    ctx.font        = '700 20px "Orbitron", sans-serif';
    ctx.fillStyle   = "#ffffff";
    ctx.shadowBlur  = 12;
    ctx.shadowColor = "rgba(255, 63, 164, 0.8)";
    ctx.fillText(lives, canvas.width - 10, 40);

    // ── 스테이지 (가운데 상단) — 사이버 파랑
    ctx.textAlign   = "center";
    ctx.font        = '700 13px "Orbitron", sans-serif';
    ctx.fillStyle   = "#80d4ff";
    ctx.shadowBlur  = 8;
    ctx.shadowColor = "rgba(0, 207, 255, 0.6)";
    ctx.fillText("STAGE  " + stage, canvas.width / 2, 22);

    // ── 최고 점수 (우측 하단) — 황금색 네온
    ctx.textAlign   = "right";
    ctx.font        = '600 12px "Orbitron", sans-serif';
    ctx.fillStyle   = "#ffd060";
    ctx.shadowBlur  = 8;
    ctx.shadowColor = "rgba(251, 191, 36, 0.6)";
    ctx.fillText("BEST: " + highScore, canvas.width - 10, canvas.height - 10);

    // ── F키 안내 (좌측 하단) — 희미한 보라
    ctx.textAlign  = "left";
    ctx.font       = '500 11px "Rajdhani", sans-serif';
    ctx.fillStyle  = "rgba(200, 150, 255, 0.4)";
    ctx.shadowBlur = 0;
    ctx.fillText("[F] MULTI BALL", 10, canvas.height - 10);

    ctx.restore();
}

/*
  drawStageMessage: 스테이지 전환 시 나타나는 알림 메시지
  시간이 지나면 서서히 투명해지는 페이드아웃 효과
*/
function drawStageMessage() {
    if (!stageMsg || stageMsgTimer <= 0) return;

    // 남은 시간이 적을수록 투명해짐 (0~1 사이)
    const alpha = Math.min(1, stageMsgTimer / 600);

    ctx.save();
    ctx.globalAlpha = alpha; // 전체 불투명도 설정 (1=완전불투명, 0=완전투명)
    ctx.fillStyle   = "rgba(11,12,16,0.7)";
    ctx.fillRect(0, canvas.height/2 - 50, canvas.width, 100);

    ctx.fillStyle   = "#fbbf24";
    ctx.font        = "bold 28px 'Orbitron', sans-serif";
    ctx.textAlign   = "center";
    ctx.shadowBlur  = 16;
    ctx.shadowColor = "rgba(251,191,36,0.6)";
    ctx.fillText(stageMsg, canvas.width/2, canvas.height/2 + 10);
    ctx.restore();
}


// ═══════════════════════════════════════════════════════════════════
//  19. 화면별 오버레이 그리기
// ═══════════════════════════════════════════════════════════════════

/*
  drawStartScreen: 게임 시작 전 타이틀 화면
  Date.now()를 활용한 사인(sin) 함수로 "PRESS SPACE" 텍스트를 점멸시킴
*/
function drawStartScreen() {
    ctx.save();
    // 반투명 어두운 보라 오버레이
    ctx.fillStyle = "rgba(7, 5, 26, 0.88)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.textAlign = "center";

    // ── 타이틀: 보라→분홍 네온 그라데이션 텍스트
    // 2겹 그림자로 강한 발광 효과
    ctx.font        = "bold 54px 'Orbitron', sans-serif";
    ctx.shadowBlur  = 30;
    ctx.shadowColor = "rgba(185, 79, 255, 0.8)";
    ctx.fillStyle   = "#b94fff";
    ctx.fillText("NEON BREAKER", canvas.width/2, canvas.height/2 - 82);
    // 두 번 그려서 발광을 강하게
    ctx.shadowColor = "rgba(255, 63, 164, 0.5)";
    ctx.shadowBlur  = 50;
    ctx.fillText("NEON BREAKER", canvas.width/2, canvas.height/2 - 82);

    // ── 설명 텍스트
    ctx.shadowBlur  = 0;
    ctx.font        = "16px 'Rajdhani', sans-serif";
    ctx.fillStyle   = "#a78bd4";
    const lines = [
        "◀ ▶ 또는 마우스로 패들 조작   ·   ESC 일시정지",
        "F 키 — 추가 공 발사   ·   💚 파워아이템 — 패들 2배 확장",
        "3 스테이지 클리어 시 최종 승리!"
    ];
    lines.forEach((ln, i) => ctx.fillText(ln, canvas.width/2, canvas.height/2 - 18 + i * 24));

    // ── 최고 점수 — 황금 네온
    ctx.font        = "bold 18px 'Orbitron', sans-serif";
    ctx.fillStyle   = "#ffd060";
    ctx.shadowBlur  = 10;
    ctx.shadowColor = "rgba(251,191,36,0.5)";
    ctx.fillText("BEST: " + highScore, canvas.width/2, canvas.height/2 + 64);

    /*
      점멸 효과: Math.sin으로 부드럽게 깜빡이는 "PRESS SPACE" 텍스트
      분홍→보라 계열로 주제에 맞게 색상 변경
    */
    const alpha = 0.45 + 0.55 * Math.sin(Date.now() / 400);
    ctx.globalAlpha = alpha;
    ctx.font        = "bold 21px 'Orbitron', sans-serif";
    ctx.shadowBlur  = 18;
    ctx.shadowColor = "rgba(255, 63, 164, 0.8)";
    ctx.fillStyle   = "#ff3fa4";
    ctx.fillText("PRESS SPACE TO START", canvas.width/2, canvas.height/2 + 112);
    ctx.restore();
}

/*
  drawEndScreen: 게임 오버 또는 승리 화면
*/
function drawEndScreen() {
    const isOver = gameState === 'gameover';

    ctx.save();
    ctx.fillStyle = "rgba(7, 5, 26, 0.90)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = "center";

    // ── 메인 타이틀 (게임오버 / 승리)
    ctx.font       = "bold 50px 'Orbitron', sans-serif";
    ctx.shadowBlur = 28;
    if (isOver) {
        // 게임오버: 분홍-빨강 네온
        ctx.fillStyle   = "#ff2d6e";
        ctx.shadowColor = "rgba(255, 45, 110, 0.8)";
        ctx.fillText("GAME OVER", canvas.width/2, canvas.height/2 - 60);
    } else {
        // 승리: 보라 네온
        ctx.fillStyle   = "#b94fff";
        ctx.shadowColor = "rgba(185, 79, 255, 0.9)";
        ctx.fillText("YOU WIN!", canvas.width/2, canvas.height/2 - 60);
    }

    // ── 최종 점수 — Orbitron 폰트 + 보라 네온
    ctx.shadowBlur  = 12;
    ctx.shadowColor = "rgba(185, 79, 255, 0.6)";
    ctx.font        = "bold 26px 'Orbitron', sans-serif";
    ctx.fillStyle   = "#e0b4ff";
    ctx.fillText("SCORE: " + score, canvas.width/2, canvas.height/2);

    // ── 최고 점수 경신
    const isNew = score > 0 && score >= highScore;
    if (isNew) {
        ctx.font        = "bold 19px 'Orbitron', sans-serif";
        ctx.fillStyle   = "#ffd060";
        ctx.shadowBlur  = 14;
        ctx.shadowColor = "rgba(251,191,36,0.7)";
        ctx.fillText("🏆 NEW HIGH SCORE!", canvas.width/2, canvas.height/2 + 38);
    }

    // ── 최고 기록 표시
    ctx.font        = "600 15px 'Orbitron', sans-serif";
    ctx.fillStyle   = "#ffd060";
    ctx.shadowBlur  = 8;
    ctx.shadowColor = "rgba(251,191,36,0.5)";
    ctx.fillText("BEST: " + highScore, canvas.width/2, canvas.height/2 + (isNew ? 66 : 42));

    // ── 재시작 안내 — 분홍 점멸
    const alpha = 0.5 + 0.5 * Math.sin(Date.now() / 500);
    ctx.globalAlpha = alpha;
    ctx.font        = "600 16px 'Rajdhani', sans-serif";
    ctx.fillStyle   = "#ff3fa4";
    ctx.shadowBlur  = 10;
    ctx.shadowColor = "rgba(255,63,164,0.7)";
    ctx.fillText("PRESS SPACE TO RESTART", canvas.width/2, canvas.height/2 + (isNew ? 102 : 78));
    ctx.restore();
}

/*
  drawPauseScreen: ESC 키로 일시정지했을 때 화면
*/
function drawPauseScreen() {
    ctx.save();
    ctx.fillStyle = "rgba(7, 5, 26, 0.80)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.textAlign = "center";

    // PAUSED 텍스트 — 보라 네온 발광
    ctx.font        = "bold 36px 'Orbitron', sans-serif";
    ctx.shadowBlur  = 22;
    ctx.shadowColor = "rgba(185, 79, 255, 0.9)";
    ctx.fillStyle   = "#b94fff";
    ctx.fillText("PAUSED", canvas.width/2, canvas.height/2 - 20);

    // 안내 텍스트 — 분홍 점멸
    const alpha = 0.5 + 0.5 * Math.sin(Date.now() / 600);
    ctx.globalAlpha = alpha;
    ctx.shadowBlur  = 10;
    ctx.shadowColor = "rgba(255, 63, 164, 0.6)";
    ctx.fillStyle   = "#ff3fa4";
    ctx.font        = "700 18px 'Rajdhani', sans-serif";
    ctx.fillText("PRESS ESC TO RESUME", canvas.width/2, canvas.height/2 + 22);
    ctx.restore();
}


// ═══════════════════════════════════════════════════════════════════
//  20. 메인 게임 루프 (Game Loop)
// ═══════════════════════════════════════════════════════════════════

/*
  게임 루프: 1초에 약 60번 gameLoop 함수를 호출해 화면을 갱신하는 핵심 구조

  requestAnimationFrame(함수)
  → 브라우저에게 "다음 화면 갱신 타이밍에 이 함수를 실행해 달라"고 요청
  → 초당 60번(60fps) 자동으로 호출됨
  → setInterval보다 배터리 효율이 좋고 탭이 비활성이면 자동으로 멈춤

  ts (timestamp): requestAnimationFrame이 전달하는 현재 시각(밀리초)
  dt (delta time): 이전 프레임과 현재 프레임 사이의 경과 시간
  → 컴퓨터 성능에 상관없이 일정한 속도로 게임을 움직이게 할 때 활용
*/
let lastTime = 0;

function gameLoop(ts = 0) {
    const dt  = ts - lastTime; // 프레임 간 경과 시간 (밀리초)
    lastTime  = ts;

    // 매 프레임마다 캔버스 전체를 지우고 다시 그림 → 애니메이션
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 1. 배경 격자 그리기
    drawGrid();

    // 2. 게임 중일 때만 물리 연산 실행
    if (gameState === 'playing') {
        if (neonBreakActive) {
            // NEON BREAK 연출 중에는 타이머만 깎고 물리 이동은 일시 정지
            neonBreakTimer -= dt;
            if (neonBreakTimer <= 0) {
                neonBreakActive = false;

                // 화면상의 모든 살아있는 블록 격파
                let destroyedCount = 0;
                bricks.forEach(row => row.forEach(br => {
                    if (br.status === 1) {
                        br.status = 0;
                        destroyedCount++;
                    }
                }));
                // 보너스 점수
                score += destroyedCount * 10 * stage;
                saveHighScore();

                // 다음 스테이지로 강제 전환
                advanceStage();
            }
        } else {
            updatePaddle(dt);
            updateBalls();
            updatePowerups();

            // 스테이지 메시지 타이머 감소
            if (stageMsgTimer > 0) stageMsgTimer -= dt;
        }
    }

    // 3. 게임 오브젝트 그리기 (모든 상태에서 배경처럼 보임)
    drawBricks();
    drawPowerups();
    drawPaddle();
    drawBalls();
    drawUI();

    // 4. NEON BREAK 시각 효과 덮어그리기
    if (gameState === 'playing' && neonBreakActive) {
        drawNeonBreakEffect();
    }


    // 4. 현재 상태에 맞는 오버레이 그리기
    if (gameState === 'start') {
        drawStartScreen();                // 타이틀 화면
    } else if (gameState === 'paused') {
        drawPauseScreen();                // 일시정지 화면
    } else if (gameState === 'gameover' || gameState === 'won') {
        drawEndScreen();                  // 게임오버 / 승리 화면
    } else if (gameState === 'playing') {
        drawStageMessage();               // 스테이지 전환 알림
    }

    // 5. 다음 프레임 요청 → 이것이 반복되어 게임 루프가 유지됨
    requestAnimationFrame(gameLoop);
}


// ═══════════════════════════════════════════════════════════════════
//  21. 게임 준비 및 루프 시작
// ═══════════════════════════════════════════════════════════════════

/*
  시작 화면에서도 배경에 벽돌이 보이도록 미리 초기화
*/
initBricks();
balls = [ makeBall() ];

// ═══════════════════════════════════════════════════════════════════
//  22. NEON BREAK 핵심 연출 및 제어 함수들
// ═══════════════════════════════════════════════════════════════════

// NEON BREAK 연출을 개시하는 함수
function startNeonBreak() {
    // 5색의 키를 각각 1개씩 소모
    keysCollected.red--;
    keysCollected.orange--;
    keysCollected.yellow--;
    keysCollected.green--;
    keysCollected.blue--;
    updateKeyStatusBar();

    neonBreakActive = true;
    neonBreakTimer = 3000; // 3초 동안 연출

    // 사운드 이펙트: 충전 후 대폭발음 합성
    playNeonBreakSound();
}

// Web Audio API를 활용한 사이렌 충전음 및 폭발음 합성
function playNeonBreakSound() {
    // 1. 에너지 충전 사운드 (주파수가 올라가며 긴장감 고조)
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(150, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1200, audioCtx.currentTime + 2.0);
    
    gain.gain.setValueAtTime(0.01, audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.18, audioCtx.currentTime + 1.8);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 2.2);
    
    osc.start(audioCtx.currentTime);
    osc.stop(audioCtx.currentTime + 2.2);

    // 2. 2초 뒤 폭발 사운드 (Sawtooth 폭발 + Triangle 진동)
    setTimeout(() => {
        const expOsc = audioCtx.createOscillator();
        const expGain = audioCtx.createGain();
        expOsc.connect(expGain);
        expGain.connect(audioCtx.destination);
        
        expOsc.type = "sawtooth";
        expOsc.frequency.setValueAtTime(100, audioCtx.currentTime);
        expOsc.frequency.exponentialRampToValueAtTime(30, audioCtx.currentTime + 0.85);
        
        expGain.gain.setValueAtTime(0.35, audioCtx.currentTime);
        expGain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.85);
        
        expOsc.start(audioCtx.currentTime);
        expOsc.stop(audioCtx.currentTime + 0.9);

        // 깊고 무거운 서브 베이스 폭발음 추가
        const expOsc2 = audioCtx.createOscillator();
        const expGain2 = audioCtx.createGain();
        expOsc2.connect(expGain2);
        expGain2.connect(audioCtx.destination);
        
        expOsc2.type = "triangle";
        expOsc2.frequency.setValueAtTime(60, audioCtx.currentTime);
        expOsc2.frequency.linearRampToValueAtTime(10, audioCtx.currentTime + 1.2);
        
        expGain2.gain.setValueAtTime(0.45, audioCtx.currentTime);
        expGain2.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 1.2);
        
        expOsc2.start(audioCtx.currentTime);
        expOsc2.stop(audioCtx.currentTime + 1.25);
    }, 2000);
}

// 캔버스에 로봇 및 NEON BREAK 이펙트를 그리는 함수
function drawNeonBreakEffect() {
    ctx.save();

    const duration = 3000;
    const elapsed = duration - neonBreakTimer; // 0 ~ 3000ms

    // 배경 어둡게 깔아 연출 부각
    ctx.fillStyle = "rgba(7, 5, 26, 0.4)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const cx = canvas.width / 2;
    const cy = canvas.height / 2;

    // 1. 로봇 캐릭터 그리기
    if (robotImg.complete) {
        ctx.save();
        
        let scale = 1;
        let rotation = 0;
        let opacity = 1;
        let shakeX = 0;
        let shakeY = 0;

        if (elapsed < 800) {
            // 등장 단계 (0~800ms): 점진적 확대 + 360도 회전하면서 페이드인
            const progress = elapsed / 800;
            scale = progress * 1.1;
            rotation = (1 - progress) * Math.PI * 2;
            opacity = progress;
        } else if (elapsed < 2000) {
            // 충전 단계 (800~2000ms): 펄스 스케일 및 미세한 스크린 쉐이크
            scale = 1.1 + Math.sin(elapsed / 50) * 0.03;
            shakeX = (Math.random() - 0.5) * 5;
            shakeY = (Math.random() - 0.5) * 5;
        } else if (elapsed < 2500) {
            // 발사 단계 (2000~2500ms): 강력한 진동 및 팽창
            scale = 1.2 + Math.random() * 0.15;
            shakeX = (Math.random() - 0.5) * 12;
            shakeY = (Math.random() - 0.5) * 12;
        } else {
            // 페이드아웃 (2500~3000ms)
            const progress = (elapsed - 2500) / 500;
            scale = 1.35 - progress * 0.35;
            opacity = 1 - progress;
        }

        ctx.translate(cx + shakeX, cy + shakeY);
        ctx.rotate(rotation);
        ctx.scale(scale, scale);
        ctx.globalAlpha = opacity;
        
        // 보랏빛 네온 발광
        ctx.shadowBlur = 35;
        ctx.shadowColor = "rgba(185, 79, 255, 0.9)";
        
        const robotW = 260;
        const robotH = 260;
        ctx.drawImage(robotImg, -robotW / 2, -robotH / 2, robotW, robotH);
        ctx.restore();
    }

    // 2. 파괴 광선 및 에너지 이펙트 렌더링
    const colors = ["#E05A4E", "#E8A33D", "#FFD966", "#2E9E5B", "#00AEEF"];
    
    if (elapsed > 400 && elapsed < 2000) {
        // 에너지 충전: 로봇 중심으로 5색 파장이 빨려 들어감
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 20; i++) {
            const angle = (i * Math.PI * 2 / 20) + (elapsed / 450);
            const color = colors[i % colors.length];
            
            const distProgress = ((elapsed + i * 150) % 1000) / 1000;
            const startRadius = 380 * distProgress;
            const endRadius = startRadius - 40;
            
            const sx = cx + startRadius * Math.cos(angle);
            const sy = cy + startRadius * Math.sin(angle);
            const ex = cx + endRadius * Math.cos(angle);
            const ey = cy + endRadius * Math.sin(angle);
            
            ctx.shadowBlur = 10;
            ctx.shadowColor = color;
            ctx.strokeStyle = color;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(ex, ey);
            ctx.stroke();
        }
    } else if (elapsed >= 2000 && elapsed < 2500) {
        // 타격 연출: 로봇에서 각 블록을 향해 5색 레이저 대방출
        bricks.forEach(row => row.forEach(br => {
            if (br.status !== 1) return;
            
            const bx = br.x + br.width / 2;
            const by = br.y + br.height / 2;
            const color = br.fill;
            
            ctx.shadowBlur = 15;
            ctx.shadowColor = color;
            ctx.strokeStyle = color;
            ctx.lineWidth = 3 + Math.random() * 3;
            
            ctx.beginPath();
            ctx.moveTo(cx, cy - 20);
            ctx.lineTo(bx, by);
            ctx.stroke();
            
            // 타격 지점 스파크
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.arc(bx, by, 8 + Math.random() * 8, 0, Math.PI * 2);
            ctx.fill();
        }));
    }

    // 3. 화면 하이라이트 번쩍임 (White Flash)
    if (elapsed >= 2400 && elapsed < 2700) {
        let flashOpacity = 0;
        if (elapsed < 2500) {
            flashOpacity = (elapsed - 2400) / 100;
        } else {
            flashOpacity = 1 - (elapsed - 2500) / 200;
        }
        ctx.fillStyle = `rgba(255, 255, 255, ${flashOpacity})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // 4. 거대 네온 텍스트
    ctx.textAlign = "center";
    if (elapsed < 2000) {
        const alpha = 0.5 + 0.5 * Math.sin(elapsed / 100);
        ctx.fillStyle = `rgba(185, 79, 255, ${alpha})`;
        ctx.font = "900 32px 'Orbitron', sans-serif";
        ctx.shadowBlur = 15;
        ctx.shadowColor = "rgba(185, 79, 255, 0.8)";
        ctx.fillText("CHARGING NEON BREAK...", cx, cy + 180);
    } else {
        ctx.fillStyle = "#ff3fa4";
        ctx.font = "900 48px 'Orbitron', sans-serif";
        ctx.shadowBlur = 25;
        ctx.shadowColor = "rgba(255, 63, 164, 0.9)";
        ctx.fillText("NEON BREAK!", cx, cy + 180);
    }

    ctx.restore();
}

/*
  requestAnimationFrame(gameLoop) → 게임 루프 최초 실행
  이 한 줄로 게임이 시작됨!
  gameLoop 안에서 다시 requestAnimationFrame을 호출하므로 무한히 반복됨
*/
requestAnimationFrame(gameLoop);

