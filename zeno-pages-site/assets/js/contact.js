(() => {
  const form = document.getElementById('contact-form');
  if (!form) return;
  const status = document.getElementById('form-status');
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    status.textContent = 'The contact form is not connected in this prototype release. Please check back after a future update.';
    status.className = 'form-status visible error';
  });
})();
