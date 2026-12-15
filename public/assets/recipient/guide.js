const tips = {
  iphone: ['Start near the camera. Keep the phone nearly flat against the card for 2–3 seconds.', 'Lay your iPhone screen-up, with its top end flat against the blank back of the card.'],
  android: ['Make sure NFC is on. Try the upper, middle, and lower back of your phone, pausing at each spot.', 'Keep your Android phone screen-up and flat against the blank back of the card. Try different spots to find the reader.']
};
const tip = document.querySelector('#tap-tip');
const visual = document.querySelector('.tap-visual');
const controls = document.querySelectorAll('button[data-device]');
for (const control of controls) control.addEventListener('click', () => {
  const id = control.dataset.device;
  if (!(id in tips)) return;
  controls.forEach(button => button.setAttribute('aria-pressed', String(button === control)));
  tip.textContent = tips[id][0];
  visual.dataset.device = id;
  visual.setAttribute('aria-label', tips[id][1]);
});
