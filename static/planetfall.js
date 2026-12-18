(() => {
  const film = document.getElementById('planetfall');
  const control = document.getElementById('motion');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let enabled = !reduced.matches, visible = true;
  // Type once, leaving the full sentence available to assistive technology.
  const heading = document.querySelector('.intro h1');
  const lines = Array.from(heading.children);
  const words = lines.map(line => line.textContent);
  let typingTimer;
  function finishTyping() {
    clearTimeout(typingTimer);
    lines.forEach((line, i) => {
      line.textContent = words[i];
      line.classList.remove('typing-line', 'writing');
      line.removeAttribute('data-line');
      line.removeAttribute('aria-hidden');
    });
    heading.removeAttribute('aria-label');
    typingTimer = null;
  }
  if (enabled) {
    heading.setAttribute('aria-label', words.join(' '));
    lines.forEach((line, i) => {
      line.setAttribute('aria-hidden', 'true');
      line.dataset.line = words[i];
      line.classList.add('typing-line');
      line.textContent = '';
    });
    let row = 0, count = 0;
    function type() {
      const line = lines[row];
      line.classList.add('writing');
      line.textContent = words[row].slice(0, ++count);
      if (count < words[row].length) {
        typingTimer = setTimeout(type, row ? 105 : 88);
      } else if (row === 0) {
        typingTimer = setTimeout(() => {
          line.classList.remove('writing');
          row++; count = 0;
          type();
        }, 320);
      } else {
        typingTimer = setTimeout(finishTyping, 650);
      }
    }
    typingTimer = setTimeout(type, 220);
  }
  function update() {
    if (!enabled && typingTimer) finishTyping();
    control.classList.toggle('stopped', !enabled);
    film.parentElement.classList.toggle('paused', !enabled);
    control.title = enabled ? 'Pause background motion' : 'Play background motion';
    control.setAttribute('aria-label', control.title);
    if (!enabled || !visible || document.hidden || document.querySelector('#demo').open) {
      film.pause();
      return;
    }
    film.muted = true;
    film.play().catch(error => {
      if (error.name !== 'AbortError') { enabled = false; update(); }
    });
  }
  control.onclick = () => { enabled = !enabled; update(); };
  reduced.onchange = () => { enabled = !reduced.matches; update(); };
  document.addEventListener('visibilitychange', update);
  new MutationObserver(update).observe(document.querySelector('#demo'), {attributes:true, attributeFilter:['open']});
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(film);
  // Let the fire fade into the night sky before the next approach.
  let callback;
  function nextFrame() {
    if (callback) film.cancelVideoFrameCallback(callback);
    callback = film.requestVideoFrameCallback?.(blend);
  }
  function blend() {
    if (film.paused) return;
    const t = film.currentTime;
    film.style.opacity = Math.max(0, Math.min(1, t / .45, (film.duration - t) / .65));
    nextFrame();
  }
  film.addEventListener('playing', nextFrame);
  film.addEventListener('pause', () => { film.style.opacity = 1; });
  update();
})();
