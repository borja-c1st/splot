// Astra's screens as functions: data in, HTML out. Nothing here remembers or decides anything.
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ESCAPES[c]);
// *kawa* in an explanation is Polish
const rich = (text) => esc(text).replace(/\*([^*]+)\*/g, '<span lang="pl">$1</span>');
const pl = (text) => `<span lang="pl">${esc(text)}</span>`;
const both = (line, show = esc) => `<span lang="es">${show(line.es)}</span><span lang="en">${show(line.en)}</span>`;
const sentence = (text) => (/[.!?…]$/.test(text) ? text : `${text}.`);
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const icon = (name, size) => `<svg class="icon${size ? ` icon--${size}` : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const forward = (text, go, extra = '') => `<button class="button button--primary" type="button" data-do="${go}"${extra}><span>${text}</span>${icon('arrow', 'large')}</button>`;
const quietButton = (text, go, name, { size = 'small', look = '' } = {}) => `<button class="button button--quiet${look}" type="button" data-do="${go}">${icon(name, size)}<span>${text}</span></button>`;
const smallPlay = (go, label) => `<button class="play-button play-button--small model-audio" type="button" data-do="${go}" aria-label="${label}">${icon('play')}</button>`;

const brand = '<div class="wordmark"><svg class="wordmark__mark" viewBox="0 0 48 40" aria-hidden="true"><use href="#i-mark"/></svg><span>splot</span></div>';
const wide = (s, extra = '') => `<img class="picture picture--wide${extra}" src="img/${esc(s.picture.file)}" alt="${extra ? '' : esc(s.picture.alt.es)}" width="1536" height="1024">`;

const bar = ({ at, of }) => `
  <header class="session-bar">
    <button class="icon-button" type="button" data-do="leave" aria-label="Cerrar">${icon('close')}</button>
    <progress class="session-progress" value="${at}" max="${of}" aria-label="Progreso" aria-valuetext="${at} de ${of}">${at} de ${of}</progress>
    <span class="progress-count" aria-hidden="true">${at} de ${of}</span>
  </header>`;

const gloss = (id, line, lang, { label = 'Traducción en inglés', big = false, show } = {}) => `
  <div class="gloss">
    <p class="gloss__copy${big ? ' reading-result__answer' : ''}" id="${id}" aria-live="polite">${both(line, show)}</p>
    <label class="gloss__switch">
      <input type="checkbox" role="switch" aria-label="${label}" aria-controls="${id}"${lang === 'en' ? ' checked' : ''}>
      <span lang="en" aria-hidden="true">EN</span><span lang="es" aria-hidden="true">ES</span>
    </label>
  </div>`;

const grades = (question) => `
  <section class="self-grade" aria-labelledby="grade">
    <h3 class="self-grade__question" id="grade">${question}</h3>
    <div class="grade-options">
      ${[['wrong', 'Todavía no', 1], ['nearly', 'Casi', 2], ['right', 'Sí', 3]].map(([kind, text, grade]) => `
      <button class="grade-button is-${kind}" type="button" data-do="grade" data-grade="${grade}">${icon(kind, 'large')}<span>${text}</span></button>`).join('')}
    </div>
  </section>`;

const nav = (here) => `
  <nav class="bottom-nav" aria-label="Navegación">
    ${[['today', 'home', 'Hoy'], ['situations', 'library', 'Situaciones'], ['settings', 'settings', 'Ajustes']].map(([name, i, text]) => `
    <button class="tab" type="button" data-do="tab" data-to="${name}"${name === here ? ' aria-current="page"' : ''}>${icon(i)}<span>${text}</span></button>`).join('')}
  </nav>`;

// `long`: a list that is meant to scroll, so nothing has to shrink
const screen = (inside, { look = '', tabs = '', long = false } = {}) => `<div class="screen${look ? ` ${look}` : ''}"${long ? ' data-long' : ''}>${inside}</div>${tabs}`;
const title = (text, look = 'title', { tag = 'h1', attrs = '' } = {}) => `<${tag} class="display ${look}" tabindex="-1" data-title${attrs}>${text}</${tag}>`;
// Long texts step down a size, so the buttons stay on the screen
const promptSize = (text) => (text.length <= 26 ? 'title' : text.length <= 44 ? 'title title--compact' : 'title title--small');
const phraseSize = (text) => (text.length <= 22 ? '' : text.length <= 34 ? ' phrase-focus__word--long' : ' phrase-focus__word--longer');

// ─── First launch ───
export const install = () => screen(`
  <div class="install-intro">
    <img class="install-icon" src="icon-192.png" width="92" height="92" alt="">
    ${title('Pon Splot en tu pantalla de inicio')}
    <p class="lead quiet">Así funciona sin conexión y guarda tu progreso.</p>
  </div>
  <ol class="install-steps" role="list">
    <li><p>Toca <strong>Compartir</strong>. <span class="quiet">Puede estar dentro del menú de página.</span></p><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-ios-share"/></svg></li>
    <li><p>Elige <strong>Añadir a pantalla de inicio</strong>.</p><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-ios-add"/></svg></li>
    <li><p>Activa <strong>Abrir como app web</strong> y toca <strong>Añadir</strong>.</p><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-switch-on"/></svg></li>
    <li><p>Abre Splot desde su icono.</p><img src="icon-192.png" width="32" height="32" alt=""></li>
  </ol>`, { look: 'install-screen' });

export const key = ({ error, busy, imported, again }) => screen(`
  <header class="launch-brand"><div class="wordmark"><img class="wordmark__image" src="icon-192.png" width="40" height="40" alt=""><span>splot</span></div></header>
  <div class="launch-intro">
    ${title('Escribe tu clave')}
    <p class="lead quiet">${again ? 'Hay lecciones nuevas con otra clave.' : 'Abre tus lecciones. Solo hace falta la primera vez.'}</p>
  </div>
  <form class="access-field" data-form="key" id="key-form">
    ${imported ? `<p class="import-confirmation" role="status">${icon('check-circle', 'small')}<span>Copia importada. Ahora escribe tu clave.</span></p>` : ''}
    <label class="subheading" for="key">Clave</label>
    <div class="key-row">
      <input class="text-field" id="key" name="key" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go"${busy ? ' readonly' : ''}${error ? ' aria-invalid="true" aria-describedby="key-error"' : ''}>
      <button class="key-row__show" type="button" data-do="show-key" aria-pressed="false">Ver</button>
    </div>
    ${error ? `<div class="field-error" id="key-error" role="alert">${icon('wrong', 'small')}<p>${error}</p></div>` : ''}
  </form>
  <div class="actions">
    ${busy ? '<button class="button button--primary" type="button" aria-busy="true" disabled><span>Abriendo…</span></button>'
    : `<button class="button button--primary" type="submit" form="key-form"><span>Abrir mis lecciones</span>${icon('arrow', 'large')}</button>`}
    ${again ? '<button class="button button--quiet button--muted" type="button" data-do="tab" data-to="settings"><span>Ahora no</span></button>'
    : `<button class="button button--quiet${busy ? ' button--muted' : ''}" type="button" data-do="pick-backup"${busy ? ' disabled' : ''}>${icon('restore', 'small')}<span>Importar una copia</span></button>`}
  </div>`);

export const broken = ({ installed }) => screen(`
  <header class="launch-brand"><div class="wordmark"><img class="wordmark__image" src="icon-192.png" width="40" height="40" alt=""><span>splot</span></div></header>
  <div class="launch-intro">${installed ? `${title('No se ha podido abrir')}<p class="lead quiet">El iPhone no deja leer tu progreso. Cierra Splot del todo y vuelve a abrirlo.</p>`
    : `${title('Aquí no se puede guardar')}<p class="lead quiet">Este navegador no deja que Splot guarde tu progreso. Ábrelo desde su icono en la pantalla de inicio, o fuera de una ventana privada.</p>`}</div>
  <div class="actions">${forward('Probar otra vez', 'try-again')}</div>`);

// ─── Today ───
const PARTS = {
  first: ['mic', () => 'Tu punto de partida'],
  review: ['voice', () => 'Repasar en voz alta'],
  hear: ['headphones', (p) => (p.read ? 'Leer y responder' : 'Escuchar y responder')],
  new: ['cards', () => 'Frases nuevas'],
  last: ['message', (p) => (p.sounds ? 'Sonidos' : 'Terminaciones')],
  again: ['replay', () => 'Repetir lo nuevo'],
};
const agenda = (parts) => `<ol class="agenda">${parts.map((p) => {
  const [name, label] = PARTS[p.name], look = p.name === 'last' && !p.sounds ? 'turn' : name;
  return `<li class="agenda__item${p.done ? ' agenda__item--done' : ''}">${icon(p.done ? 'check-circle' : look, 'small')}
    <span>${p.done ? '<span class="sr-only">Completado. </span>' : ''}${label(p)}<span class="sr-only">,</span></span><span class="agenda__duration">${p.minutes} min</span></li>`;
}).join('')}</ol>`;
const week = (days) => `<p class="week">Esta semana: <strong>${days <= 5 ? `${days} de 5 días` : `${days} días`}</strong></p>`;
const noteButton = quietButton('Hoy no supe decir algo', 'note', 'pencil', { look: ' button--muted' });

export const summary = ({ reviewed, fresh }) => {
  const old = reviewed ? count(reviewed, 'frase repasada', 'frases repasadas') : '';
  if (!fresh) return old && `${old}.`;
  return old ? `${old}, ${count(fresh, 'nueva', 'nuevas')}.` : `${count(fresh, 'frase nueva', 'frases nuevas')}.`;
};

export const today = ({ days, situation: s, parts, minutes, resume, short, lang }) => screen(`
  <header class="today-header">${brand}${week(days)}</header>
  ${title(esc(s.title.es), `title ${s.title.es.length > 12 ? 'title--long' : 'title--hero'} today-title`)}
  ${wide(s)}
  <p class="today-description"${lang === 'en' ? ' lang="en"' : ''}>${esc(s.goal[lang])}</p>
  ${agenda(parts)}
  <div class="actions actions--compact">
    ${forward(`${resume ? 'Seguir' : 'Empezar'}, ${count(minutes, 'minuto', 'minutos')}`, resume ? 'resume' : 'start')}
    <div class="today-extras">${short ? quietButton('Hoy solo 3 minutos', 'start-short', 'clock') : ''}${noteButton}</div>
  </div>`, { tabs: nav('today') });

export const todayDone = ({ days, situation: s, done, more }) => screen(`
  <header class="today-header">${brand}${week(days)}</header>
  <div class="finish-intro today-complete">
    <img class="picture" src="img/${esc(s.picture.file)}" width="1536" height="1024" alt="${esc(s.title.es)}">
    ${title('Listo por hoy', 'title title--hero')}
    <p class="lead quiet">${summary(done)}</p>
  </div>
  <div class="today-extras today-complete-actions">${more ? quietButton('Practicar 5 minutos más', 'start-extra', 'clock') : ''}${noteButton}</div>`, { tabs: nav('today') });

export const nothing = ({ days }) => screen(`
  <header class="today-header">${brand}${week(days)}</header>
  <div class="finish-intro today-complete">
    ${title('Todavía no hay frases aprobadas')}
    <p class="lead quiet">Puedes ver las que están pendientes de revisión en Situaciones.</p>
  </div>
  <div class="today-extras today-complete-actions">${noteButton}</div>`, { tabs: nav('today') });

export const note = () => screen(`
  <header class="finish-header">${brand}<button class="icon-button" type="button" data-do="tab" data-to="today" aria-label="Cerrar">${icon('close')}</button></header>
  ${title('<label for="note">¿Qué no supiste decir?</label>', 'title screen-heading')}
  <form class="journal" data-form="note" id="note-form">
    <textarea id="note" name="note" rows="5" aria-describedby="note-help" autocapitalize="sentences"></textarea>
    <p class="quiet" id="note-help">Escríbelo en español, inglés o polaco. Entrará en la próxima lección.</p>
  </form>
  <div class="actions"><button class="button button--primary" type="submit" form="note-form"><span>Guardar</span>${icon('right', 'large')}</button></div>`, { look: 'capture-screen' });

// ─── Recording oneself ───
const recordButton = (look) => `<button type="button" class="button ${look}" data-do="record">${icon('mic')}<span>Grabarme</span></button>`;
const recordingButton = (look) => `
  <button type="button" class="button ${look}" aria-pressed="true" aria-describedby="recording-help" data-do="record-stop">
    ${icon('stop')}<span>Grabando</span><time class="record-clock" role="timer" aria-live="off" data-clock>0:00</time>
  </button>
  <span class="sr-only" id="recording-help">Toca para detener la grabación.</span>`;
const mineAgain = `
  <div class="button-pair recorded-actions">
    <button type="button" class="button button--quiet button--compact" data-do="play-mine">${icon('voice', 'small')}<span>Escucharme</span></button>
    <button type="button" class="button button--quiet button--compact" data-do="record">${icon('mic', 'small')}<span>Grabar otra vez</span></button>
  </div>`;
const NO_MIC = { blocked: 'El micrófono está bloqueado. Puedes seguir sin grabarte.', silent: 'El micrófono no responde. Puedes seguir sin grabarte.' };
const noMic = (mic) => `<p class="recorder-note" role="alert">${NO_MIC[mic]}</p>`;
export const recorderInside = ({ mic, mine }, look) => (mic === 'on' ? recordingButton('button--outline record-active') : mine ? mineAgain : NO_MIC[mic] ? noMic(mic) : recordButton(look));
const recorder = (d, look) => (d.mic ? `<div data-recorder>${recorderInside(d, look)}</div>` : '');

// ─── Say it ───
export const sayAsk = (d) => screen(`${bar(d)}
  ${wide(d.situation, ' exercise-picture')}
  <div class="stack recall-intro">
    ${title(esc(d.item.ask[d.lang]), promptSize(d.item.ask[d.lang]), { attrs: d.lang === 'en' ? ' lang="en"' : '' })}
    <p class="lead quiet">Dilo en polaco, en voz alta.</p>
  </div>
  <div class="actions">${recorder(d, 'button--outline')}${forward('Ver la frase', 'show')}</div>`);

export const sayShown = (d) => screen(`${bar(d)}
  ${wide(d.situation, ' exercise-picture')}
  <div class="stack recall-answer">
    ${title(esc(d.item.ask[d.lang]), '', { attrs: d.lang === 'en' ? ' lang="en"' : '' }).replace('class="display "', 'class="section-title"')}
    <div class="bubble bubble--said bubble--recall">
      <p class="polish bubble__phrase" lang="pl">${esc(d.item.pl)}</p>
      ${gloss('said', d.item, d.lang)}
    </div>
    <div class="button-pair audio-actions">
      ${d.sound ? `<button class="button button--outline button--compact model-audio" type="button" data-do="play">${icon('play', 'small')}<span>Escuchar</span></button>` : ''}
      ${d.mine ? `<button class="button button--outline button--compact" type="button" data-do="play-mine">${icon('voice', 'small')}<span>Escucharme</span></button>` : ''}
    </div>
  </div>
  ${grades('¿Has podido responder?')}`);

// Day one is there to be recorded, so that button leads until there is a recording
export const firstActions = ({ mic, mine }) => (mic === 'on' ? `${recordingButton('button--primary button--center')}<span class="button button--quiet is-away" aria-hidden="true">Seguir sin grabar</span>`
  : mine ? mineAgain + forward('Seguir', 'next')
    : mic === 'ready' ? `${recordButton('button--primary button--center')}<button class="button button--quiet" type="button" data-do="next"><span>Seguir sin grabar</span></button>`
      : `${NO_MIC[mic] ? noMic(mic) : ''}${forward('Seguir', 'next')}`);
// The same five requests come back in week 12, to hear the difference
export const firstDay = (d) => screen(`${bar(d)}
  ${wide(d.situation, ' exercise-picture')}
  <div class="stack recall-intro">
    ${title(esc(d.item.ask[d.lang]), promptSize(d.item.ask[d.lang]), { attrs: d.lang === 'en' ? ' lang="en"' : '' })}
    <p class="lead quiet">Dilo en polaco como te salga, aunque sea a medias. Dentro de doce semanas lo compararás.</p>
  </div>
  <div class="actions" data-recorder>${firstActions(d)}</div>`);

// ─── Hear a reply and answer ───
const ribbon = '<svg class="ribbon" viewBox="0 0 364 206" aria-hidden="true" focusable="false"><use class="ribbon__ink" href="#ribbon-path" stroke="url(#ribbon-ink)"/><use class="ribbon__dot" href="#ribbon-path"/></svg>';
export const hearAsk = (d) => {
  const answer = Boolean(d.answer);
  const head = d.sound ? (answer ? 'Escuchar y responder' : 'Di en voz alta qué significa') : 'Te dicen esto';
  return screen(`${bar(d)}
  ${title(head, `title ${head.length > 24 ? 'title--compact ' : ''}screen-heading`)}
  ${answer ? `<p class="listening-goal"${d.lang === 'en' ? ' lang="en"' : ''}>${esc(d.situation.goal[d.lang])}</p>` : ''}
  ${d.sound ? `
  <div class="listening-stage">${ribbon}
    <div class="listening-controls">
      <button class="play-button" type="button" data-do="play" aria-label="Escuchar">${icon('play')}</button>
      <div class="button-pair">${quietButton('Escuchar otra vez', 'play', 'replay', { look: ' button--compact' })}${quietButton('Más despacio', 'play-slow', 'slow', { look: ' button--compact' })}</div>
    </div>
  </div>` : `
  <div class="dialogue dialogue--single"><section class="bubble bubble--heard"><p class="polish bubble__phrase" lang="pl">${esc(d.item.pl)}</p></section></div>`}
  <div class="actions listening-actions">
    ${answer ? '<p class="actions__prompt">Responde en voz alta</p>' : d.sound ? '' : '<p class="actions__prompt">Di en voz alta qué significa</p>'}
    ${forward(answer ? 'Ya he respondido' : 'Ya lo he dicho', 'show')}
  </div>`);
};

export const hearShown = (d) => {
  const top = (label, tag, go, sound, say) => `<header class="bubble__top"><${tag} class="bubble__label"${tag === 'h1' ? ' tabindex="-1" data-title' : ''}>${label}</${tag}>${sound ? smallPlay(go, say) : ''}</header>`;
  const heard = `
    <section class="bubble bubble--heard">
      ${top(d.sound ? 'Has oído' : 'Te han dicho', 'h1', 'play', d.sound, 'Escuchar lo que has oído')}
      <p class="polish bubble__phrase" lang="pl">${esc(d.item.pl)}</p>
      ${gloss('heard', d.item, d.lang, { label: 'Traducción en inglés de lo que te dicen' })}
    </section>`;
  if (!d.answer) return screen(`${bar(d)}<div class="dialogue dialogue--single">${heard}</div>${grades('¿Lo has entendido?')}`);
  return screen(`${bar(d)}
  <div class="dialogue">${heard}
    <section class="bubble bubble--said">
      ${top('Puedes decir', 'h2', 'play-answer', d.answerSound, 'Escuchar lo que puedes decir')}
      <p class="polish bubble__phrase" lang="pl">${esc(d.answer.pl)}</p>
      ${gloss('answer', d.answer, d.lang, { label: 'Traducción en inglés de lo que puedes decir' })}
    </section>
  </div>
  ${grades('¿Has podido responder?')}`);
};

// ─── Read a sign or a message ───
const written = (item) => (item.on === 'phone' ? `
  <div class="middle"><div class="message-note">${icon('message', 'xl')}<p class="polish message-note__text" lang="pl">${esc(item.pl)}</p></div></div>` : `
  <div class="sign-stage">
    <figure class="shop-sign">
      <svg class="shop-sign__wire" viewBox="0 0 200 64" aria-hidden="true" preserveAspectRatio="none"><path d="M2 64 100 6 198 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><circle cx="100" cy="6" r="5" fill="currentColor"/></svg>
      <div class="shop-sign__board">
        <span class="shop-sign__screw shop-sign__screw--left" aria-hidden="true"></span><span class="shop-sign__screw shop-sign__screw--right" aria-hidden="true"></span>
        <p class="shop-sign__copy" lang="pl">${esc(item.pl)}</p>
      </div>
    </figure>
  </div>`);
const readTitle = (d) => title(esc(d.item.ask[d.lang]), 'title title--compact screen-heading', { attrs: d.lang === 'en' ? ' lang="en"' : '' });
export const readAsk = (d) => screen(`${bar(d)}${readTitle(d)}${written(d.item)}
  <div class="actions"><p class="section-title reading-question">¿Qué haces?</p>${forward('Ver el significado', 'show')}</div>`);
export const readShown = (d) => screen(`${bar(d)}${readTitle(d)}${written(d.item)}
  <div class="reading-result"><div class="bubble bubble--said bubble--recall">${gloss('meaning', d.item, d.lang, { big: true, show: (t) => esc(sentence(t)) })}</div></div>
  ${grades('¿Lo has entendido?')}`, { look: 'reading-shown' });

// ─── A new line ───
export const newLine = (d) => screen(`${bar(d)}
  <div class="phrase-focus">
    <p class="eyebrow">${d.item.role === 'hear' ? 'La vas a oír' : 'Frase nueva'}</p>
    <h1 class="display phrase-focus__word${phraseSize(d.item.pl)}" tabindex="-1" data-title lang="pl">${esc(d.item.pl)}</h1>
    ${gloss('new', d.item, d.lang)}
    <div class="button-pair audio-actions">
      ${d.sound ? `<button type="button" class="button button--outline button--compact model-audio" data-do="play">${icon('play', 'small')}<span>Escuchar</span></button>
      <button type="button" class="button button--quiet button--compact audio-slow" data-do="play-slow">${icon('slow', 'small')}<span>Más despacio</span></button>` : ''}
    </div>
  </div>
  <div class="actions phrase-practice">
    ${d.mine ? '' : '<p class="actions__prompt">Repítela en voz alta.</p>'}
    ${recorder(d, 'button--quiet')}
    ${forward('Seguir', 'next')}
  </div>`);

// ─── Endings ───
const LETTERS = 'ąćęłńóśźż';
const tray = `<div class="letter-tray" lang="pl" role="group" aria-label="Polskie litery">${[...LETTERS].map((l) => `<button type="button" class="letter-key" data-do="letter" data-letter="${l}">${l}</button>`).join('')}</div>`;
const source = (item, label) => `<${label ? 'label for="ending"' : 'div'} class="word-source">${icon('turn', 'small')}<span lang="pl">${esc(item.from)}</span></${label ? 'label' : 'div'}>`;
export const endingAsk = (d) => {
  const [before, after] = d.item.frame.split('___').map((t) => t.trim()), dot = /^[.,!?]*$/.test(after);
  const tries = { nearly: ['nearly', 'Casi.', 'Revisa las letras polacas. Te queda un intento.'], wrong: ['wrong', 'Todavía no.', rich(d.item.hint[d.lang])] }[d.tried];
  return screen(`${bar(d)}
  ${title('Completa la frase', 'title screen-heading')}
  <form class="ending-stage${tries ? ' ending-stage--retry' : ''}" data-form="ending" id="ending-form">
    ${source(d.item, true)}
    <div class="sentence${dot ? '' : ' sentence--on'}${tries ? ` is-${tries[0]}` : ''}" lang="pl">
      ${before ? `<span>${esc(before)}</span>` : ''}
      <span class="sentence__blank"><input class="sentence__input" id="ending" name="ending" type="text" lang="pl" data-longest="${esc(d.item.to.length > d.item.from.length ? d.item.to : d.item.from)}" value="${esc(d.typed ?? '')}" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="done"${tries ? ' aria-describedby="tried" aria-invalid="true"' : ''}>${dot ? esc(after) : ''}</span>
      ${dot ? '' : `<span>${esc(after)}</span>`}
    </div>
    ${tries ? `<div class="feedback is-${tries[0]}" id="tried" role="status"><h2 class="feedback__title">${icon(tries[0], 'large')}<span>${tries[1]}</span></h2><p class="feedback__text">${tries[2]}</p></div>` : ''}
  </form>
  <div class="actions">
    <button class="button button--primary" type="submit" form="ending-form"><span>Comprobar</span>${icon('arrow', 'large')}</button>
    ${tray}
  </div>`, { look: 'ending-screen' });
};
export const endingRight = (d) => {
  const [before, after] = d.item.frame.split('___'), same = d.changed.every((c) => !c.changed);
  const words = d.changed.map((c) => esc(c.same) + (c.changed ? `<span class="changed-ending">${esc(c.changed)}</span>` : '')).join(' ');
  return screen(`${bar(d)}
  ${title('Completa la frase', 'title screen-heading')}
  <div class="ending-stage ending-stage--correct">
    ${source(d.item, false)}
    <div class="feedback is-right" role="status">
      <h2 class="feedback__title">${icon('check-circle', 'large')}<span>Correcto.</span></h2>
      <p class="polish feedback__phrase" lang="pl">${esc(before)}${words}${esc(after)}</p>
      ${same ? '<p class="lead quiet">Se queda igual.</p>' : ''}
    </div>
  </div>
  <div class="actions">${forward('Seguir', 'next')}</div>`);
};
export const endingAnswer = (d) => screen(`${bar(d)}
  ${title('La respuesta es', 'title title--one-line screen-heading')}
  <div class="middle stack stack--loose">
    <div class="bubble bubble--said bubble--recall answer-line">
      <p class="polish" lang="pl">${esc(d.item.frame.replace('___', d.item.to))}</p>
      ${d.sound ? smallPlay('play', 'Escuchar') : ''}
    </div>
    <p class="tomorrow">${icon('clock', 'small')}<span>Volverá mañana.</span></p>
  </div>
  <div class="actions">${forward('Seguir', 'next')}</div>`);

// ─── Sounds ───
const waves = (look) => `<svg class="sound-waves${look}" viewBox="0 0 72 76" aria-hidden="true"><use href="#i-wave-bars"/></svg>`;
const soundStage = `<div class="sound-stage"><div class="sound-player">${waves('')}<button class="play-button play-button--large" type="button" data-do="play" aria-label="Escuchar">${icon('play')}</button>${waves(' sound-waves--reverse')}</div></div>`;
const word = (w, lang) => `<span class="polish sound-choice__word" lang="pl">${esc(w.pl)}</span><span class="sound-choice__meaning"${lang === 'en' ? ' lang="en"' : ''}>${esc(w[lang])}</span>`;
export const soundAsk = (d) => screen(`${bar(d)}
  ${title('¿Qué has oído?', 'title screen-heading')}${soundStage}
  <div class="sound-choices">${d.pair.map((w, i) => `<button class="sound-choice" type="button" data-do="choose" data-choice="${i}">${word(w, d.lang)}</button>`).join('')}</div>`);
export const soundShown = (d) => screen(`${bar(d)}
  ${title('¿Qué has oído?', 'title screen-heading')}${soundStage}
  <div class="sound-choices">${d.pair.map((w, i) => (i === d.played ? `<div class="sound-choice sound-choice--selected">${icon('check-circle')}${word(w, d.lang)}</div>`
    : i === d.choice ? `<div class="sound-choice sound-choice--missed">${icon('wrong')}${word(w, d.lang)}</div>` : `<div class="sound-choice sound-choice--idle">${word(w, d.lang)}</div>`)).join('')}</div>
  <p class="sound-verdict sound-verdict--comparison" role="status">${d.choice === d.played ? `Sí, era ${pl(d.pair[d.played].pl)}.` : `Has elegido <span lang="pl" class="is-wrong">${esc(d.pair[d.choice].pl)}</span>. Era ${pl(d.pair[d.played].pl)}.`}</p>
  <div class="actions">${quietButton('Escuchar las dos', 'play-both', 'play', { size: '' })}${forward('Seguir', 'next')}</div>`, { look: 'sound-result' });

// ─── Situations ───
const STATUS = { ready: [' status--ready', 'check-circle', 'Ya sale sola'], active: [' status--active', 'practice', 'Practicando'], new: ['', 'empty', 'Sin empezar'] };
export const situations = ({ list }) => screen(`
  ${title('Situaciones', 'title title--long page-title')}
  <ul class="situation-list">${list.map(({ situation: s, status }) => {
    const [look, i, text] = STATUS[status];
    return `<li><button class="situation-row" type="button" data-do="open" data-situation="${esc(s.id)}">
      <img class="situation-row__image" src="img/${esc(s.picture.file)}" width="1536" height="1024" alt="">
      <span class="situation-row__copy"><span class="situation-row__title">${esc(s.title.es)}</span><span class="status${look}">${icon(i)}<span>${text}</span></span></span>
      ${icon('chevron', 'small')}</button></li>`;
  }).join('')}</ul>`, { tabs: nav('situations'), long: true });

export const situation = ({ situation: s, lang, hasSound }) => {
  const pair = (l) => `<div class="phrase-pair"><dt class="polish" lang="pl" id="line-${esc(l.id)}">${esc(l.pl)}</dt>
    <dd class="meaning" lang="es">${esc(l.es)}</dd><dd class="meaning" lang="en">${esc(l.en)}</dd>
    ${hasSound(l) ? `<dd class="phrase-audio"><button class="play-button play-button--small model-audio" type="button" data-do="play-line" data-line="${esc(l.id)}" aria-labelledby="listen line-${esc(l.id)}">${icon('play')}</button></dd>` : ''}</div>`;
  const section = (id, head, lines, { look = '', intro = '' } = {}) => (lines.length ? `
    <section class="phrase-section${look}" aria-labelledby="${id}"><h2 class="section-title phrase-section__title" id="${id}">${head}</h2>${intro}<dl class="phrase-list">${lines.map(pair).join('')}</dl></section>` : '');
  const checked = s.lines.filter((l) => l.ok), role = (r) => checked.filter((l) => l.role === r);
  return screen(`
  <div class="hero">
    <img class="picture" src="img/${esc(s.picture.file)}" width="1536" height="1024" alt="${esc(s.picture.alt.es)}">
    <button class="icon-button icon-button--paper" type="button" data-do="tab" data-to="situations" aria-label="Situaciones">${icon('back')}</button>
  </div>
  <input class="sr-only language-switch" type="checkbox" role="switch" id="language" aria-label="Mostrar las explicaciones en inglés"${lang === 'en' ? ' checked' : ''}>
  <header class="detail-intro">
    ${title(esc(s.title.es), `title ${s.title.es.length > 12 ? 'title--long' : 'title--hero'}`)}
    <p class="lead meaning" lang="es">${esc(s.goal.es)}</p><p class="lead meaning" lang="en">${esc(s.goal.en)}</p>
  </header>
  <label class="language-control" for="language"><span class="language-es">Español</span><span class="language-control__track" aria-hidden="true"></span><span class="language-en" lang="en">English</span></label>
  <div class="phrasebook">
    <span class="sr-only" id="listen" hidden>Escuchar</span>
    ${section('say', 'Lo que dices', role('say'))}
    ${section('hear', 'Lo que puedes oír', role('hear'))}
    ${section('read', 'Lo que puedes leer', role('read'))}
    <aside class="grammar-note" aria-labelledby="grammar"><h2 class="subheading grammar-note__title" id="grammar">${icon('note')}<span>Nota</span></h2>
      <p class="meaning" lang="es">${rich(s.note.es)}</p><p class="meaning" lang="en">${rich(s.note.en)}</p></aside>
    ${section('unchecked', 'Sin comprobar', s.lines.filter((l) => !l.ok), { look: ' phrase-section--unchecked', intro: '<p class="quiet">Falta comprobarlas. Hasta entonces no salen en tus repasos.</p>' })}
  </div>
  ${checked.length ? `<div class="actions detail-actions">${forward('Practicar esta', 'practise')}${quietButton('Copiar instrucciones para practicar con una IA', 'copy', 'copy', { size: '' })}</div>` : ''}`, { look: 'screen--hero', long: true });
};

// ─── End of a session ───
export const done = ({ done: d, one, backupDays }) => screen(`
  <header class="finish-header"><div class="wordmark">splot</div><button class="icon-button" type="button" data-do="tab" data-to="today" aria-label="Cerrar">${icon('close')}</button></header>
  <div class="finish-intro">
    <svg class="finish-mark" viewBox="0 0 48 40" aria-hidden="true"><use href="#i-mark"/></svg>
    ${title(one ? 'Listo' : 'Listo por hoy', 'title title--hero')}
    ${summary(d) ? `<p class="lead quiet">${summary(d)}</p>` : ''}
    ${backupDays ? `<div class="backup-reminder"><p>${backupDays === 'never' ? 'Todavía no has guardado ninguna copia.' : `Hace ${backupDays} días que no guardas una copia.`}</p><button class="button button--quiet" type="button" data-do="backup">Guardar copia</button></div>` : ''}
  </div>
  <form class="journal" data-form="note">
    <label class="subheading" for="note">¿Algo que no supiste decir hoy?</label>
    <textarea id="note" name="note" rows="2"></textarea>
    <button class="button button--primary" type="submit"><span>Guardar</span>${icon('right', 'large')}</button>
  </form>
  <section class="extra-practice"><h2 class="subheading">Practicar más con una IA</h2>${quietButton('Copiar instrucciones', 'copy', 'copy', { size: '' })}</section>`);

// ─── Settings ───
const row = (text, go, name) => `<button class="setting-action" type="button" data-do="${go}">${icon(name)}<span>${text}</span>${icon('chevron', 'small')}</button>`;
const divider = '<div class="settings-divider" aria-hidden="true"></div>';
export const settings = ({ backup, lang, voice, voiceName, needsKey }) => screen(`
  ${title('Ajustes', 'title title--hero page-title')}
  <div class="settings preferences">
    <section class="settings-group" aria-labelledby="s-backup">
      <div class="stack stack--tight"><h2 class="subheading" id="s-backup">Copia de seguridad</h2><p class="quiet small">${backup}</p></div>
      <div class="settings-row-group">${row('Guardar copia', 'backup', 'save')}${divider}${row('Restaurar', 'pick-backup', 'restore')}</div>
    </section>
    <section class="settings-group" aria-labelledby="s-language">
      <h2 class="subheading" id="s-language">Explicaciones</h2>
      <fieldset class="settings-row-group" aria-labelledby="s-language">
        <label class="radio-row"><span>Español</span><input type="radio" name="explain" value="es"${lang === 'es' ? ' checked' : ''}></label>${divider}
        <label class="radio-row"><span lang="en">English</span><input type="radio" name="explain" value="en"${lang === 'en' ? ' checked' : ''}></label>
      </fieldset>
    </section>
    ${voiceName ? `<section class="settings-group" aria-labelledby="s-voice">
      <h2 class="subheading" id="s-voice">Voz</h2>
      <div class="settings-row-group"><label class="setting-action setting-switch"><span>${voiceName}</span><input type="checkbox" role="switch" name="voice" aria-describedby="s-voice-help"${voice ? ' checked' : ''}><span class="language-control__track" aria-hidden="true"></span></label></div>
      <p class="setting-explanation" id="s-voice-help">Suena artificial. Solo se usa si una frase no tiene grabación. Para oírla, quita el modo silencio.</p>
    </section>` : ''}
    <section class="settings-group" aria-labelledby="s-lessons">
      <h2 class="subheading" id="s-lessons">Lecciones</h2>
      <div class="settings-row-group">${needsKey ? row('Escribir la clave nueva', 'new-key', 'pencil') + divider : ''}${row('Importar lección', 'pick-lesson', 'import')}</div>
    </section>
    <button class="setting-action settings-credits" type="button" data-do="credits"><span>Créditos y licencias</span>${icon('chevron', 'small')}</button>
  </div>`, { tabs: nav('settings'), long: true });

export const restore = ({ date, days, now }) => screen(`
  <div class="restore-intro">${icon('restore')}
    ${title('¿Sustituir tu progreso?')}
    <p class="lead" id="restore-detail">La copia es del <strong>${date}</strong> y tiene <strong>${count(days, 'día', 'días')} de práctica</strong>. Ahora tienes <strong>${now}</strong>.</p>
  </div>
  <div class="actions">
    <button class="button button--primary button--center" type="button" data-do="cancel-restore"><span>Cancelar</span></button>
    <button class="button button--quiet restore-action" type="button" data-do="restore" aria-describedby="restore-detail">${icon('restore', 'small')}<span>Restaurar la copia</span></button>
  </div>`);

export const credits = ({ groups }) => screen(`
  <header class="session-bar"><button class="icon-button" type="button" data-do="tab" data-to="settings" aria-label="Volver a Ajustes">${icon('back')}</button></header>
  ${title('Créditos', 'title title--hero page-title')}
  <div class="credits-list">${groups.map((g, i) => `
    <section class="phrase-section" aria-labelledby="credits-${i}"><h2 class="subheading phrase-section__title" id="credits-${i}">${g.title}</h2>
      ${g.entries.map((e) => `<div class="credit-entry"><p class="lead">${rich(e.what)}<span class="sr-only">,</span></p><p class="credit-entry__license">${esc(e.licence)}</p></div>`).join('')}
    </section>`).join('')}</div>`, { long: true });

// VoiceOver reads them out through the two boxes at the end of index.html
export const notice = (text, problem, inline) => `<div class="notice${problem ? ' notice--problem' : ''}${inline ? ' notice--inline' : ''}">
  <svg class="icon notice__success" aria-hidden="true"><use href="#i-check-circle"/></svg><svg class="icon notice__problem" aria-hidden="true"><use href="#i-wrong"/></svg><span>${esc(text)}</span></div>`;
