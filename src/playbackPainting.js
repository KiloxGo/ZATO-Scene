// Shared by the live renderer and the offline player. Keep this module free of
// runtime imports: its source is embedded verbatim into standalone HTML files.

/** @param {number} seed */
function seeded(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {HTMLImageElement | HTMLVideoElement | HTMLCanvasElement} image
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @param {Pick<import('./model').ProcessingSettings, 'zoom' | 'cropX' | 'cropY'>} settings
 */
export function drawCover(ctx, image, x, y, width, height, settings) {
  const sourceWidth = image instanceof HTMLVideoElement ? image.videoWidth : image instanceof HTMLCanvasElement ? image.width : image.naturalWidth;
  const sourceHeight = image instanceof HTMLVideoElement ? image.videoHeight : image instanceof HTMLCanvasElement ? image.height : image.naturalHeight;
  if (!sourceWidth || !sourceHeight) return;
  const scale = Math.max(width / sourceWidth, height / sourceHeight) * settings.zoom / 100;
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  ctx.drawImage(image, x - (drawWidth - width) * settings.cropX / 100, y - (drawHeight - height) * settings.cropY / 100, drawWidth, drawHeight);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Pick<import('./model').Scene, 'snow'>} scene
 * @param {number} timeMs
 */
export function drawSnow(ctx, scene, timeMs) {
  if (!scene.snow.enabled) return;
  const count = Math.round(scene.snow.density * 1.35);
  const random = seeded(121231);
  const time = timeMs / 1000;
  ctx.save();
  ctx.fillStyle = scene.snow.color;
  for (let i = 0; i < count; i += 1) {
    const startX = random() * 1280;
    const startY = random() * 720;
    const speed = (18 + random() * 38) * scene.snow.speed / 35;
    const size = (0.8 + random() * 1.4) * scene.snow.size;
    const phase = random() * Math.PI * 2;
    const y = (startY + time * speed) % 750 - 15;
    const x = startX + Math.sin(time * 0.65 + phase) * scene.snow.drift;
    ctx.globalAlpha = 0.52 + random() * 0.46;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-size / 2, -size / 2, size, size);
    ctx.restore();
  }
  ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Pick<import('./model').Scene, 'dialogue' | 'menu'>} scene
 */
export function drawBottomMenu(ctx, scene) {
  if (!scene.dialogue.enabled || !scene.menu.enabled) return;
  ctx.save();
  ctx.font = "17px SimSun, 'Songti SC', serif";
  ctx.textAlign = 'center';
  const items = ['返回', '日志', '快进', '自动', '保存', '快存', '快取', '设置'];
  items.forEach((item, index) => {
    ctx.fillStyle = index === 0 ? 'rgba(112,112,112,.72)' : 'rgba(224,224,220,.9)';
    ctx.fillText(item, 640 + (index - 3.5) * 52, 718);
  });
  ctx.restore();
}
