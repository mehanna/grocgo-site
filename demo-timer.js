export const SIMMER_SECONDS = 18 * 60;

export function countdown(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

/** Paint just the timer row on the 440-point cooking screen. The rest of the app screen stays in its original image. */
export function paintTimer(ctx, state, seconds) {
  const running = state === 'running';
  const label = { idle: 'Start timer', running: 'Pause timer', paused: 'Resume timer', finished: 'Timer done · Restart' }[state];
  ctx.save();
  const scale = ctx.canvas.width / 440;
  ctx.scale(scale, scale);
  ctx.translate(24, 362);
  ctx.fillStyle = '#111114';
  ctx.fillRect(-1, -2, 394, 68);
  ctx.beginPath();
  ctx.roundRect(.75, .75, 245, 55, 13);
  const orange = ctx.createLinearGradient(0, 0, 246, 56);
  orange.addColorStop(0, '#ff761a');
  orange.addColorStop(1, '#de5400');
  ctx.fillStyle = running ? orange : '#261c17';
  ctx.fill();
  ctx.strokeStyle = running ? '#ff8940' : '#8a4523';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const ink = running ? '#211006' : '#ff8a3d';
  ctx.fillStyle = ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (running) {
    ctx.moveTo(19, 22); ctx.lineTo(19, 34); ctx.moveTo(25, 22); ctx.lineTo(25, 34);
  } else {
    ctx.arc(22, 28, 8, 0, Math.PI * 2);
    ctx.moveTo(22, 23); ctx.lineTo(22, 28); ctx.lineTo(26, 31);
  }
  ctx.stroke();
  ctx.font = '700 15px Orkney';
  ctx.fillText(label, 44, 25);
  ctx.font = '400 11px Orkney';
  ctx.fillText('18 min', 44, 41);
  ctx.font = '700 22px Orkney';
  ctx.textAlign = 'right';
  ctx.fillStyle = running ? '#211006' : '#f2f0ec';
  ctx.fillText(countdown(seconds), 230, 36);
  ctx.restore();
}
