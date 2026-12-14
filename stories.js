(() => {
  const form = document.forms['recipient-stories'];
  const fields = form.elements;
  const photos = [fields.photo1, fields.photo2];
  const permission = fields['photo-consent'];
  function update() {
    const anonymous = fields.credit.value === 'Anonymous';
    fields.byline.disabled = anonymous;
    fields.byline.required = !anonymous;
    document.querySelector('#byline').hidden = anonymous;
    if (anonymous) fields.byline.value = '';
    const attached = photos.some(input => input.files.length);
    permission.required = attached;
    document.querySelector('#photo-consent').hidden = !attached;
    for (const input of photos) {
      const file = input.files[0];
      input.setCustomValidity(!file ? '' : !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)
        ? 'Choose a JPG, PNG, WebP or HEIC photo.' : file.size > 3500000
        ? 'Please choose a photo under 3.5 MB.' : '');
    }
  }
  form.addEventListener('change', event => {
    if (photos.includes(event.target)) permission.checked = false;
    update();
    if (photos.includes(event.target)) event.target.reportValidity();
  });
  window.addEventListener('pageshow', update);
  update();

  // Only editorially approved public copies belong here. Never load raw submissions.
  const approved = [];
  for (const item of approved) {
    const card = document.createElement('article');
    const quote = document.createElement('p');
    quote.textContent = item.story;
    const credit = document.createElement('footer');
    credit.textContent = [item.credit || 'Anonymous', item.branch].filter(Boolean).join(' · ');
    card.append(quote, credit);
    if (item.photos?.length) {
      const images = document.createElement('figure');
      for (const photo of item.photos.slice(0, 2)) {
        const image = new Image();
        image.loading = 'lazy';
        image.alt = photo.alt;
        image.src = photo.src;
        images.append(image);
      }
      card.append(images);
    }
    document.querySelector('#published-stories').append(card);
  }
})();
