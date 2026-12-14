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

  async function prepare(file) {
    const photo = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(photo.width, photo.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(photo.width * scale);
    canvas.height = Math.round(photo.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(photo,0,0,canvas.width,canvas.height);
    photo.close();
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(), 'image/jpeg', .80));
  }
  const submit = form.querySelector('button[type=submit]');
  const status = document.querySelector('#story-result');
  form.addEventListener('submit', async event=>{
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    status.textContent = 'Preparing your story…';
    const body = new FormData(form);
    const reference = crypto.randomUUID();
    body.set('reference',reference);
    status.textContent = 'Saving your story and photos…';
    try {
      // Keep the original, unmodified submission in the existing Netlify inbox.
      const saved = await fetch('/story-thanks',{method:'POST',body});
      if (!saved.ok || !(await saved.text()).includes('Thank you for sharing your story')) throw Error();
    } catch {
      status.textContent = 'We could not confirm receipt. Your form is still here. Please contact us with reference ' + reference + ' before retrying.';
      status.scrollIntoView({block:'center'});
      submit.disabled = false;
      return;
    }
    status.textContent = 'Your story is saved. Finishing up…';
    try {
      // A failure here must never re-submit or discard the original form.
      body.delete('form-name');
      for (const field of photos) {
        const file = body.get(field.name);
        body.delete(field.name);
        if (file?.size) body.append(field.name,await prepare(file),field.name+'.jpg');
      }
      const result = await fetch('/.netlify/functions/story-submit',{method:'POST',body,signal:AbortSignal.timeout(16000)});
      if (!result.ok) throw Error();
    } catch {
      console.warn('Automatic moderation unavailable. Original retained in Netlify Forms.');
    }
    form.reset();
    location.assign('/story-thanks');
  });
  submit.disabled = false;

  const viewer = document.createElement('dialog');
  viewer.className = 'story-viewer';
  viewer.setAttribute('aria-label', 'Story photo');
  const closePhoto = document.createElement('button');
  closePhoto.type = 'button';
  closePhoto.textContent = 'Close ×';
  closePhoto.onclick = () => viewer.close();
  const fullPhoto = new Image();
  viewer.append(closePhoto, fullPhoto);
  viewer.onclick = event => {
    if (event.target === viewer) viewer.close();
  };
  document.body.append(viewer);

  async function loadStories(){
    const result = await fetch('/.netlify/functions/story-gallery',{cache:'no-store'});
    if(!result.ok) return;
    const approved = await result.json();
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
          const thumbnail = document.createElement('button');
          thumbnail.type = 'button';
          thumbnail.setAttribute('aria-label', 'Enlarge ' + photo.alt);
          thumbnail.setAttribute('aria-haspopup', 'dialog');
          thumbnail.onclick = () => {
            fullPhoto.src = photo.src;
            fullPhoto.alt = photo.alt;
            viewer.showModal();
          };
          thumbnail.append(image);
          images.append(thumbnail);
        }
        card.append(images);
      }
      document.querySelector('#published-stories').append(card);
    }
  }
  loadStories().catch(()=>{ /* The submission form remains available. */ });
})();
