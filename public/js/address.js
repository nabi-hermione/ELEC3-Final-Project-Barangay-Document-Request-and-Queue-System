// Address picker: Province -> City / Municipality -> Barangay (from PSGC, through our server).
// It only fills in the #address box. The request still sends address as one line of text,
// so old requests and the secretary page keep working. If PSGC is down, the resident types it.

// "12 Rizal St., Barangay Adams (Pob.), Adams, Ilocos Norte" (blank parts are skipped)
export function buildAddress({ street = '', barangay = '', city = '', province = '' } = {}) {
  const parts = [
    street.trim(),
    barangay ? `Barangay ${barangay.replace(/^(Barangay|Brgy\.?)\s+/i, '')}` : '',
    city,
    province === 'Metro Manila (NCR)' ? 'Metro Manila' : province,
  ];
  return parts.filter(Boolean).join(', ');
}

function fill(select, places, firstText) {
  select.replaceChildren(new Option(firstText, ''));
  for (const place of places) select.add(new Option(place.name, place.code));
  select.disabled = places.length === 0;
}

function waitText(select, text) {
  select.replaceChildren(new Option(text, ''));
  select.disabled = true;
}

// api: the api() helper from common.js; message helpers too (passed in so this file has no imports)
export function setupAddressPicker({ api, setMessage, clearMessage }) {
  const $ = (id) => document.querySelector(`#${id}`);
  const province = $('province');
  const city = $('city');
  const barangay = $('barangay');
  const street = $('street');
  const address = $('address');
  const message = $('psgc-message');
  let ready = false;
  let turn = 0;   // ignore answers that come back after the resident already picked something else

  const label = (select) => (select.value ? select.selectedOptions[0].textContent : '');

  function update() {
    if (!ready || !province.value) return;
    address.value = buildAddress({
      street: street.value, barangay: label(barangay), city: label(city), province: label(province),
    });
  }

  function failed(err) {
    setMessage(message, 'error', `${err.message} You can type your full address in the box below.`);
  }

  async function loadInto(select, url, firstText) {
    const mine = ++turn;
    waitText(select, 'Loading...');
    setMessage(message, 'loading', 'Loading the address list...');
    try {
      const places = await api('GET', url);
      if (mine !== turn) return;
      fill(select, places, firstText);
      clearMessage(message);
    } catch (err) {
      if (mine !== turn) return;
      waitText(select, 'Not available');
      failed(err);
    }
  }

  province.addEventListener('change', async () => {
    waitText(barangay, 'Pick a city');
    update();
    if (!province.value) { waitText(city, 'Pick a province'); turn++; clearMessage(message); return; }
    await loadInto(city, `/api/psgc/provinces/${province.value}/cities`, 'Choose a city / municipality');
  });

  city.addEventListener('change', async () => {
    update();
    if (!city.value) { waitText(barangay, 'Pick a city'); turn++; clearMessage(message); return; }
    await loadInto(barangay, `/api/psgc/cities/${city.value}/barangays`, 'Choose a barangay');
  });

  barangay.addEventListener('change', update);
  street.addEventListener('input', update);

  async function start() {
    setMessage(message, 'loading', 'Loading the address list...');
    try {
      fill(province, await api('GET', '/api/psgc/provinces'), 'Choose a province');
      ready = true;
      clearMessage(message);
    } catch (err) {
      waitText(province, 'Not available');
      failed(err);
    }
  }

  // back to empty lists (after submit or "Cancel edit"); the provinces stay loaded
  function reset() {
    turn++;
    street.value = '';
    if (ready) province.value = '';
    waitText(city, 'Pick a province');
    waitText(barangay, 'Pick a city');
    if (ready) clearMessage(message);
  }

  start();
  return { reset };
}
