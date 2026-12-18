const demo = document.querySelector('#demo');
const replay = demo.querySelector('iframe');
document.querySelector('#preview, #quick-demo').onclick = () => {
  demo.showModal();
  replay.src = '/scene.html?demo=ACCRETION';
};
document.querySelector('#closeDemo').onclick = () => demo.close();
replay.onload = () => replay.contentDocument.addEventListener("keydown", event => { if(event.key === "Escape") demo.close(); });
demo.onclose = () => replay.removeAttribute('src');
