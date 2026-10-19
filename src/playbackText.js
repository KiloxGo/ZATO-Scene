// Shared DOM layout for live playback and standalone HTML. Text stays native
// browser text rather than being scaled as pixels from a canvas.

/**
 * @param {HTMLElement} element
 * @param {Pick<import('./model').Scene, 'entryType' | 'dialogue' | 'portrait'>} scene
 */
export function layoutPlaybackText(element, scene) {
  element.style.display = scene.entryType === 'episode' || !scene.dialogue.enabled ? 'none' : 'block';
  element.style.left = `${266 / 1280 * 100}%`;
  element.style.top = `${(scene.dialogue.y + 43) / 720 * 100}%`;
  element.style.width = `${(980 - 232 - (scene.portrait.enabled ? scene.portrait.size + 40 : 0)) / 1280 * 100}%`;
  element.style.fontSize = `min(${scene.dialogue.size / 1280 * 100}vw, ${scene.dialogue.size / 720 * 100}dvh)`;
}

/**
 * @param {HTMLElement} element
 * @param {string} text
 * @param {number} visibleCharacters
 */
export function updatePlaybackText(element, text, visibleCharacters) {
  const visible = Array.from(text).slice(0, Math.max(0, visibleCharacters)).join('');
  if (element.textContent !== visible) element.textContent = visible;
}
