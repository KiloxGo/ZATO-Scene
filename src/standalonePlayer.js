// Embedded as source by standaloneExport.ts. Runtime dependencies are passed in
// explicitly so downloaded HTML works without a server or external scripts.

/**
 * @param {import('./standaloneExport').StandaloneData} data
 * @param {typeof import('./playbackPainting.js')} painting
 * @param {typeof import('./playbackText.js')} textLayout
 */
export function startStandalonePlayer(data, painting, textLayout) {
  const stage = /** @type {HTMLElement} */ (document.getElementById('stage'));
  const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('frame'));
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const mediaClip = /** @type {HTMLElement} */ (document.getElementById('mediaClip'));
  const media = /** @type {HTMLVideoElement} */ (document.getElementById('media'));
  const mediaImage = /** @type {HTMLImageElement} */ (document.getElementById('mediaImage'));
  const end = /** @type {HTMLElement} */ (document.getElementById('end'));
  const status = /** @type {HTMLElement} */ (document.getElementById('status'));
  const text = /** @type {HTMLElement} */ (document.getElementById('text'));
  let index = 0;
  let revision = 0;
  let frame = 0;
  let startedAt = 0;
  let visible = 0;
  let forcedComplete = false;
  let ready = false;
  let ended = false;
  let completedAt = 0;
  /** @type {import('./standaloneExport').StandaloneScene | undefined} */
  let shown;
  /** @type {HTMLImageElement | undefined} */
  let base;
  /** @type {HTMLImageElement | undefined} */
  let foreground;
  const episodeDuration = Object.values(data.episodeTransition).reduce((sum, duration) => sum + duration, 0);

  /** @param {number} elapsed */
  function episodeOpacity(elapsed) {
    const { intro, fadeIn, hold, fadeOut } = data.episodeTransition;
    if (elapsed <= intro) return 0;
    if (elapsed < intro + fadeIn) return (elapsed - intro) / fadeIn;
    if (elapsed < intro + fadeIn + hold) return 1;
    if (elapsed < intro + fadeIn + hold + fadeOut) return 1 - (elapsed - intro - fadeIn - hold) / fadeOut;
    return 0;
  }

  function hideMedia() {
    shown = undefined;
    media.pause();
    media.removeAttribute('src');
    media.load();
    mediaImage.removeAttribute('src');
    media.style.display = 'none';
    mediaImage.style.display = 'none';
    mediaClip.style.display = 'none';
  }

  /** @param {import('./standaloneExport').StandaloneScene} scene */
  function placeMedia(scene) {
    const rect = scene.background.layout === 'framed' ? data.backgroundFrame : data.stage;
    mediaClip.style.display = 'block';
    mediaClip.style.left = `${rect.x / data.stage.width * 100}%`;
    mediaClip.style.top = `${rect.y / data.stage.height * 100}%`;
    mediaClip.style.width = `${rect.width / data.stage.width * 100}%`;
    mediaClip.style.height = `${rect.height / data.stage.height * 100}%`;
    for (const element of [media, mediaImage]) {
      const { cropX, cropY, zoom } = scene.background.processing;
      element.style.objectPosition = `${cropX}% ${cropY}%`;
      element.style.transformOrigin = `${cropX}% ${cropY}%`;
      element.style.transform = `scale(${zoom / 100})`;
    }
  }

  /**
   * @param {number | undefined} id
   * @param {number | undefined} currentId
   * @param {HTMLImageElement | undefined} current
   */
  async function loadImage(id, currentId, current) {
    if (id === undefined) return undefined;
    if (id === currentId && current) return current;
    const image = new Image();
    image.src = data.images[id];
    await image.decode();
    return image;
  }

  function requestDraw() {
    cancelAnimationFrame(frame);
    if (ready && !ended && !document.hidden) frame = requestAnimationFrame(draw);
  }

  async function showScene() {
    const currentRevision = ++revision;
    ready = false;
    cancelAnimationFrame(frame);
    const scene = data.scenes[index];
    const previous = shown;
    // Consecutive lines keep the picture on stage, and a moving background
    // keeps running, so only a change of picture is ever visible.
    const sameMedia = previous !== undefined && previous.mediaId !== undefined && previous.mediaId === scene?.mediaId;
    if (!sameMedia) hideMedia();
    text.textContent = '';
    ctx.setTransform(canvas.width / data.stage.width, 0, 0, canvas.height / data.stage.height, 0, 0);
    if (!previous) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, data.stage.width, data.stage.height);
    }
    if (!scene) { finish(); return; }
    textLayout.layoutPlaybackText(text, scene);
    const loading = setTimeout(() => { if (currentRevision === revision) status.textContent = '正在载入场景…'; }, 250);
    try {
      const images = await Promise.all([loadImage(scene.frame, previous?.frame, base), loadImage(scene.foreground, previous?.foreground, foreground), document.fonts.ready]);
      if (currentRevision !== revision) return;
      [base, foreground] = images;
      shown = scene;
      if (scene.dynamicBackground && scene.mediaId && data.mediaSources[scene.mediaId]) {
        const element = scene.mediaType?.startsWith('video/') ? media : mediaImage;
        if (!sameMedia) element.src = data.mediaSources[scene.mediaId];
        element.style.display = 'block';
        placeMedia(scene);
        if (element === media && !document.hidden) void media.play().catch(() => {});
      }
      startedAt = 0;
      completedAt = 0;
      visible = 0;
      forcedComplete = false;
      ready = true;
      status.textContent = '';
      requestDraw();
    } catch {
      if (currentRevision === revision) status.textContent = '场景载入失败，请重新打开文件。';
    } finally { clearTimeout(loading); }
  }

  function finish() {
    ended = true;
    ready = false;
    revision += 1;
    cancelAnimationFrame(frame);
    hideMedia();
    status.textContent = '';
    end.style.display = 'grid';
  }

  function nextScene() {
    if (index < data.scenes.length - 1) { index += 1; void showScene(); }
    else finish();
  }

  function advance() {
    if (!ready || ended) return;
    const scene = data.scenes[index];
    const total = scene.dialogue.enabled ? Array.from(scene.dialogue.text).length : 0;
    if (scene.entryType !== 'episode' && visible < total) {
      forcedComplete = true;
      requestDraw();
    } else nextScene();
  }

  /** @param {number} now */
  function draw(now) {
    frame = 0;
    if (!ready || ended || !base) return;
    if (startedAt === 0) startedAt = now;
    const scene = data.scenes[index];
    const elapsed = now - startedAt;
    const total = scene.dialogue.enabled ? Array.from(scene.dialogue.text).length : 0;
    visible = forcedComplete ? total : Math.min(total, Math.floor(Math.max(0, elapsed / 1000 - scene.dialogue.pause) * scene.dialogue.charactersPerSecond));
    ctx.clearRect(0, 0, data.stage.width, data.stage.height);
    // Animated GIFs remain DOM images beneath the transparent canvas. Video is
    // composited with the same crop math as the live canvas renderer.
    if (!scene.dynamicBackground || scene.mediaType?.startsWith('video/')) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, data.stage.width, data.stage.height);
    }
    if (scene.dynamicBackground && scene.mediaType?.startsWith('video/') && media.readyState >= 2) {
      const rect = scene.background.layout === 'framed' ? data.backgroundFrame : data.stage;
      ctx.save();
      ctx.beginPath();
      ctx.rect(rect.x, rect.y, rect.width, rect.height);
      ctx.clip();
      painting.drawCover(ctx, media, rect.x, rect.y, rect.width, rect.height, scene.background.processing);
      ctx.restore();
    }
    ctx.drawImage(base, 0, 0, data.stage.width, data.stage.height);
    if (scene.entryType === 'episode') {
      const opacity = episodeOpacity(elapsed);
      if (opacity < 1) {
        ctx.fillStyle = `rgba(0,0,0,${1 - opacity})`;
        ctx.fillRect(0, 0, data.stage.width, data.stage.height);
      }
      if (elapsed >= episodeDuration) { nextScene(); return; }
    } else {
      painting.drawSnow(ctx, scene, now);
      if (foreground) ctx.drawImage(foreground, 0, 0, data.stage.width, data.stage.height);
      painting.drawBottomMenu(ctx, scene);
      textLayout.updatePlaybackText(text, scene.dialogue.text, visible);
      if (scene.dialogue.enabled && scene.dialogue.auto && visible >= total) {
        if (completedAt === 0) completedAt = now;
        if (now - completedAt >= 900) { nextScene(); return; }
      }
    }
    if (scene.entryType === 'episode' || scene.dynamicBackground || scene.snow.enabled || visible < total || (scene.dialogue.enabled && scene.dialogue.auto)) {
      frame = requestAnimationFrame(draw);
    }
  }

  stage.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('button')) return;
    advance();
  });
  document.addEventListener('keydown', (event) => {
    if (event.target instanceof Element && event.target.closest('button')) return;
    if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); advance(); }
  });
  document.getElementById('fullscreen')?.addEventListener('click', () => {
    const action = document.fullscreenElement ? document.exitFullscreen?.() : stage.requestFullscreen?.();
    void action?.catch(() => {});
  });
  document.getElementById('restart')?.addEventListener('click', (event) => {
    event.stopPropagation();
    index = 0;
    ended = false;
    end.style.display = 'none';
    void showScene();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { media.pause(); cancelAnimationFrame(frame); }
    else {
      if (ready && !ended && data.scenes[index].mediaType?.startsWith('video/')) void media.play().catch(() => {});
      requestDraw();
    }
  });
  media.addEventListener('loadeddata', requestDraw);
  void showScene();
}
