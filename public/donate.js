// Donate page: posts the form to /create and sends the donor to Stripe Checkout.

async function loadInfo() {
  try {
    const res = await fetch('/info');
    if (!res.ok) return;
    const info = await res.json();
    for (const el of document.querySelectorAll('[data-org]')) el.textContent = info.orgName;
    for (const el of document.querySelectorAll('[data-currency]')) el.textContent = info.currency;
    const banner = document.getElementById('test-banner');
    if (banner) banner.hidden = !info.testMode;
  } catch {
    // The page still works with its default text.
  }
}

function setupForm(form) {
  const error = document.getElementById('error');
  const custom = form.elements.namedItem('amount');
  const button = form.querySelector('button');

  if (new URLSearchParams(location.search).has('canceled')) {
    document.getElementById('canceled').hidden = false;
  }

  // Typing a custom amount clears the preset choice, and picking a preset clears the custom amount.
  custom.addEventListener('input', () => {
    for (const radio of form.querySelectorAll('[name=preset]')) radio.checked = false;
  });
  for (const radio of form.querySelectorAll('[name=preset]')) {
    radio.addEventListener('change', () => {
      custom.value = '';
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.hidden = true;
    const data = new FormData(form);
    const body = {
      donorName: data.get('donorName'),
      donorEmail: data.get('donorEmail'),
      amount: data.get('amount') || data.get('preset') || '',
    };

    button.disabled = true;
    try {
      const res = await fetch('/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        const messages = json.errors?.map((e) => e.message) ?? [
          json.error ?? 'Something went wrong',
        ];
        throw new Error(messages.join('. '));
      }
      location.assign(json.checkoutUrl);
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      button.disabled = false;
    }
  });
}

function showReference() {
  const id = new URLSearchParams(location.search).get('session_id');
  const reference = document.getElementById('reference');
  if (!id || !reference) return;
  reference.querySelector('code').textContent = id;
  reference.hidden = false;
}

loadInfo();
const form = document.getElementById('donate');
if (form) setupForm(form);
showReference();
